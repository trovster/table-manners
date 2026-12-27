import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Guest, Host, tell } from '../src/sim/Duel.ts'
import { TO_WIN } from '../src/sim/Match.ts'
import { mulberry32 } from '../src/sim/Noise.ts'
import { Rival } from '../src/sim/Rival.ts'
import { PLAYERS } from './bots.mjs'

/** Somebody with their hands on the rods, seeing their own screen. */
function person(match, random) {
  const brain = new Rival(PLAYERS.casual, random)
  return () => { const { table: { rods, ball }, hands: [mine], playing } = match; brain.think(mine, rods, playing[0], 0, ball, match.together) }
}
/** Two devices, with a network between them that is late, uneven and loses things. Times are in steps. */
function duel({ seed = 1, sticks = 4, together = false, late = 3, uneven = 3, lost = 0.03, frames = [2, 2] }) {
  const random = mulberry32(seed), host = new Host(sticks, together, mulberry32(seed + 9), seed % 2), guest = new Guest(sticks, together), play = [person(host, mulberry32(seed + 1)), person(guest, mulberry32(seed + 2))]
  let post = [], sure = 0, now = 0
  const send = (act, safe) => {
    let at = now + late + random() * uneven
    if (safe) sure = at = Math.max(at, sure); else if (random() < lost) return
    post.push({ at, act })
  }
  const log = { hosts: [], guests: [], jumps: [], own: [], longest: 0 }
  for (; now < 120 * 900 && !log.guests.some(e => e.type === 'over'); now++) {
    const due = post.filter(p => p.at <= now).sort((a, b) => a.at - b.at); post = post.filter(p => p.at > now); for (const p of due) p.act()
    if (now % frames[0] === 0) {
      const news = []
      for (let i = 0; i < frames[0]; i++) { play[0](); const events = host.step(); news.push(...tell(events, host.table.rods.length)); log.hosts.push(...events) }
      const { latest } = host
      send(() => {
        const { ball, rods } = guest.table, me = rods[guest.playing[0]], was = { ...ball }, x = me.x, { phase } = guest
        if (guest.hear(latest) && phase === 'play' && guest.phase === 'play' && !news.some(e => e.type === 'serve')) { log.jumps.push(Math.hypot(ball.x - was.x, ball.y - was.y)); log.own.push(Math.abs(me.x - x)) }
        log.guests.push(...news)
      }, news.length)
    }
    if (now % frames[1] === 0) {
      for (let i = 0; i < frames[1]; i++) { play[1](); guest.step() }
      const { wishes } = guest; log.longest = Math.max(log.longest, wishes.length)
      send(() => host.hear(wishes))
    }
  }
  return { host, guest, ...log }
}
const half = () => 0.5
const average = a => a.reduce((x, y) => x + y, 0) / a.length, share = (a, over) => a.filter(v => v > over).length / a.length

test('both devices agree on every goal and on who won, from their own ends', () => {
  let wins = 0
  for (let seed = 1; seed <= 24; seed++) {
    const d = duel({ seed, sticks: 2 + seed % 3, together: seed % 4 === 0, frames: [[2, 2], [1, 2], [2, 4]][seed % 3] }), goals = whose => d[whose].filter(e => e.type === 'goal').map(e => e.by)
    assert.equal(d.host.phase, 'over', `seed ${seed}`); assert.equal(Math.max(...d.host.score), TO_WIN)
    assert.deepEqual([...d.guest.score].reverse(), d.host.score); assert.deepEqual(goals('guests').map(by => 1 - by), goals('hosts'))
    assert.equal(d.guest.phase, 'over'); if (d.host.score[0] === TO_WIN) wins++
  }
  assert.ok(wins > 3 && wins < 21, `neither end is much better: the host won ${wins} of 24`)
})
test('the guest’s rod never lags, and the ball is hardly ever put right', () => {
  const { jumps, own, longest } = duel({ seed: 5 })
  assert.ok(average(own) < 0.002, `rod: ${average(own)}`); assert.ok(average(jumps) < 0.01, `ball: ${average(jumps)}`); assert.ok(share(jumps, 0.1) < 0.02, `jumps: ${share(jumps, 0.1)}`)
  assert.ok(longest < 60, 'and only what the host might not have is sent again')
})
test('a bad connection is still a fair match', () => {
  const d = duel({ seed: 3, late: 12, uneven: 14, lost: 0.2 })
  assert.equal(d.host.phase, 'over'); assert.deepEqual([...d.guest.score].reverse(), d.host.score)
  assert.ok(average(d.own) < 0.01, `rod: ${average(d.own)}`)
})
test('a guest waits for a host that has gone quiet, and carries on when it is back', () => {
  const host = new Host(4, false, half), guest = new Guest(4, false)
  for (let i = 0; i < 1000; i++) guest.step()
  assert.ok(guest.time < 1); assert.equal(guest.wishes.length, 1 + 120 * 2)
  host.hear(guest.wishes); for (let i = 0; i < 140; i++) host.step()
  assert.ok(guest.hear(host.latest)); const t = guest.time; guest.step(); assert.ok(guest.time > t)
})
test('a kick is never lost, even when most of the messages are', () => {
  const host = new Host(4, false, half), guest = new Guest(4, false); let swings = 0
  for (let i = 0; i < 960; i++) { if (i % 120 === 0) guest.hands[0].kicks++; guest.step(); if (i % 7 === 0) host.hear(guest.wishes); swings += host.step().filter(e => e.type === 'swing' && e.side).length; if (i % 13 === 0) guest.hear(host.latest) }
  assert.equal(swings, 8)
})
test('messages that make no sense, or are old, change nothing', () => {
  const host = new Host(4, false, half), guest = new Guest(4, false), n = host.report.length
  host.step(); const old = host.latest; host.step(); assert.ok(guest.hear(host.latest))
  const before = JSON.stringify(guest.report)
  for (const bad of [[], [1], old, [9, 0, ...Array(n - 1).fill(0)], [9, 0, ...Array(n).fill(NaN)], [NaN, 0, ...Array(n).fill(0)], [9, 0.5, ...Array(n).fill(0)]]) assert.equal(guest.hear(bad), false)
  assert.equal(JSON.stringify(guest.report), before)
  for (const bad of [[], [1], [NaN, 0, 0], [1, NaN, 0], [1, 0], [1, 1e9, 1e30]]) host.hear(bad)
  for (let i = 0; i < 50; i++) host.step()
  assert.ok(host.report.every(Number.isFinite))
  // Numbers that are far too big can't break the score, or the rods.
  guest.hear([99, 0, ...Array(n).fill(1e9)]); assert.deepEqual(guest.score, [TO_WIN, TO_WIN]); for (const r of guest.table.rods) assert.ok(Math.abs(r.x) <= r.most)
})
test('the report is the same table, seen from the other end', () => {
  const host = new Host(4, false, mulberry32(3)), guest = new Guest(4, false)
  for (let i = 0; i < 300; i++) { host.hands[0].travel += 0.001; if (i === 100) host.hands[0].kicks++; host.step() }
  guest.hear(host.latest)
  assert.equal(guest.table.ball.x, -host.table.ball.x); const twice = guest.report; host.report.forEach((v, i) => { void v; assert.ok(Number.isFinite(twice[i])) })
  host.table.rods.forEach((r, i) => assert.ok(Math.abs(guest.table.rods[7 - i].x + r.x) < 1e-12)); assert.equal(guest.playing[1], 7 - host.playing[0])
})
