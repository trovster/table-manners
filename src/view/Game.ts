import { LoadingManager } from 'three'
import { Haptics } from '../Haptics.ts'
import { Input } from '../Input.ts'
import { Meeting } from '../Meeting.ts'
import { Sound } from '../Sound.ts'
import { readCloth, readEasy, readLevel, readMuted, readSticks, saveCloth, saveEasy, saveLevel, saveMuted, saveSticks } from '../Storage.ts'
import { aboutGoal, again, remark } from '../lines.ts'
import type { When } from '../lines.ts'
import { CLOTHS } from '../sim/Cloths.ts'
import type { Cloth } from '../sim/Cloths.ts'
import { Guest, Host, tell } from '../sim/Duel.ts'
import type { Message } from '../sim/Duel.ts'
import { Match, TO_WIN } from '../sim/Match.ts'
import type { Event } from '../sim/Match.ts'
import { clamp, lerp, mulberry32, smooth } from '../sim/Noise.ts'
import { LEVELS, RIVALS } from '../sim/Rival.ts'
import { STICKS } from '../sim/Rods.ts'
import { END, HALF, STEP } from '../sim/Table.ts'
import type { Side } from '../sim/Table.ts'
import { paint } from './Cloths.ts'
import { Effects } from './Effects.ts'
import { loadFabrics } from './Fabric.ts'
import { BLUE, BallView, Players, RED } from './Players.ts'
import { Stage } from './Stage.ts'
import { TableView } from './TableView.ts'
import { Whip, above } from './Whip.ts'

type State = 'title' | 'meeting' | 'playing' | 'paused' | 'results'
const IDS = ['sticks', 'levels', 'level-line', 'cloths', 'cloth-line', 'easy', 'go', 'pause', 'rail', 'remark', 'help', 'status', 'end', 'verdict', 'again', 'home', 'resume', 'leave', 'mute', 'hud', 'multiplayer', 'meeting-leave'] as const
/** Vibration: milliseconds on, off, on… */
const FEEL = { kick: [22], stop: [8], goal: [40, 40, 40, 40, 90], against: [160, 60, 60], thump: [120] }
/** Fingers: how much further than your thumb a rod slides, and in pixels, how far back is a pull, how far forward is a kick, and how fast (a second) a flick is. */
const THUMB = { gain: 1.25, back: 16, forward: 13, flick: 260, push: 160 }
/** Keys: how fast a rod slides, at first and after so many seconds. */
const KEYS = { slow: 0.5, fast: 1.9, rise: 0.28 }
/** Seconds from the last goal to the results. */
const SINK = 1.7
const COUNT = 1024

export class Game {
  static async create(app: HTMLElement, progress: (part: number) => void, ready: () => void) {
    const manager = new LoadingManager()
    const loaded = new Promise<void>((done, fail) => {
      manager.onProgress = (_, now, all) => progress(now / all * 0.9)
      manager.onLoad = done; manager.onError = url => fail(new Error(`Couldn't load ${url}`))
    })
    loadFabrics(manager)
    await Promise.all([loaded, document.fonts.load('900 36px "Fraunces Variable"')])
    const game = new Game(app)
    await game.stage.renderer.compileAsync(game.stage.scene, game.stage.camera)
    progress(1); game.start(ready)
    return game
  }

  readonly stage: Stage
  readonly input: Input
  match!: Match
  private app: HTMLElement
  private table = new TableView()
  private players = new Players()
  private ball = new BallView()
  private effects = new Effects()
  private whip = new Whip()
  private sound?: Sound
  private haptics: Haptics
  private options = new URLSearchParams(location.search)
  private calm = matchMedia('(prefers-reduced-motion: reduce)')
  private state: State = 'title'
  private sticks = readSticks()
  private level = readLevel()
  private cloth = readCloth()
  private easy = readEasy()
  private muted = readMuted()
  private games = 0
  /** The cloth that is out, which might be somebody else's. */
  private shown = this.cloth

  /** The other person's device, and which match with them this is. */
  private meeting: Meeting
  private round = 0
  private telling: Event[] = []
  /** Whoever joins somebody else's match is red, so that each colour is the same person on both screens. */
  private joined = false
  /** How far things are drawn from where they are, after news from the host has moved them. It soon wears off. */
  private drift: number[] = []

  /** Where everything was a step ago, to draw between steps. */
  private was: number[] = []
  private owed = 0
  private time = 0
  private last = 0
  private keyed = 0
  /** Which way the finger has gone along the table: where it is, how far back and forward it has been, and how fast it's going. */
  private stroke = { at: 0, low: 0, high: 0, speed: 0, time: 0, pull: false, flicked: false }
  private thumb = false
  private moved = 0
  private kicked = 0
  /** 0 on the opening screen to 1 in play. */
  private pull = 0
  private jolt = 0
  private sinking?: { x: number; y: number; vx: number; vy: number; at: number }
  private dropped = 9
  private over = 0
  private said = { until: 0, y: 0 }
  private controller = new AbortController()
  private frame = 0
  private stats?: HTMLElement
  private pacing = { time: 0, frames: 0 }
  private ui: Record<(typeof IDS)[number], HTMLElement>

  private constructor(app: HTMLElement) {
    this.app = app
    this.ui = Object.fromEntries(IDS.map(id => [id, document.getElementById(id)!])) as typeof this.ui
    const canvas = app.querySelector<HTMLCanvasElement>('#scene')!, { options, ui } = this
    this.stage = new Stage(canvas)
    this.stage.scene.add(this.table.root, this.whip.root, this.effects.root, this.ball.root, this.players.root)
    above(this.effects.root, this.ball.root, this.players.root)
    this.input = new Input(ui.hud, {
      drag: (dx, dy) => this.drag(dx, dy),
      key: (x, y) => { const { y: ahead } = this.stage.world(x, y); if (ahead > 0) this.kick(); else if (ahead < 0 && this.match.together) this.kick(true) },
      down: () => { Object.assign(this.stroke, { at: 0, low: 0, high: 0, speed: 0, time: performance.now(), pull: false, flicked: false }) },
      up: quick => { if (quick || this.stroke.pull) this.kick(); this.stroke.pull = false },
      second: down => { if (this.match.together) { if (down) this.kick() } else { this.thumb = down; if (!down) this.kick() } },
      pause: () => (this.state === 'paused' ? this.resume() : this.pause()), mute: () => this.mute(), touched: () => app.classList.add('touch'),
    })
    this.haptics = new Haptics(ui.hud)
    this.meeting = new Meeting({
      show: () => this.show('meeting'), open: hosting => { if (hosting) this.deal() }, gone: () => this.home(), sure: m => this.obey(m as Message),
      fast: ([round, ...numbers]) => { if (round !== this.round) return; if (this.match instanceof Host) this.match.hear(numbers); else this.catchUp(numbers) },
    })
    if (matchMedia('(pointer: coarse)').matches || options.has('touch')) app.classList.add('touch')

    // Dev options, for looking at things.
    this.sticks = STICKS.find(s => String(s) === options.get('sticks')) ?? this.sticks; this.level = LEVELS.find(l => l === options.get('level')) ?? this.level; this.cloth = this.shown = CLOTHS.find(c => c.id === options.get('cloth')) ?? this.cloth
    if (options.has('easy')) this.easy = true
    if (options.has('stats')) { this.stats = document.createElement('div'); this.stats.className = 'stats'; app.append(this.stats) }

    this.choices()
    const { signal } = this.controller, on = (el: HTMLElement, act: () => void) => { el.addEventListener('click', () => { this.wake(); act() }, { signal }); this.haptics.button(el) }
    on(ui.go, () => this.begin()); on(ui.again, () => { if (!this.meeting.busy) this.begin(); else if (this.meeting.hosting) this.deal(); else this.meeting.sure({ again: true } satisfies Message) })
    on(ui.home, () => this.home()); on(ui.leave, () => this.home()); on(ui.resume, () => this.resume()); on(ui.mute, () => this.mute()); on(ui.pause, () => this.pause()); on(ui.multiplayer, () => this.meeting.call()); on(ui['meeting-leave'], () => this.home())
    for (const type of ['keydown', 'pointerup', 'click'] as const) addEventListener(type, () => this.wake(), { signal })
    addEventListener('blur', () => { if (this.meeting.busy) this.letGo(); else this.pause() }, { signal }) // two windows can't both be in front
    addEventListener('pagehide', () => { if (this.meeting.busy) this.home() }, { signal }); addEventListener('hashchange', () => this.meeting.arrive(), { signal })
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.pause(); this.sound?.setActive(false) } else this.sound?.setActive(this.state !== 'paused') }, { signal })
    ui.mute.setAttribute('aria-pressed', String(this.muted))

    this.table.show(this.cloth); this.home(); this.fit()
    if (options.has('score')) this.begin(options.get('score')!)
    if (options.has('end')) { this.begin(); (options.get('end') || '5-3').split('-').forEach((n, i) => { this.match.score[i as Side] = Number(n) }); this.tell(); this.finish() }
    this.meeting.arrive()
  }

  private start(ready: () => void) {
    this.last = performance.now()
    let first = true
    const loop = (now: number) => {
      this.frame = requestAnimationFrame(loop)
      const ms = now - this.last; this.last = now
      this.tick(clamp(ms / 1000, 0, 0.1))
      if (first) { first = false; ready() } else this.stage.pace(ms)
      if (this.stats) this.count(ms)
    }
    this.frame = requestAnimationFrame(loop)
  }
  private count(ms: number) {
    const p = this.pacing, { info } = this.stage.renderer
    p.time += ms; p.frames++
    if (p.time > 500) { this.stats!.textContent = `${Math.round(p.frames / p.time * 1000)} fps  ${info.render.calls} calls  ${Math.round(info.render.triangles / 1000)}k triangles`; p.time = p.frames = 0 }
  }

  // The size of things

  /** Whether the table is on its side, so that the keys and flicks always go the way that they look. */
  private get lying() { const { clientWidth: width, clientHeight: height } = this.stage.renderer.domElement, touch = this.app.classList.contains('touch'), easy = this.match.together; return easy ? width > height || !touch : width > height && touch }
  private fit(dt = 0) {
    const { stage, ui } = this, { clientWidth: w, clientHeight: h } = stage.renderer.domElement
    if (!w || !h) return
    const calm = this.calm.matches, to = this.state === 'title' ? 0 : 1, was = this.pull; this.pull = calm ? to : to > was ? Math.min(to, was + dt * 1.8) : Math.max(to, was - dt * 1.8); this.jolt = Math.max(0, this.jolt - dt * 3.2)
    const css = getComputedStyle(ui.hud), edge = (side: string) => parseFloat(css.getPropertyValue(`padding-${side}`)) || 0, k = 1 - smooth(0, 1, this.pull), wide = w > h, shake = calm ? 0 : this.jolt ** 2 * 9, turned = stage.turned
    const inset = { top: edge('top') * (1 - k), right: edge('right') * (1 - k), bottom: edge('bottom') * (1 - k), left: edge('left') * (1 - k) }
    // On the opening screen the choices cover the bottom, or the right in landscape. The table moves out of their way.
    stage.fit(w, h, inset, this.lying, 1 - k * (wide && this.lying ? 0.35 : 0.04), { x: (wide ? -w * 0.22 : 0) * k + Math.sin(this.time * 71) * shake, y: (wide ? 0 : -h * 0.17) * k + Math.cos(this.time * 83) * shake })
    if (stage.turned !== turned) { this.words(); this.letGo() }
    this.place()
  }
  /** Which way to drag, for the way that the table is lying. */
  private words() { const { turned } = this.stage; for (const [name, up, side] of [['across', 'left and right', 'up and down'], ['ahead', 'up', 'right'], ['back', 'down', 'left']] as const) for (const el of this.app.querySelectorAll(`.${name}`)) el.textContent = turned ? side : up }
  /** Puts a remark in the half where the ball isn't. */
  private place() { const { stage, ui, said } = this; if (!said.until) return; const at = stage.toScreen(0, said.y * 0.45), { style } = ui.remark; style.left = `${at.x}px`; style.top = `${at.y}px`; style.maxWidth = `${(stage.turned ? 0.82 : 0.94) * stage.scale}px`; style.fontSize = `${clamp(stage.scale * 0.07, 18, 40)}px` }

  // The opening screen

  private choices() {
    const { ui } = this, radio = (group: string, value: string, checked: boolean, to: HTMLElement, pick: () => void) => {
      const label = document.createElement('label'), input = document.createElement('input')
      input.type = 'radio'; input.name = group; input.value = value; input.checked = checked; label.append(input); to.append(label)
      input.addEventListener('change', () => { this.wake(); this.sound?.tap(); pick(); this.describe() })
      return label
    }
    for (const s of STICKS) radio('sticks', String(s), s === this.sticks, ui.sticks, () => { this.sticks = s; if (!this.options.has('sticks')) saveSticks(s); this.demo() }).append(String(s))
    for (const l of LEVELS) radio('level', l, l === this.level, ui.levels, () => { this.level = l; if (!this.options.has('level')) saveLevel(l); this.demo() }).append(RIVALS[l].name)
    for (const c of CLOTHS) {
      const swatch = document.createElement('i'), name = document.createElement('span'), canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')!; canvas.width = 120; canvas.height = 90
      ctx.setTransform(210, 0, 0, -210, 60, 45); paint(c.id, ctx, HALF, END); swatch.append(canvas); name.className = 'unseen'; name.textContent = c.name
      radio('cloth', c.id, c === this.cloth, ui.cloths, () => { this.cloth = c; if (!this.options.has('cloth')) saveCloth(c); this.spread(c) }).append(swatch, name)
    }
    const easy = ui.easy as HTMLInputElement
    easy.checked = this.easy; easy.addEventListener('change', () => { this.easy = easy.checked; if (!this.options.has('easy')) saveEasy(this.easy); this.wake(); this.sound?.toggle(this.easy); this.demo() })
    this.describe()
  }
  private describe() { this.ui['level-line'].textContent = RIVALS[this.level].line; this.ui['cloth-line'].textContent = `${this.cloth.name}. ${this.cloth.line}` }
  /** The tablecloth trick: the old one goes, and everything on it stays where it was. */
  private spread(cloth: Cloth) {
    if (cloth === this.shown) return
    this.whip.start(this.stage, [this.effects.root, this.ball.root, this.players.root], this.calm.matches)
    this.shown = cloth; this.table.show(cloth); this.sound?.whip(); this.players.shake(); this.effects.cut()
  }
  /** Two computer players, behind the choices. The red one plays as well as it's going to. */
  private demo() { this.play(new Match([RIVALS.medium, RIVALS[this.level]], mulberry32(Math.random() * 1e9), { sticks: this.sticks, together: this.easy, first: Math.random() < 0.5 ? 0 : 1 })) }
  private play(match: Match) {
    this.match = match; this.joined = match instanceof Guest; this.owed = this.over = 0; this.sinking = undefined; this.dropped = 9; this.telling = []
    this.app.classList.toggle('easy-on', match.together); this.effects.clear(); this.table.set(match.table.rods); this.players.set(match.table.rods, this.joined)
    this.remember(); this.drift = this.was.map(() => 0); this.sent = 0; this.letGo(); this.tell()
  }
  private show(state: State) { this.state = state; this.app.dataset.state = state }
  private home() { this.meeting?.close(); this.games = 0; this.show('title'); this.spread(this.cloth); this.hush(); this.demo(); this.sound?.setActive(true) }
  private letGo() { this.input.clear(); this.thumb = this.stroke.pull = false; if (this.match) this.match.hands[0].pull = false }

  // Playing

  private begin(score = '') {
    const from = score.split('-').map(n => clamp(Math.floor(Number(n)) || 0, 0, TO_WIN - 1)) as [number, number]
    this.kickOff(new Match([undefined, RIVALS[this.level]], mulberry32(Math.random() * 1e9), { sticks: this.sticks, together: this.easy, first: this.games % 2 ? 1 : 0, score: from.length === 2 ? from : [0, 0] }), this.cloth)
  }
  private kickOff(match: Match, cloth: Cloth) {
    this.games++; this.show('playing'); this.spread(cloth); this.play(match); this.moved = this.kicked = 0; this.words()
    this.sound?.setActive(true); this.say('first', 1); (document.activeElement as HTMLElement | null)?.blur()
  }
  /** With two people, whatever one does happens to both, so each tells the other unless that's who said so. */
  private pause(tell = true) {
    this.letGo()
    if (this.state !== 'playing' || this.over) return
    if (tell) this.meeting.sure({ pause: true } satisfies Message)
    this.haptics.stop(); this.show('paused'); this.sound?.setActive(false); this.ui.resume.focus({ preventScroll: true })
  }
  private resume(tell = true) {
    if (this.state !== 'paused') return
    if (tell) this.meeting.sure({ pause: false } satisfies Message)
    this.show('playing'); this.letGo(); this.sound?.setActive(true); (document.activeElement as HTMLElement | null)?.blur()
    if (!this.meeting.busy) return
    this.tell() // the host might have scored just before they heard
    if (this.match.phase === 'over') this.over = 0.001 // or finished
    else if (document.hidden) this.pause() // nobody is looking at this one
  }

  private kick(backwards = false) {
    if (this.state !== 'playing') return
    const h = this.match.hands[0]
    if (backwards) h.backs = (h.backs + 1) % COUNT; else h.kicks = (h.kicks + 1) % COUNT
    this.kicked++
  }
  /** A finger slides the rods across the table, and pulls and flicks them along it. */
  private drag(dx: number, dy: number) {
    if (this.state !== 'playing') return
    const { stroke: s, stage, match } = this, w = stage.world(dx, -dy), now = performance.now(), by = w.x / stage.scale * THUMB.gain, ms = Math.max(1, now - s.time)
    match.hands[0].travel += by; this.moved += Math.abs(by)
    s.speed += (w.y / ms * 1000 - s.speed) * Math.min(1, ms / 24); s.time = now; s.at += w.y
    if (s.flicked) { s.low = s.high = s.at; if (Math.abs(s.speed) < THUMB.push) s.flicked = false; return }
    s.low = Math.min(s.low, s.at); s.high = Math.max(s.high, s.at)
    const kick = (backwards = false) => { this.kick(backwards); s.pull = false; s.flicked = true; s.low = s.high = s.at }
    if (s.at - s.low > THUMB.forward && s.speed > (s.pull ? THUMB.push : THUMB.flick)) kick()
    else if (match.together) { if (s.high - s.at > THUMB.forward && s.speed < -THUMB.flick) kick(true) }
    else if (s.pull) { if (s.at - s.low > THUMB.back * 2) { s.pull = false; s.low = s.high = s.at } } // eased it back
    else if (s.high - s.at > THUMB.back) { s.pull = true; s.low = s.at }
  }

  // Two devices

  /** The host starts every match, on their table. */
  private deal() {
    this.round++; this.meeting.sure({ start: { round: this.round, sticks: this.sticks, easy: this.easy, cloth: this.cloth.id } } satisfies Message)
    this.kickOff(new Host(this.sticks, this.easy, mulberry32(Math.random() * 1e9), this.games % 2 ? 1 : 0), this.cloth)
  }
  private obey(m: Message) {
    if (m.pause !== undefined) { if (m.pause) this.pause(false); else this.resume(false) }
    if (this.meeting.hosting) { if (m.again && this.match.phase === 'over') this.deal(); return }
    if (m.start) { const { start } = m; this.round = start.round; this.kickOff(new Guest(STICKS.find(s => s === start.sticks) ?? 4, !!start.easy), CLOTHS.find(c => c.id === start.cloth) ?? this.cloth) }
    if (!Array.isArray(m.events) || !Array.isArray(m.latest)) return
    this.catchUp(m.latest)
    if (this.match.phase === 'over') this.resume(false) // it was too late to pause
    for (const e of m.events) this.hear(e)
  }
  /** Puts the guest right, and hides the difference for a moment. */
  private catchUp(latest: number[]) {
    const { match, was, drift } = this
    if (!(match instanceof Guest)) return
    const before = this.places()
    if (match.hear(latest)) this.places().forEach((v, i) => { const moved = v - before[i]!; was[i]! += moved; drift[i]! -= moved })
  }
  private keepInTouch() {
    const { match, meeting, telling } = this
    if (match instanceof Guest) meeting.fast(this.round, ...match.wishes)
    else if (!(match instanceof Host)) return
    else if (telling.length) { meeting.sure({ events: telling, latest: match.latest } satisfies Message); this.telling = [] }
    else meeting.fast(this.round, ...match.latest)
  }

  /** Sound can only start inside a press. */
  private wake() { try { this.sound ??= new Sound(this.muted) } catch { return } if (this.state !== 'paused') this.sound.setActive(true) }
  private mute() { this.muted = !this.muted; saveMuted(this.muted); this.wake(); this.sound?.setMuted(this.muted); this.ui.mute.setAttribute('aria-pressed', String(this.muted)) }

  private say(when: When, y: number) { const { ui, said, match } = this, text = remark(when); ui.remark.textContent = text; said.y = y; said.until = this.time + 2; this.place(); ui.remark.toggleAttribute('data-show', true); ui.status.textContent = `${match.score[0]}–${match.score[1]}. ${text}` }
  private hush() { this.ui.remark.removeAttribute('data-show'); this.said.until = 0 }
  /** The brass rail, with a bead for each goal. */
  private tell() {
    const { ui, match: { score }, joined } = this
    ui.rail.replaceChildren(...([0, 1] as const).map(s => {
      const side = document.createElement('p'), name = document.createElement('b'), beads = document.createElement('span')
      side.className = `side ${s ? 'them' : 'you'}`; name.textContent = `${s ? 'Them' : 'You'} ${score[s]}`; side.style.setProperty('--ball', !!s === joined ? BLUE : RED)
      for (let i = 0; i < TO_WIN; i++) { const bead = document.createElement('i'); bead.classList.toggle('full', i < score[s]); beads.append(bead) }
      side.append(name, beads); return side
    }))
  }

  private hear(e: Event) {
    const { effects, match, haptics, players } = this, playing = this.state === 'playing', sound = playing ? this.sound : undefined, { look } = this.table, calm = this.calm.matches
    if (e.type === 'foot') {
      if (e.speed > 0.7 && !calm) effects.hit(e.x, e.y, e.nx, e.ny, clamp(e.speed / 4, 0, 1) * 0.8, e.kick ? ['#ffffff', '#ffe9a8'] : look.bits)
      if (e.speed > 0.12) sound?.clack(e.speed)
      if (e.speed > 1.3 && !e.kick) players.wince(e.rod, e.man)
      if (playing && !e.side && e.kick) haptics.play(FEEL.kick)
    } else if (e.type === 'wall') { if (e.speed > 0.1) sound?.wall(e.speed); if (e.speed > 1.2 && !calm) effects.hit(e.x, e.y, e.nx, e.ny, 0.25, look.bits) }
    else if (e.type === 'swing') sound?.swing(e.power)
    else if (e.type === 'stop') { if (!e.side) { sound?.stop(e.speed); if (playing) haptics.play(FEEL.stop) } }
    else if (e.type === 'thump') { if (!playing) return; sound?.thump(); this.jolt = 0.8; players.shake(); haptics.play(FEEL.thump); this.say('thump', match.table.ball.y > 0 ? -1 : 1) }
    else if (e.type === 'serve') { this.dropped = 0; this.sinking = undefined; effects.cut(); this.remember(); this.drift.fill(0); if (!e.first) sound?.serve() }
    else if (e.type === 'goal') {
      const { x, y, vx, vy } = match.table.ball
      this.sinking = { x, y, vx, vy, at: 0 }; effects.cut(); players.celebrate(e.by)
      if (!playing) return
      this.jolt = 0.7; this.tell(); sound?.drop(); sound?.spin(); haptics.play(e.by ? FEEL.against : FEEL.goal)
      if (!calm && !e.by) effects.party(0, END * 0.9, -1)
      if (match.phase !== 'over') { sound?.crowd(e.by ? 'sorry' : 'pleased'); this.say(aboutGoal(e, match.score), e.by ? 1 : -1) }
    } else if (playing) { this.over = 0.001; this.hush(); sound?.crowd(e.winner ? 'lost' : 'won') }
  }

  private finish() {
    const { ui, match: { score } } = this, won = score[0] > score[1]
    ui.end.textContent = `You ${won ? 'won' : 'lost'}, ${Math.max(...score)}–${Math.min(...score)}.`; ui.verdict.textContent = remark(won ? 'won' : score[0] === TO_WIN - 1 ? 'close' : 'lost')
    ui.again.firstElementChild!.textContent = again(this.games); ui.home.firstElementChild!.textContent = this.meeting.busy ? 'Leave' : 'Change things'
    this.letGo(); this.show('results'); if (won) this.sound?.win(); else this.sound?.lose()
    ui.again.focus({ preventScroll: true })
  }

  // Every frame

  private places() { const { ball, rods } = this.match.table; return [ball.x, ball.y, ...rods.flatMap(r => [r.x, r.f])] }
  private remember() { this.was = this.places() }
  private advance(dt: number) {
    const { match, input, stage } = this, playing = this.state === 'playing', mine = match.hands[0]
    if (playing) {
      const push = input.push, w = stage.world(push.x, push.y)
      this.keyed = w.x ? Math.min(1, this.keyed + dt / KEYS.rise) : 0
      const by = w.x * lerp(KEYS.slow, KEYS.fast, this.keyed) * dt; mine.travel += by; this.moved += Math.abs(by)
      mine.pull = !match.together && (this.stroke.pull || this.thumb || w.y < 0)
    }
    this.owed += dt
    const steps = Math.floor(this.owed / STEP), from = playing ? this.sent : mine.travel, to = mine.travel
    for (let i = 1; i <= steps; i++) {
      this.owed -= STEP; this.remember()
      if (playing) mine.travel = lerp(from, to, i / steps) // spread over the steps, so that your slide is smooth
      const events = match.step()
      for (const e of events) this.hear(e)
      if (match instanceof Host) this.telling.push(...tell(events, match.table.rods.length))
    }
    if (steps) this.sent = mine.travel
    if (playing) this.keepInTouch()
  }
  /** How far your hands had slid at the last step. */
  private sent = 0
  private tick(dt: number) {
    const { stage, state, players, ball, effects, table, ui } = this, calm = this.calm.matches
    if (state === 'paused') dt = 0 // still drawn, because the device might be turned
    this.time += dt
    const waiting = state === 'title' || state === 'meeting'
    if (waiting && this.match.phase === 'over') this.demo()
    if (waiting || state === 'playing') this.advance(dt)

    const { match, drift, was } = this, { table: t } = match, k = clamp(this.owed / STEP, 0, 1), fade = Math.exp(-dt * 18)
    const now = this.places().map((v, i) => lerp(was[i]!, v, k) + (drift[i]! *= fade))
    let [x, y] = now as [number, number], sunk = 0
    this.dropped += dt
    const s = this.sinking
    if (s) { s.at += dt; const far = Math.min(s.at, 0.3); x = clamp(s.x + s.vx * far * 0.4, -0.14, 0.14); y = Math.sign(s.y) * Math.min(END + 0.036, Math.abs(s.y) + Math.abs(s.vy) * far); sunk = smooth(0, 0.22, s.at - 0.02) }
    else if (this.dropped < 0.22 && !calm) sunk = -((1 - this.dropped / 0.22) ** 2) * 4
    ball.root.visible = !s || s.at < 0.5
    ball.update(x, y, s ? 0 : t.ball.vx, s ? 0 : t.ball.vy, dt, sunk)
    if (!s && dt) effects.streak(x, y, Math.hypot(t.ball.vx, t.ball.vy), table.look.trail, calm)
    players.update(t.rods, t.rods.map((_, i) => [now[2 + i * 2]!, now[3 + i * 2]!]), match.playing, match.together, { x, y }, stage.turned, dt, calm)
    effects.update(dt); this.whip.update(dt)

    if (this.over && (this.over += dt) > SINK) { this.over = 0; this.finish() }
    // A remark goes when it's been read, or when the ball comes near it.
    if (this.said.until && (this.time > this.said.until || match.phase === 'play' && this.dropped > 0.6 && Math.abs(y - this.said.y * 0.45) < 0.2)) this.hush()
    const touch = this.app.classList.contains('touch'), lying = stage.turned, help = state !== 'playing' || match.time < 1 ? '' : this.moved < 0.2 ? touch ? `Drag ${lying ? 'up and down' : 'left and right'} to slide` : lying ? '↑ and ↓ slide them all' : '← and → slide your rod' : this.kicked < 2 ? touch ? `Tap to kick, or flick ${lying ? 'right' : 'up'}` : lying ? '→ kicks, and ← kicks backwards' : '↑ kicks. Hold ↓ first for a harder one' : ''
    ui.help.toggleAttribute('data-show', !!help && !this.said.until); if (help && ui.help.textContent !== help) ui.help.textContent = help
    this.sound?.room(state === 'paused' ? 0 : state === 'playing' ? 0.8 : 0.5)
    this.fit(dt); stage.render()
  }

  dispose() { this.meeting.close(); cancelAnimationFrame(this.frame); this.controller.abort(); this.input.dispose(); this.stats?.remove(); for (const id of ['sticks', 'levels', 'cloths'] as const) this.ui[id].querySelectorAll('label').forEach(l => l.remove()); this.stage.dispose(); this.sound?.setActive(false) }
}
