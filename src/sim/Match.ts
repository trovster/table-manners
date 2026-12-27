import { clamp } from './Noise.ts'
import { Rival } from './Rival.ts'
import type { Player } from './Rival.ts'
import { STATES, hand, pick, swing } from './Rods.ts'
import type { Hand, Rod, Sticks } from './Rods.ts'
import { BALL, FOOT, STEP, Table } from './Table.ts'
import type { Body, Contact, Side } from './Table.ts'

export const TO_WIN = 5
/** Seconds between a goal and the next ball, and that the ball can be stuck, or held, before somebody thumps the table. */
export const PAUSE = 1.7
export const STUCK = 1.6
export const HELD = 4
/** How fast a rod slides, and how fast a goalie who isn't in play looks after himself. */
const DASH = 3.2
const DRIFT = 0.45
/** With all the rods together, this much travel takes each of them from one stop to the other. */
const TOGETHER = 0.34
const LOOK_BACK = 160
const FUMBLE = 0.8
const PHASES = ['play', 'goal', 'over'] as const

export type Event = Contact | { type: 'serve'; to: Side; first: boolean } | { type: 'thump' } | { type: 'swing'; side: Side; rod: number; power: number } | { type: 'stop'; side: Side; speed: number }
  /** own: the other side put it in themselves. from: which rod it came off, counting from the goal of whoever scored. */
  | { type: 'goal'; by: Side; own: boolean; from: number } | { type: 'over'; winner: Side }

/** A ball, two pairs of hands, and first to five. A side without a player is moved by its `hands`. */
export class Match {
  readonly table: Table
  readonly sticks: Sticks
  /** All the rods on each side move and kick at once. */
  readonly together: boolean
  readonly score: [number, number]
  readonly hands: [Hand, Hand] = [hand(), hand()]
  phase: (typeof PHASES)[number] = 'play'
  time = 0
  /** Which rod each side has hold of. */
  readonly playing: [number, number] = [-1, -1]
  private held = [0, 0]
  /** How much of what their hands did has happened. */
  private done = [hand(), hand()]
  private rivals: [Rival | undefined, Rival | undefined]
  private random: () => number
  private trail: Body[] = []
  private wait = 0
  private next: Side = 0
  private stuck = 0
  private idle = 0
  private touched?: { side: Side; saving: boolean; at: number; rod: number }
  private news: Event[] = []

  constructor(players: [Player | undefined, Player | undefined], random: () => number, { sticks = 4 as Sticks, together = false, score = [0, 0] as [number, number], first = 0 as Side } = {}) {
    this.table = new Table(sticks); this.sticks = sticks; this.together = together; this.score = [...score]; this.random = random
    this.rivals = [players[0] && new Rival(players[0], random), players[1] && new Rival(players[1], random)]
    this.serve(first, true)
  }

  /** One fixed step. Returns what happened in it. */
  step(): Event[] {
    const { table, playing } = this, { ball, rods } = table
    this.time += STEP
    this.trail.push({ ...ball }); if (this.trail.length > LOOK_BACK) this.trail.shift()
    for (const side of [0, 1] as const) {
      const now = pick(rods, side, ball, playing[side], this.held[side]!)
      this.held[side]! += STEP; if (now !== playing[side]) { playing[side] = now; this.held[side] = 0 }
      this.move(side)
    }
    if (this.phase === 'goal' && (this.wait -= STEP) <= 0) { this.phase = 'play'; this.serve(this.next) }
    if (this.phase === 'play') {
      const before = { ...ball }, contacts: Contact[] = [], by = table.step(contacts, playing, this.together)
      for (const c of contacts) { if (c.type === 'foot') this.touch(c.side, before, c.rod); this.news.push(c) }
      if (by !== undefined) this.goal(by); else this.watch()
    }
    const { news } = this
    this.news = []
    return news
  }

  private move(side: Side) {
    const { table: { rods, ball }, together } = this, to = side ? -1 : 1, rival = this.rivals[side], h = this.hands[side], done = this.done[side]!, index = this.playing[side]
    if (rival) {
      const old = this.trail[Math.max(0, this.trail.length - 1 - Math.round(rival.player.late / STEP))]!
      rival.think(h, rods, index, side, this.phase === 'play' ? old : { x: 0, y: 0, vx: 0, vy: 0 }, together)
    }
    const most = DASH * STEP, by = clamp(h.travel - done.travel, -most, most), kick = h.kicks !== done.kicks ? 1 : h.backs !== done.backs ? -1 : 0
    done.travel += by; done.kicks = h.kicks; done.backs = h.backs
    rods.forEach((rod, i) => {
      if (rod.side !== side) return
      const was = rod.x, mine = together || i === index, behind = (ball.y - rod.y) * to < -FOOT, away = ball.vy * to
      if (mine) rod.x += together ? by * rod.most / TOGETHER : by
      else if (rod.men.length === 1) rod.x += clamp(ball.x * 0.55 - rod.x, -DRIFT * STEP, DRIFT * STEP)
      rod.x = clamp(rod.x, -rod.most, rod.most)
      const vx = (rod.x - was) / STEP
      if (mine && Math.abs(rod.x) >= rod.most && Math.abs(rod.vx) > 0.5 && !vx) this.news.push({ type: 'stop', side, speed: Math.abs(rod.vx) })
      rod.vx = vx
      if (mine && kick && rod.state !== 'kick' && !rod.over) {
        this.news.push({ type: 'swing', side, rod: i, power: rod.pull })
        if (kick > 0 && behind && (ball.y - rod.y) * to > -0.095 && rod.f > -0.04) rod.over = true // it's at their heels
      }
      swing(rod, mine && h.pull, mine ? kick : 0)
      // The ball goes under anybody who is wound up, and under a team-mate who would only be in the way.
      rod.knocked = Math.max(0, rod.knocked - STEP)
      rod.up = rod.knocked > 0 || rod.over || rod.state === 'pull' && rod.pull > 0.12 || behind && rod.state !== 'kick' && away > (i === index ? 1.15 : 0.2)
    })
    if (Math.abs(h.travel - done.travel) > 0.25) done.travel = h.travel - Math.sign(h.travel - done.travel) * 0.25 // nobody's arm is that long
  }

  /** A fumbled save is several touches, so those that follow quickly count as the first one. */
  private touch(side: Side, before: Body, rod: number) {
    const { touched: t, time } = this, same = t?.side === side && time - t.at < FUMBLE
    this.touched = { side, at: time, rod, saving: same ? t.saving : before.vy * (side ? -1 : 1) < -0.15 }
  }
  private serve(to: Side, first = false) {
    Object.assign(this.table.ball, { x: (this.random() - 0.5) * 0.24, y: 0, vx: (this.random() - 0.5) * 0.3, vy: to ? 0.32 : -0.32 })
    this.trail = [{ ...this.table.ball }]; this.stuck = this.idle = 0; this.touched = undefined
    this.news.push({ type: 'serve', to, first })
  }
  private goal(by: Side) {
    const { touched: t, table: { rods } } = this
    this.score[by]++
    this.news.push({ type: 'goal', by, own: !!t && t.side !== by && !t.saving, from: t ? rods.filter(r => r.side === by).map(r => rods.indexOf(r)).sort((a, b) => by ? b - a : a - b).indexOf(t.rod) : -1 })
    if (this.score[by] >= TO_WIN) { this.phase = 'over'; this.news.push({ type: 'over', winner: by }) }
    else { this.phase = 'goal'; this.wait = PAUSE; this.next = by ? 0 : 1 }
  }
  /** A ball that nobody can reach, or that somebody won't let go of. */
  private watch() {
    const { ball, rods } = this.table, fast = Math.hypot(ball.vx, ball.vy), near = rods.some(r => Math.abs(ball.y - r.y) < 0.085 + FOOT + BALL && r.men.some(m => Math.abs(ball.x - m) < r.most + 0.07))
    this.stuck = fast < 0.12 && !near ? this.stuck + STEP : 0; this.idle = Math.abs(ball.vy) < 0.25 ? this.idle + STEP : 0
    if (this.stuck < STUCK && this.idle < HELD) return
    this.stuck = this.idle = 0; const a = this.random() * Math.PI * 2; ball.vx += Math.cos(a) * 0.35; ball.vy += Math.sin(a) < 0 ? -0.75 : 0.75; this.news.push({ type: 'thump' })
  }

  /** Everything that decides what happens next, as numbers, from the other end of the table: turned half way round, with the sides swapped. */
  get report(): number[] {
    const { table: { ball: b, rods }, score, playing, held, done, stuck, idle } = this, last = rods.length - 1
    return [PHASES.indexOf(this.phase), this.wait, stuck, idle, 1 - this.next, score[1], score[0], last - playing[1], last - playing[0], held[1]!, held[0]!, -b.x, -b.y, -b.vx, -b.vy,
      ...[1, 0].flatMap(s => { const h = this.hands[s as Side], d = done[s]!; return [-h.travel, h.pull ? 1 : 0, h.kicks, h.backs, -d.travel, d.kicks, d.backs] }),
      ...[...rods].reverse().flatMap((r: Rod) => [-r.x, -r.vx, r.f, r.fv, STATES.indexOf(r.state), r.pull, r.up ? 1 : 0, r.over ? 1 : 0, r.knocked])]
  }
  /** Carries on from a report. They come from another device, so one that makes no sense is ignored. */
  protected follow(r: number[]) {
    const { table: { ball, rods }, score, playing, held, hands, done } = this, goals = (n: number) => clamp(Math.floor(n), 0, TO_WIN), rod = (n: number) => clamp(Math.floor(n), 0, rods.length - 1)
    if (r.length !== 29 + rods.length * 9 || !r.every(Number.isFinite)) return false
    this.phase = PHASES[r[0]!] ?? 'play'; this.wait = r[1]!; this.stuck = r[2]!; this.idle = r[3]!; this.next = r[4] ? 1 : 0; score[0] = goals(r[5]!); score[1] = goals(r[6]!); playing[0] = rod(r[7]!); playing[1] = rod(r[8]!); held[0] = r[9]!; held[1] = r[10]!
    ;[ball.x, ball.y, ball.vx, ball.vy] = r.slice(11, 15) as [number, number, number, number]
    for (const s of [0, 1] as const) { const [travel, pull, kicks, backs, slid, kicked, backed] = r.slice(15 + s * 7) as [number, number, number, number, number, number, number]; if (s) Object.assign(hands[1], { travel, pull: !!pull, kicks, backs }); Object.assign(done[s]!, { travel: slid, kicks: kicked, backs: backed }) }
    rods.forEach((o, i) => { const [x, vx, f, fv, state, pull, up, over, knocked] = r.slice(29 + i * 9) as [number, number, number, number, number, number, number, number, number]; Object.assign(o, { x: clamp(x, -o.most, o.most), vx, f: clamp(f, -0.1, 0.1), fv, state: STATES[state] ?? 'rest', pull: clamp(pull, 0, 1), up: !!up, over: !!over, knocked }) })
    return true
  }
}
