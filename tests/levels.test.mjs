import assert from 'node:assert/strict'
import { test } from 'node:test'
import { TO_WIN } from '../src/sim/Match.ts'
import { match, together } from './bots.mjs'

const jobs = [['casual', 'easy', 60, {}], ['casual', 'medium', 60, {}], ['casual', 'hard', 60, {}], ['medium', 'medium', 90, {}], ['casual', 'easy', 30, { sticks: 2 }], ['casual', 'hard', 30, { sticks: 2 }], ['casual', 'easy', 30, { sticks: 3 }], ['casual', 'hard', 30, { sticks: 3 }], ['casual', 'easy', 30, { together: true }], ['casual', 'hard', 40, { together: true }]]
const rows = await together(jobs)
test('every match ends, after about as long as it should', () => { for (const r of rows) { assert.equal(r.unfinished, 0, JSON.stringify(r)); assert.ok(r.minutes > 0.7 && r.minutes < 4.5, JSON.stringify(r)); assert.ok(r.thumps < 2, JSON.stringify(r)); assert.ok(r.changes < 2, 'the rod in your hands doesn’t flicker') } })
test('an ordinary player nearly always beats Easy, and seldom beats Hard', () => {
  const [easy, medium, hard] = rows.map(r => r.win)
  assert.ok(easy > 72, `easy ${easy}`); assert.ok(medium > 42 && medium < 80, `medium ${medium}`); assert.ok(hard > 6 && hard < 36, `hard ${hard}`); assert.ok(easy > medium && medium > hard)
  for (const i of [4, 6, 8]) assert.ok(rows[i].win > rows[i + 1].win + 25, JSON.stringify(rows[i]))
})
test('neither end is better', () => { assert.ok(rows[3].win > 35 && rows[3].win < 65, `${rows[3].win}`) })
test('the score only ever goes up, and stops at five', () => { let was = 0; const r = match('hard', 'casual', 3, {}, m => { const t = m.score[0] + m.score[1]; assert.ok(t === was || t === was + 1); was = t; assert.ok(Math.max(...m.score) <= TO_WIN) }); assert.ok(r.finished) })
