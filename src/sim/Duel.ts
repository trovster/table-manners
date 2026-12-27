import { Match } from './Match.ts'
import type { Event } from './Match.ts'
import type { Hand, Sticks } from './Rods.ts'
import type { Side } from './Table.ts'

/** Steps of the guest's hands that can wait to be played before the host hurries through them, and that the guest plays on alone. */
const LATE = 16
const ALONE = 120
const still = () => 0.5
const pack = (h: Hand) => [-h.travel, (h.pull ? 1 : 0) + 2 * (h.kicks % 1024) + 2048 * (h.backs % 1024)]
const unpack = (h: Hand, travel: number, code: number) => { const c = Math.max(0, Math.floor(code)); h.travel = travel; h.pull = !!(c % 2); h.kicks = Math.floor(c / 2) % 1024; h.backs = Math.floor(c / 2048) % 1024 }

/**
 * Two people on two devices, as in Puck Around. Each has a match with themselves at the bottom. The host's is the real one: the
 * guest sends what their hands did at every step, and the host reports back what came of it.
 */
export class Host extends Match {
  private queue: { n: number; travel: number; code: number }[] = []
  private heard = 0
  private used = 0
  private steps = 0
  constructor(sticks: Sticks, together: boolean, random: () => number, first: Side = 0) { super([undefined, undefined], random, { sticks, together, first }) }

  step() {
    this.steps++
    do { const next = this.queue.shift(); if (next) { this.used = next.n; unpack(this.hands[1], next.travel, next.code) } } while (this.queue.length > LATE)
    return super.step()
  }
  /** What the guest's hands did: the number of the first step, then two numbers for each. They repeat themselves, in case some of it was lost. */
  hear([first, ...at]: number[]) {
    if (!Number.isSafeInteger(first) || !at.every(Number.isFinite)) return
    for (let i = 0; i + 1 < at.length; i += 2) { const n = first! + i / 2; if (n > this.heard) { this.heard = n; this.queue.push({ n, travel: at[i]!, code: at[i + 1]! }) } }
  }
  /** For the guest: how many steps this is, the last of theirs that it used, and how things stand. */
  get latest() { return [this.steps, this.used, ...this.report] }
}

/** The guest's copy. It moves their rods at once and guesses the rest. When the host's news comes, it starts again from there and replays what the host hasn't seen yet. */
export class Guest extends Match {
  private wished: Hand[] = []
  private first = 1
  private seen = 0
  constructor(sticks: Sticks, together: boolean) { super([undefined, undefined], still, { sticks, together }) }

  /** Only the host knows about goals, serves and their own kicks. The rest shouldn't wait. */
  step(): Event[] {
    if (this.wished.length >= ALONE) return [] // the host has gone quiet
    this.wished.push({ ...this.hands[0] })
    return super.step().filter(guessed)
  }
  /** Returns whether anything changed. News can arrive in the wrong order, and only the latest matters. */
  hear([steps, used, ...report]: number[]) {
    if (!(steps! > this.seen) || !Number.isSafeInteger(used) || !this.follow(report)) return false
    const mine = this.hands[0], now = { ...mine }, { wished } = this
    this.seen = steps!
    wished.splice(0, used! - this.first + 1); this.first = Math.max(this.first, used! + 1)
    for (const w of wished) { Object.assign(mine, w); super.step() }
    Object.assign(mine, now)
    return true
  }
  /** For the host: every step that it hasn't used yet. */
  get wishes() { return [this.first, ...this.wished.flatMap(pack)] }
}

/** What the guest works out for themselves: walls, and their own feet. */
const guessed = (e: Event) => e.type === 'wall' || (e.type === 'foot' || e.type === 'swing' || e.type === 'stop') && !e.side
const other = (side: Side): Side => side ? 0 : 1
/** What the host has to tell the guest about, from the guest's end. */
export const tell = (events: Event[], rods: number) => events.flatMap((e): Event[] => {
  switch (e.type) {
    case 'foot': return e.side ? [] : [{ ...e, side: 1, rod: rods - 1 - e.rod, x: -e.x, y: -e.y, nx: -e.nx, ny: -e.ny }]
    case 'swing': return e.side ? [] : [{ ...e, side: 1, rod: rods - 1 - e.rod }]
    case 'stop': return e.side ? [] : [{ ...e, side: 1 }]
    case 'goal': return [{ ...e, by: other(e.by) }]
    case 'over': return [{ ...e, winner: other(e.winner) }]
    case 'serve': return [{ ...e, to: other(e.to) }]
    case 'thump': return [e]
    default: return []
  }
})

/** What two devices tell each other for certain. Everything else is numbers that can get lost. */
export interface Message { start?: { round: number; sticks: Sticks; easy: boolean; cloth: string }; pause?: boolean; again?: boolean; events?: Event[]; latest?: number[] }
