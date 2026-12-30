import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CROSSINGS, homeOf, inCrossing, lean, LENGTH, routes, STEADY, SUMMIT, type Course } from '../shared/route.ts'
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

/** Walk one ladder with a given pair of hands; returns wounds, seconds taken and the widest lean. */
function crossLadder(seed: number, twoBridges: boolean, hands: (tilt: number) => { side?: number; rope?: boolean; fast?: boolean }) {
  const c: Course = { route: 'north', mission: 'climb', seed, twoBridges }, p = newClimber(c), at = CROSSINGS.north[0] * LENGTH.north
  p.s = at - 7.9; p.x = twoBridges ? -.5 : 0; p.time = 40 + seed; p.nextIce = 1e6
  const from = p.time
  let widest = 0
  while (p.s < at + 7.9 && p.time < from + 40) {
    const tilt = lean(c, p) ?? 0
    widest = Math.max(widest, Math.abs(tilt))
    step(c, p, { ...rest(), forward: 1, ...hands(tilt) }, 1 / 60)
  }
  return { hurt: 100 - p.health > 5, time: p.time - from, widest }
}
test('a ladder rocks: careless feet slip, steady hands or the rope cross unhurt', () => {
  for (const pair of [false, true]) {
    const runs = Array.from({ length: 40 }, (_, seed) => ({
      careless: crossLadder(seed, pair, () => ({})),
      // A person reacts late and in full key presses, not in perfect proportion.
      steady: crossLadder(seed, pair, t => ({ side: Math.abs(t) > .2 ? -Math.sign(t) : 0 })),
      roped: crossLadder(seed, pair, () => ({ rope: true })),
    }))
    const slips = runs.filter(r => r.careless.hurt).length
    assert.ok(slips >= 12, 'careless crossings should often slip: ' + slips)
    for (const { steady, roped } of runs) {
      assert.ok(!steady.hurt && steady.widest < STEADY)
      assert.ok(!roped.hurt)
      assert.ok(steady.time < roped.time)
    }
  }
})
test('standing still on a ladder is safe', () => {
  const c: Course = { route: 'north', mission: 'climb', seed: 3 }, p = newClimber(c)
  p.s = CROSSINGS.north[0] * LENGTH.north; p.nextIce = 1e6
  for (let i = 0; i < 300; i++) step(c, p, rest(), .05)
  assert.equal(p.x, 0)
})
