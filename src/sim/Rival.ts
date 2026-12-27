import { clamp } from './Noise.ts'
import type { Hand, Rod } from './Rods.ts'
import { BALL, END, FOOT, GOAL, HALF, MAN, RULES, STEP } from './Table.ts'
import type { Body, Side } from './Table.ts'

export const LEVELS = ['easy', 'medium', 'hard'] as const
export type Level = (typeof LEVELS)[number]
/** late: how old its picture of the ball is. speed: how fast it slides. miss: how badly it lines up. wind: how far it pulls back. aims: how often it looks for the gap. */
export interface Player { late: number; speed: number; miss: number; wind: number; aims: number }
export const RIVALS: Record<Level, Player & { name: string; line: string }> = {
  easy: { name: 'Easy', line: 'Only came for the pies.', late: 0.42, speed: 0.8, miss: 0.085, wind: 0, aims: 0 },
  medium: { name: 'Medium', line: 'Has a lucky side.', late: 0.28, speed: 1.2, miss: 0.045, wind: 0.4, aims: 0.3 },
  hard: { name: 'Hard', line: 'Banned from the Red Lion.', late: 0.18, speed: 2, miss: 0.022, wind: 0.9, aims: 0.85 },
}
const SPAN = HALF - BALL
/** Where a ball ends up across the table, after bouncing off the sides. */
export function folded(x: number) { const u = ((x + SPAN) % (4 * SPAN) + 4 * SPAN) % (4 * SPAN); return u < 2 * SPAN ? u - SPAN : 3 * SPAN - u }

/** How far off centre to hit the ball, for it to get as far as it can past the other side's feet. */
function gap(rods: readonly Rod[], index: number, side: Side, x: number, y: number) {
  const to = side ? -1 : 1, theirs = rods.filter((r, i) => r.side !== side && (i - index) * to > 0).sort((a, b) => (a.y - b.y) * to)
  let best = 0, most = -1
  for (const s of [0, 0.4, -0.4, 0.8, -0.8]) {
    const slope = Math.tan(-s * RULES.slice), across = (far: number) => folded(x + slope * (far - y)) * to
    let through = 0
    for (const r of theirs) { const at = across(r.y * to); if (r.men.some(m => Math.abs(r.x + m - at) < MAN + BALL * 0.7)) break; through++ }
    if (through === theirs.length && Math.abs(across(END)) < GOAL) through += 2
    if (through > most) { most = through; best = s }
  }
  return best * MAN
}

/** A computer player. It has the same hands as you, and thinks as if its own goal is at the bottom. */
export class Rival {
  readonly player: Player
  private random: () => number
  private until = 0
  private error = 0
  private aim = 0
  /** How far off centre it means to hit the ball, once it has made up its mind. */
  private shot?: number
  private wound = 0
  private rest = 0
  constructor(player: Player, random: () => number) { this.player = player; this.random = random }

  /** Moves its hands, from a late look at the ball. */
  think(h: Hand, rods: readonly Rod[], index: number, side: Side, seen: Body, together: boolean) {
    const p = this.player, { random } = this, to = side ? -1 : 1, rod = rods[index]
    if (!rod) return
    if ((this.until -= STEP) <= 0) { this.until = 0.3 + random() * 0.25; this.error = (random() + random() - 1) * 2 * p.miss; this.aim = random() < p.aims ? 1 : 0; this.shot = undefined }
    const x = seen.x * to, vx = seen.vx * to, vy = seen.vy * to, bx = clamp(x + vx * p.late, -SPAN, SPAN), ahead = (seen.y * to + vy * p.late) - rod.y * to
    // Where the ball will be when it gets to these feet.
    const time = ahead > FOOT && vy < -0.2 ? Math.min(1.2, ahead / -vy) : 0, at = folded(bx + vx * time)
    let shift = 0
    const reach = ahead > -RULES.back - 0.01 && ahead < RULES.forward + FOOT + BALL && Math.abs(vy) < 1.3
    if (reach && this.aim) { if (this.shot === undefined) this.shot = gap(rods, index, side, bx, seen.y * to); shift = this.shot } else this.shot = undefined
    // The player who has the least far to go.
    const want = at + shift + this.error * (0.5 + Math.hypot(vx, vy) * 0.5), men = rod.men, man = men.reduce((a, b) => Math.abs(clamp(want - b, -rod.most, rod.most) + b - want) + Math.abs(want - b - rod.x * to) * 0.4 < Math.abs(clamp(want - a, -rod.most, rod.most) + a - want) + Math.abs(want - a - rod.x * to) * 0.4 ? b : a)
    const off = clamp(want - man, -rod.most, rod.most) - rod.x * to, by = clamp(off * 14, -p.speed, p.speed) * STEP
    h.travel += to * by * (together ? 0.34 / rod.most : 1)
    if ((this.rest -= STEP) > 0) { h.pull = false; return }
    const lined = Math.abs(man + rod.x * to - bx) < MAN * 0.95 + p.miss * 0.4, moving = Math.abs(vy) > 0.4
    if (!reach || !lined || moving && ahead > 0 && this.random() > 0.02 / (0.2 + p.wind)) { if (!reach) { this.wound = 0; h.pull = false } return } // let it settle first, if there's any point
    this.wound += STEP; h.pull = p.wind > 0 && ahead > 0 && !moving
    if (this.wound > 0.06 + (ahead > 0 ? p.wind * RULES.pull : 0)) { h.kicks++; h.pull = false; this.wound = 0; this.rest = 0.3 }
  }
}
