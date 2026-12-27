import assert from 'node:assert/strict'
import test from 'node:test'
import { LINES, aboutGoal, again, remark } from '../src/lines.ts'

test('it never makes the same remark twice running', () => { for (const when of Object.keys(LINES).filter(w => LINES[w].length > 1)) { let last; for (let i = 0; i < 200; i++) { const line = remark(when); assert.notEqual(line, last, when); last = line } } })
test('a goal gets the oddest remark that fits', () => {
  const goal = (by, score, more = {}) => aboutGoal({ by, own: false, from: 2, ...more }, score)
  assert.equal(goal(0, [1, 0]), 'score'); assert.equal(goal(1, [0, 1]), 'concede'); assert.equal(goal(0, [1, 0], { own: true }), 'theirOwn'); assert.equal(goal(1, [0, 1], { own: true }), 'own')
  assert.equal(goal(0, [1, 0], { from: 0 }), 'keeper'); assert.equal(goal(1, [3, 4]), 'theirPoint'); assert.equal(goal(0, [4, 4], { own: true }), 'fourAll'); assert.equal(goal(0, [3, 0]), 'ahead')
})
test('it has heard "one more game" before', () => { assert.equal(again(1), again(2)); assert.notEqual(again(2), again(3)) })
