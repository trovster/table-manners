import { clamp } from './Noise.ts'
import { lineUp } from './Rods.ts'
import type { Rod, Sticks } from './Rods.ts'

/** Everything is measured in table widths and seconds. x runs across and y runs along. Side 0 defends the bottom, y = -END. */
export type Side = 0 | 1
export const STEP = 1 / 240
export const HALF = 0.5
export const END = 0.85
export const BALL = 0.03
/** Half the width of a goal, and how round the corners are. */
export const GOAL = 0.17
export const CORNER = 0.12
/** Half the width of a pair of feet, which is less than the player, and half their depth. */
export const MAN = 0.036
export const FOOT = 0.018
export const RULES = {
  /** How the ball slows down, and what a wall gives back. */
  drag: 0.3, stop: 0.06, wall: 0.72,
  /** What a foot gives back when it's standing still, for a gentle ball and a fast one. */
  trap: 0.1, block: 0.45, gentle: 1.1,
  cap: 3.5,
  /** A ball this fast knocks a rod that nobody is holding out of its way, and keeps this much of its speed. */
  loose: 2, through: 0.86,
  /** How fast a foot swings, for a tap and for a full pull. How far it goes forwards and back, and how long a full pull takes. */
  tap: 1.4, full: 2.45, forward: 0.085, back: 0.075, pull: 0.45,
  /** How far off straight the edge of a foot sends the ball, in radians, and how much of a slide goes with it. */
  slice: 0.5, slide: 0.45,
  /** The corners are raised, so that the ball rolls out of them. */
  ramp: 1.6,
}
export interface Body { x: number; y: number; vx: number; vy: number }
export type Contact = { x: number; y: number; nx: number; ny: number; speed: number } & ({ type: 'foot'; rod: number; man: number; side: Side; kick: boolean } | { type: 'wall' })

/** The ball, the walls, and all the feet. */
export class Table {
  readonly ball: Body = { x: 0, y: 0, vx: 0, vy: 0 }
  readonly rods: Rod[]
  constructor(sticks: Sticks) { this.rods = lineUp(sticks) }

  /** Moves the ball for one step. The rods have already moved. Returns the side that scored, if one did. */
  step(contacts: Contact[], playing: readonly [number, number] = [-1, -1], together = false): Side | undefined {
    const { ball: b } = this, slow = Math.exp(-RULES.drag * STEP), v = Math.hypot(b.vx, b.vy), k = v ? slow * Math.max(0, v - RULES.stop * STEP) / v : 0
    b.vx *= k; b.vy *= k
    const cx = Math.abs(b.x) - 0.3, cy = Math.abs(b.y) - (END - 0.24)
    if (cx > 0 && cy > 0) { const a = RULES.ramp * Math.min(1, (cx + cy) * 4) * STEP; b.vx -= Math.sign(b.x) * a * 0.6; b.vy -= Math.sign(b.y) * a }
    b.x += b.vx * STEP; b.y += b.vy * STEP
    this.rods.forEach((rod, i) => { if (!rod.up) this.feet(rod, i, together || i === playing[rod.side], contacts) })
    this.walls(contacts)
    const fast = Math.hypot(b.vx, b.vy)
    if (fast > RULES.cap) { b.vx *= RULES.cap / fast; b.vy *= RULES.cap / fast }
    if (Math.abs(b.y) > END + BALL * 0.5) return b.y > 0 ? 0 : 1
    return
  }

  private feet(rod: Rod, index: number, playing: boolean, contacts: Contact[]) {
    const { ball: b } = this, to = rod.side ? -1 : 1, y = rod.y + to * rod.f, vy = to * rod.fv
    if (Math.abs(b.y - y) > FOOT + BALL + 0.012) return
    rod.men.forEach((m, man) => {
      const x = rod.x + m, dx = b.x - x, dy = b.y - y, ex = Math.abs(dx) - MAN, ey = Math.abs(dy) - FOOT
      if (ex > BALL || ey > BALL + 0.012) return
      const kick = rod.state === 'kick' && Math.abs(rod.fv) > 0.3
      // A ball that is stopped at somebody's feet goes along with them.
      if (playing && !kick && ex < 0 && ey > BALL - 0.006 && Math.abs(b.vy - vy) < 0.55 && Math.abs(b.vx - rod.vx) < 1.6) { const g = Math.min(1, STEP * 22); b.vx += (rod.vx - b.vx) * g; b.vy += (vy - Math.sign(dy) * Math.max(0, ey - BALL) * 12 - b.vy) * g }
      if (ey >= BALL) return
      let nx = 0, ny = 0, in_ = 0
      if (ex > 0 && ey > 0) { const d = Math.hypot(ex, ey); if (d >= BALL || !d) return; nx = Math.sign(dx) * ex / d; ny = Math.sign(dy) * ey / d; in_ = BALL - d }
      else if (kick || ex < ey) { ny = kick ? Math.sign(vy) : Math.sign(dy) || to; in_ = kick ? FOOT + BALL - ny * dy : BALL - ey }
      else { nx = Math.sign(dx) || 1; in_ = BALL - ex }
      b.x += nx * in_; b.y += ny * in_
      const speed = -((b.vx - rod.vx) * nx + (b.vy - vy) * ny)
      if (speed <= 0) return
      if (!playing && !kick && !rod.over && speed > RULES.loose && Math.abs(ny) > 0.5) { // nobody has hold of it
        rod.f = -to * ny * RULES.forward; rod.state = 'home'; rod.up = true; rod.knocked = 0.12; b.vx *= RULES.through; b.vy *= RULES.through; b.x -= nx * in_; b.y -= ny * in_
        contacts.push({ type: 'foot', rod: index, man, side: rod.side, kick: false, x: b.x, y: b.y, nx, ny, speed: speed * 0.5 }); return
      }
      const give = kick ? RULES.block : speed < RULES.gentle ? RULES.trap : RULES.block
      contacts.push({ type: 'foot', rod: index, man, side: rod.side, kick, x: b.x - nx * BALL, y: b.y - ny * BALL, nx, ny, speed })
      b.vx += (1 + give) * speed * nx; b.vy += (1 + give) * speed * ny
      if (kick && Math.abs(ny) > 0.5) { // the edge of the foot, or a slide, sends it off to one side
        const out = Math.abs(b.vy), a = clamp(dx / MAN, -1, 1) * RULES.slice
        b.vx = b.vx * 0.3 + Math.tan(a) * out + rod.vx * RULES.slide
      }
    })
  }

  private walls(contacts: Contact[]) {
    const { ball: b } = this
    const bounce = (nx: number, ny: number) => { // the way out of the table
      const speed = b.vx * nx + b.vy * ny
      if (speed <= 0) return
      contacts.push({ type: 'wall', x: b.x + nx * BALL, y: b.y + ny * BALL, nx: -nx, ny: -ny, speed })
      b.vx -= (1 + RULES.wall) * speed * nx; b.vy -= (1 + RULES.wall) * speed * ny
    }
    const ax = Math.abs(b.x) - (HALF - CORNER), ay = Math.abs(b.y) - (END - CORNER), d = Math.hypot(ax, ay), reach = CORNER - BALL
    if (ax > 0 && ay > 0 && d > reach) { const nx = Math.sign(b.x) * ax / d, ny = Math.sign(b.y) * ay / d; b.x = Math.sign(b.x) * (HALF - CORNER) + nx * reach; b.y = Math.sign(b.y) * (END - CORNER) + ny * reach; bounce(nx, ny) }
    if (Math.abs(b.x) > HALF - BALL) { const out = Math.sign(b.x); b.x = out * (HALF - BALL); bounce(out, 0) }
    if (Math.abs(b.y) <= END - BALL) return
    const out = Math.sign(b.y)
    if (Math.abs(b.x) >= GOAL) { b.y = out * (END - BALL); bounce(0, out); return }
    // In the mouth of a goal, only its two posts are in the way.
    const px = b.x < 0 ? -GOAL : GOAL, dx = px - b.x, dy = out * END - b.y, far = Math.hypot(dx, dy)
    if (far < BALL && far) { b.x = px - dx / far * BALL; b.y = out * END - dy / far * BALL; bounce(dx / far, dy / far) }
  }
}
