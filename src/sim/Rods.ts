import { clamp } from './Noise.ts'
import { END, FOOT, HALF, RULES, STEP } from './Table.ts'
import type { Body, Side } from './Table.ts'

export const STICKS = [2, 3, 4] as const
export type Sticks = (typeof STICKS)[number]
/** How many are on each rod, from one goal to the other, and whose it is. */
const LINES: Record<Sticks, readonly [number, Side][]> = {
  2: [[1, 0], [3, 1], [3, 0], [1, 1]],
  3: [[1, 0], [3, 1], [4, 0], [4, 1], [3, 0], [1, 1]],
  4: [[1, 0], [2, 0], [3, 1], [5, 0], [5, 1], [3, 0], [2, 1], [1, 1]],
}
/** How far apart they stand, for this many on a rod. Together they reach the whole width, except that a goalie leaves the corners to the slope. */
const APART = [0, 0, 0.42, 0.3, 0.23, 0.185]
const GOALIE = 0.3

/** rest: feet down. pull: wound back, with the feet up. kick: swinging. home: on the way back. */
export const STATES = ['rest', 'pull', 'kick', 'home'] as const
export interface Rod {
  readonly side: Side; readonly y: number
  /** Where each player is along it, and how far it slides each way. */
  readonly men: readonly number[]; readonly most: number
  x: number; vx: number
  /** How far the feet are forward of the rod, and how fast they are going. */
  f: number; fv: number
  state: (typeof STATES)[number]
  /** How far back it has been pulled, from 0 to 1. */
  pull: number
  /** The feet are off the ground, so the ball goes under. */
  up: boolean
  /** Stepping over a ball that is behind them, to kick it. */
  over: boolean
  /** Seconds until its feet are down again, after a hard ball knocked it out of the way. */
  knocked: number
}
export function lineUp(sticks: Sticks): Rod[] {
  const line = LINES[sticks], first = END - 0.11
  return line.map(([n, side], i) => ({ side, y: -first + i * 2 * first / (line.length - 1), men: Array.from({ length: n }, (_, k) => (k - (n - 1) / 2) * APART[n]!), most: n === 1 ? GOALIE : HALF - 0.05 - (n - 1) * APART[n]! / 2, x: 0, vx: 0, f: 0, fv: 0, state: 'rest', pull: 0, up: false, over: false, knocked: 0 }))
}

/** What somebody's hands are doing. These only ever count up, or down, so that nothing is missed if some of it gets lost on the way. */
export interface Hand { /** How far they have slid, in all. */ travel: number; pull: boolean; kicks: number; backs: number }
export const hand = (): Hand => ({ travel: 0, pull: false, kicks: 0, backs: 0 })

/** Swings the feet for one step. */
export function swing(rod: Rod, pull: boolean, kick: 0 | 1 | -1) {
  const was = rod.f
  if (rod.over) { rod.state = 'pull'; rod.f -= 1.1 * STEP; if (rod.f <= -RULES.back) { rod.over = false; kick = 1 } }
  if (kick && !rod.over && rod.state !== 'kick') { rod.state = 'kick'; rod.fv = kick * (RULES.tap + (RULES.full - RULES.tap) * rod.pull) }
  if (rod.state === 'kick') {
    rod.f += rod.fv * STEP
    if (rod.fv > 0 ? rod.f >= RULES.forward : rod.f <= -RULES.forward) { rod.state = 'home'; rod.pull = 0 }
  } else if (rod.over) { /* on its way */ } else if (pull && rod.state !== 'home') {
    rod.state = 'pull'; rod.pull = Math.min(1, rod.pull + STEP / RULES.pull)
    const to = -RULES.back * (0.55 + 0.45 * rod.pull); rod.f += clamp(to - rod.f, -0.9 * STEP, 0.9 * STEP)
  } else {
    rod.pull = Math.max(0, rod.pull - STEP * 2.5) // so that it still counts if you let go just before you kick
    rod.f += (0 - rod.f) * Math.min(1, STEP * 16); rod.state = Math.abs(rod.f) < 0.012 ? 'rest' : 'home'
  }
  if (rod.state !== 'kick') rod.fv = (rod.f - was) / STEP
}

/** Which of this side's rods can do something about the ball first. */
export function nearest(rods: readonly Rod[], side: Side, ball: Body): { index: number; score: (i: number) => number } {
  const score = (i: number) => {
    const rod = rods[i]!, to = side ? -1 : 1, ahead = (ball.y - rod.y) * to, speed = ball.vy * to
    // From just behind its feet to as far as it can kick.
    const far = ahead > 0 ? Math.max(0, ahead - RULES.forward - FOOT) : Math.max(0, -ahead - RULES.back), coming = ahead > 0 ? -speed : speed
    return far ? coming > 0.12 ? Math.min(far / coming, far / 0.35 + 0.4) : far / 0.35 + 0.4 : coming < -1.2 ? 0.25 : 0
  }
  let index = -1
  rods.forEach((r, i) => { if (r.side === side && (index < 0 || score(i) < score(index))) index = i })
  return { index, score }
}
/** Seconds that a rod keeps control for, at least, and how much better another has to be. */
export const KEEP = 0.2
const BETTER = 0.12
/** Whether to change to another rod. Never in the middle of a pull or a kick. */
export function pick(rods: readonly Rod[], side: Side, ball: Body, now: number, held: number): number {
  const rod = rods[now], best = nearest(rods, side, ball)
  if (!rod) return best.index
  if (rod.state === 'pull' || rod.state === 'kick' || held < KEEP) return now
  return best.score(best.index) < best.score(now) - BETTER ? best.index : now
}
