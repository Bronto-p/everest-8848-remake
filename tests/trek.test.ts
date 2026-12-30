import assert from 'node:assert/strict'
import { test } from 'node:test'
import { homeOf, inCrossing, routes, SUMMIT, type Course } from '../shared/route.ts'
import { act, newClimber, rest, score, step } from '../shared/trek.ts'
import { decode } from '../shared/wire.ts'

for (const route of routes) {
  test(route + ': reach the summit, manage oxygen and supplies, and return before scoring', () => {
    const c: Course = { route, mission: 'climb', seed: 54328 }
    const p = newClimber(c)
    let turned = false, thawed = false
    for (let i = 0; i < 24000 && p.outcome === 'active'; i++) {
      if (p.s > 800 && p.flow < 2 && p.oxygen > 0 && !p.frozen) act(c, p, 'oxygen+')
      if (p.frozen) { act(c, p, 'thaw'); thawed = true }
      if (p.oxygen <= 0) act(c, p, 'swap')
      if (p.energy < 40) act(c, p, 'eat')
      if (p.hydration < 40) act(c, p, 'drink')
      if (p.temperature < 35.6) act(c, p, 'warm')
      const forward = p.returning ? -1 : 1
      const rope = inCrossing(c, p.s) || inCrossing(c, p.s + forward) || p.nextIce - p.time < 2
      step(c, p, { ...rest(), forward, rope }, 0.05)
      if (p.summit && !turned) {
        assert.equal(score(c, p), 0)
        assert.equal(p.returning, true)
        turned = true
      }
    }
    assert.ok(turned && thawed)
    assert.equal(p.outcome, 'safe')
    assert.equal(p.top, SUMMIT)
    assert.ok(score(c, p) > 0)
    assert.equal(p.archives, 0)
    assert.ok(p.s <= homeOf(c) && p.s > homeOf(c) - 1)
    const final = structuredClone(p)
    step(c, p, { ...rest(), forward: 1 }, 0.1)
    act(c, p, 'drink')
    assert.deepEqual(p, final)
  })
}

test('sampling is local, idempotent and timed, the return must finish before the storm', () => {
  const c: Course = { mission: 'recovery', route: 'north', seed: 17 }
  const p = newClimber(c)
  act(c, p, 'sample')
  assert.equal(p.caches, 0)
  for (let i = 0; i < 250; i++) step(c, p, { ...rest(), forward: 1 }, 0.05)
  act(c, p, 'sample')
  assert.equal(p.caches, 1)
  act(c, p, 'turn')
  assert.equal(p.returning, false)
  for (let i = 0; i < 20; i++) step(c, p, rest(), 0.05)
  act(c, p, 'sample')
  assert.equal(p.caches, 1)
  assert.equal(p.notice, 'already')
  for (let i = 0; i < 2400; i++) step(c, p, rest(), 0.05)
  assert.equal(p.outcome, 'failed')
  assert.equal(p.notice, 'timeout')
  assert.equal(score(c, p), 0)
})

test('a client cannot specify position, inventory, a result or arbitrary public text', () => {
  assert.equal(decode('{"type":"state","outcome":"safe"}'), null)
  assert.equal(decode('{"type":"signal","signal":"external link"}'), null)
  const cmd = { type: 'input', seq: 1, controls: rest() }
  const dirty = { ...cmd, s: 9999, controls: { ...rest(), stock: { air: 9000 } } }
  assert.deepEqual(decode(JSON.stringify(dirty)), cmd)
  for (const seq of [1.5, -1, 2 ** 54, null, '4']) assert.equal(decode(JSON.stringify({ ...cmd, seq })), null)
  for (const forward of [1.1, -1.1, NaN, Infinity, '1', true]) {
    assert.equal(decode(JSON.stringify({ ...cmd, controls: { ...rest(), forward } })), null)
  }
})
