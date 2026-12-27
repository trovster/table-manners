// Whole matches between any two players. `node tests/bots.mjs [matches]` prints how they play: use it after changing a number in src/sim.
import { execFile } from 'node:child_process'
import { availableParallelism } from 'node:os'
import { Match } from '../src/sim/Match.ts'
import { mulberry32 } from '../src/sim/Noise.ts'
import { RIVALS } from '../src/sim/Rival.ts'

export const PLAYERS = { ...RIVALS, /** Ordinary reactions, and an ordinary aim. */ casual: { late: 0.25, speed: 1.7, miss: 0.035, wind: 0.5, aims: 0.4 } }
export function match(you, them, seed, options = {}, each) {
  const m = new Match([PLAYERS[you], PLAYERS[them]], mulberry32(seed), options), count = { foot: 0, wall: 0, serve: 0, thump: 0, swing: 0, stop: 0, goal: 0, over: 0, own: 0, changes: 0 }
  let was = m.playing[0]
  while (m.phase !== 'over' && m.time < 1500) { const events = m.step(); for (const e of events) { count[e.type]++; if (e.own) count.own++ } if (m.playing[0] !== was) { was = m.playing[0]; count.changes++ } each?.(m, events) }
  return { won: m.score[0] > m.score[1], time: m.time, finished: m.phase === 'over', ...count }
}
export function matches(you, them, n, options = {}) {
  const t = { you, them, sticks: options.sticks ?? 4, together: !!options.together, win: 0, minutes: 0, own: 0, thumps: 0, kicks: 0, changes: 0, unfinished: 0 }
  let goals = 0
  for (let i = 0; i < n; i++) { const r = match(you, them, i * 7919 + 1, { ...options, first: i % 2 }); goals += r.goal; t.win += r.won / n * 100; t.minutes += r.time / 60 / n; t.own += r.own; t.thumps += r.thump / n; t.kicks += r.swing; t.changes += r.changes / r.time / n; t.unfinished += !r.finished }
  t.own /= goals; t.kicks /= goals
  return t
}
/** In its own process, so that they can all play at once, on all but two of the processors. */
export async function together(jobs) {
  const rows = [], queue = jobs.map((j, i) => [j, i])
  await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 2) }, async () => { for (let q; (q = queue.shift());) rows[q[1]] = JSON.parse(await new Promise((ok, no) => execFile(process.execPath, [import.meta.filename, JSON.stringify(q[0])], (e, out) => e ? no(e) : ok(out)))) }))
  return rows
}
if (process.argv[1]?.endsWith('bots.mjs')) {
  const arg = process.argv[2] ?? '60'
  if (arg.startsWith('[')) console.log(JSON.stringify(matches(...JSON.parse(arg))))
  else console.table((await together([2, 3, 4].flatMap(sticks => ['easy', 'medium', 'hard'].map(them => ['casual', them, +arg, { sticks }])).concat([['casual', 'casual', +arg, {}], ['medium', 'medium', +arg, {}], ['casual', 'easy', +arg, { together: true }], ['casual', 'hard', +arg, { together: true }]]))).map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(2) : v]))))
}
