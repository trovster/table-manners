import assert from 'node:assert/strict'
import { test } from 'node:test'
import { HELD, Match } from '../src/sim/Match.ts'
import { mulberry32 } from '../src/sim/Noise.ts'
import { STICKS, lineUp, pick } from '../src/sim/Rods.ts'
import { BALL, CORNER, END, FOOT, GOAL, HALF, MAN, RULES, STEP, Table } from '../src/sim/Table.ts'

const half = () => 0.5
const inside = b => { const ax = Math.abs(b.x) - (HALF - CORNER), ay = Math.abs(b.y) - (END - CORNER); return Math.abs(b.x) <= HALF - BALL + 1e-9 && (Math.abs(b.y) <= END - BALL + 1e-9 || Math.abs(b.x) < GOAL) && !(ax > 0 && ay > 0 && Math.hypot(ax, ay) > CORNER - BALL + 1e-9) }

test('the ball never leaves the table, except through a goal, however hard it is hit', () => {
  const random = mulberry32(4)
  let goals = 0
  for (let i = 0; i < 400; i++) {
    const t = new Table(STICKS[i % 3]), a = random() * 7; for (const r of t.rods) r.up = i % 2 === 0
    Object.assign(t.ball, { x: (random() - 0.5) * 0.8, y: (random() - 0.5) * 1.3, vx: Math.cos(a) * RULES.cap, vy: Math.sin(a) * RULES.cap })
    for (let s = 0; s < 600; s++) { if (t.step([]) !== undefined) { goals++; break } assert.ok(inside(t.ball), JSON.stringify(t.ball)); assert.ok(Number.isFinite(t.ball.vx)) }
  }
  assert.ok(goals > 40, `${goals} goals`)
})
test('a fast ball never goes through a foot that is down and held, and rolls under one that is up', () => {
  for (const up of [false, true]) for (const speed of [0.3, 1.5, RULES.cap]) for (const from of [-1, 1]) for (const off of [-0.03, 0, 0.03]) {
    const t = new Table(4), i = 3, rod = t.rods[i]
    t.rods.forEach((r, j) => { r.up = j !== i || up })
    Object.assign(t.ball, { x: off, y: rod.y + from * 0.12, vx: 0, vy: -from * speed })
    for (let s = 0; s < 0.24 / speed * 240 * 1.4; s++) t.step([], [3, -1])
    const passed = (t.ball.y - rod.y) * from < 0
    assert.equal(passed, up, `up ${up}, speed ${speed}, from ${from}`)
  }
})
test('a hard ball knocks a rod aside that nobody is holding', () => {
  const t = new Table(4); t.rods.forEach((r, j) => { r.up = j !== 3 }); Object.assign(t.ball, { x: 0, y: t.rods[3].y + 0.12, vx: 0, vy: -3 })
  for (let s = 0; s < 30; s++) { t.step([], [1, -1]); }
  assert.ok(t.ball.y < t.rods[3].y); assert.ok(t.rods[3].knocked > 0); assert.ok(Math.hypot(t.ball.vx, t.ball.vy) > 2)
})
test('somebody can reach the ball anywhere it can stop', () => {
  // Between two rows is fine, because the table gets thumped. Across the table, there must be no gaps.
  for (const sticks of STICKS) for (const rod of lineUp(sticks)) for (let x = -HALF + BALL; x <= HALF - BALL; x += 0.01) {
    if (rod.men.length === 1) { if (Math.abs(x) < GOAL + 0.05) assert.ok(Math.abs(x) <= rod.most + MAN); continue }
    assert.ok(rod.men.some(m => Math.abs(x - m) <= rod.most + MAN), `${sticks} sticks, ${rod.men.length} men, x ${x.toFixed(2)}`)
  }
})
test('both sides have the same players, in the same places', () => {
  for (const sticks of STICKS) { const rods = lineUp(sticks), n = rods.length; assert.equal(n, sticks * 2); rods.forEach((r, i) => { const o = rods[n - 1 - i]; assert.equal(r.men.length, o.men.length); assert.notEqual(r.side, o.side); assert.ok(Math.abs(r.y + o.y) < 1e-9) }) }
})

/** A match with nobody moving but you, and the ball put down somewhere. */
const alone = (ball, options) => { const m = new Match([undefined, undefined], half, options); m.step(); Object.assign(m.table.ball, { x: 0, y: 0, vx: 0, vy: 0, ...ball }); return m }
const run = (m, seconds, each) => { const events = []; for (let i = 0; i < seconds / STEP; i++) { each?.(i); events.push(...m.step()) } return events }

test('you have hold of the rod that is nearest the ball, and never lose it in the middle of a pull or a kick', () => {
  const rods = lineUp(4)
  for (const i of [0, 1, 3, 5]) assert.equal(pick(rods, 0, { x: 0, y: rods[i].y + 0.03, vx: 0, vy: 0 }, -1, 1), i)
  for (const state of ['pull', 'kick']) { rods[1].state = state; assert.equal(pick(rods, 0, { x: 0, y: rods[5].y, vx: 0, vy: 0 }, 1, 9), 1) }
  rods[1].state = 'rest'
  assert.equal(pick(rods, 0, { x: 0, y: rods[5].y, vx: 0, vy: 0 }, 1, 0.1), 1, 'not for the first moment')
  assert.equal(pick(rods, 0, { x: 0, y: rods[5].y, vx: 0, vy: 0 }, 1, 0.3), 5)
  assert.equal(pick(rods, 0, { x: 0, y: 0.1, vx: 0, vy: -2 }, 5, 0.3), 3, 'a ball on its way back is for the row it gets to next')
})
test('a tap always kicks the ball forwards, from in front of the feet or behind them, and a pull kicks it harder', () => {
  const y = lineUp(4)[3].y, shot = (dy, pull) => { const m = alone({ y: y + dy }); m.table.rods.forEach((r, i) => { if (i !== 3) r.up = true }); let best = -9; run(m, 1, i => { m.hands[0].pull = i > 60 && i < 60 + pull * 240; if (i === 61 + Math.round(pull * 240)) m.hands[0].kicks++; best = Math.max(best, m.table.ball.vy) }); return best }
  for (const dy of [0.05, 0.07, 0.09, -0.05, -0.06]) assert.ok(shot(dy, 0) > 1.2, `a tap from ${dy}: ${shot(dy, 0)}`)
  assert.ok(shot(0.05, 0.45) > shot(0.05, 0) * 1.4, `${shot(0.05, 0.45)} against ${shot(0.05, 0)}`)
})
test('sliding stops at the ends, and carries a ball that is at your feet', () => {
  const y = lineUp(4)[3].y, m = alone({ y: y + FOOT + BALL + 0.001 })
  run(m, 0.3); run(m, 0.25, () => { m.hands[0].travel += 0.2 * STEP })
  assert.ok(m.table.ball.x > 0.025, `carried to ${m.table.ball.x}`)
  const events = run(m, 1, () => { m.hands[0].travel += 2 * STEP })
  for (const r of m.table.rods) assert.ok(Math.abs(r.x) <= r.most)
  assert.ok(events.some(e => e.type === 'stop'))
})
test('easy mode moves and kicks every rod on your side at once, and none of theirs', () => {
  const m = alone({}, { together: true }); run(m, 0.2, i => { m.hands[0].travel += 0.4 * STEP; if (i === 5) m.hands[0].kicks++ })
  for (const r of m.table.rods) assert.equal(r.x > 0, r.side === 0)
  const back = alone({}, { together: true }); let swung = 0; run(back, 0.1, i => { if (!i) back.hands[0].backs++; swung = Math.min(swung, ...back.table.rods.map(r => r.f)) }); assert.ok(swung < -0.04)
})
test('a ball that nobody can reach, or that nobody lets go of, gets the table thumped', () => {
  const m = alone({ x: 0.1, y: (lineUp(2)[0].y + lineUp(2)[1].y) / 2 }, { sticks: 2 })
  const { y } = m.table.ball
  assert.ok(run(m, 2).some(e => e.type === 'thump')); assert.ok(Math.abs(m.table.ball.y - y) > 0.1)
  const held = alone({ y: lineUp(4)[3].y + 0.05 }); assert.ok(!run(held, HELD - 0.5).some(e => e.type === 'thump')); assert.ok(run(held, 1).some(e => e.type === 'thump'))
})
test('whoever let it in gets the ball, and putting it in your own goal is noticed', () => {
  const m = alone({ y: 0.8, vy: 2 }), events = run(m, 3)
  assert.deepEqual(events.filter(e => e.type === 'goal').map(e => e.by), [0]); assert.equal(events.find(e => e.type === 'serve').to, 1); assert.deepEqual(m.score, [1, 0])
  const own = alone({}); own.touch(0, { x: 0, y: 0, vx: 0, vy: 1 }, 1); own.goal(1); assert.equal(own.step().find(e => e.type === 'goal').own, true)
  const save = alone({}); save.touch(0, { x: 0, y: 0, vx: 0, vy: -1 }, 0); save.goal(1); assert.equal(save.step().find(e => e.type === 'goal').own, false, 'a save that didn’t work isn’t an own goal')
})
