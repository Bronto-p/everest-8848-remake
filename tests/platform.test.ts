import assert from 'node:assert/strict'
import { test } from 'node:test'
import { newClimber, rest, step } from '../shared/trek.ts'
import { beijingDay, Journal, verifyBatch } from '../src/host/journal.ts'
import type { Checkpoint } from '../src/host/journal.ts'
import { applyInsets, ContainerBridge, deadline, HostError, Leaderboards, watchToy } from '../src/host/toy.ts'
import type { Board, Container, Toy } from '../src/host/toy.ts'

function disk() {
  const map = new Map<string, string>()
  return { map, getItem: (key: string) => map.get(key) ?? null, setItem: (k: string, v: string) => { map.set(k, v) } }
}
function memoryCloud() {
  const remote: Record<string, string> = {}
  const sdk: Toy = {
    getCloudStorage: async keys => Object.fromEntries(keys.filter(k => Object.hasOwn(remote, k)).map(k => [k, remote[k]])),
    setCloudStorage: async values => { verifyBatch(values); Object.assign(remote, values) },
  }
  return { remote, sdk }
}
function save(seed = 20261230): Checkpoint {
  const course = { seed, route: 'north', mission: 'climb' } as const
  const body = newClimber(course)
  for (let i = 0; i < 4353; i++) step(course, body, { ...rest(), forward: 1, rope: true }, 0.05)
  return { course, body, color: 3, difficulty: 'standard', date: '2026-12-30' }
}

test('Toy KV byte limits and reserved names are checked before calling the SDK', () => {
  const text = '雪'.repeat(340) + '🏔'
  assert.equal(Buffer.byteLength(text), 1024)
  verifyBatch({ ['k'.repeat(128)]: text })
  assert.throws(() => verifyBatch({ row: text + '!' }), HostError)
  assert.throws(() => verifyBatch({ ['k'.repeat(129)]: 'a' }), HostError)
  for (const key of ['__secret', '用户', '', 'score.a']) assert.throws(() => verifyBatch({ [key]: 'a' }), HostError)
  assert.throws(() => verifyBatch(Object.fromEntries(Array.from({ length: 129 }, (_, i) => ['a' + i, 'v']))), HostError)
})

test('checkpoints, best runs and awards survive offline, merge, reload and cleared-slot sync', async () => {
  const { sdk, remote } = memoryCloud()
  const local = disk(), a = new Journal(local), b = new Journal(disk())
  const run = save()
  a.checkpoint('auto', run)
  a.record({ board: 1, score: 1200, seconds: 30, top: 8848.86, date: '' })
  a.unlock(1)
  run.body.s = 0
  assert.ok(a.load('auto')!.body.s > 870)
  assert.equal(await a.sync(), 'local')
  const reload = new Journal(local)
  reload.connect(sdk)
  assert.equal(await reload.sync(), 'synced')
  assert.ok(Buffer.byteLength(remote.ridge1_auto) <= 1024)
  b.connect(sdk)
  b.unlock(3)
  b.record({ board: 1, score: 1100, seconds: 60, top: 8848.86, date: '' })
  assert.equal(await b.sync(), 'synced')
  assert.equal(b.best(1)?.score, 1200)
  assert.equal(b.medals, 10)
  assert.deepEqual(b.load('auto'), reload.load('auto'))
  b.checkpoint('auto', null)
  await b.sync()
  await reload.sync()
  assert.equal(reload.load('auto'), null)
  assert.equal(reload.medals, 10)
})

test('concurrent saves coalesce and a late cloud response cannot roll back the player', async () => {
  const { remote, sdk } = memoryCloud()
  const j = new Journal(disk())
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  let writes = 0
  j.connect({ ...sdk, setCloudStorage: async values => { writes++; await gate; Object.assign(remote, values) } })
  j.checkpoint('auto', save(1))
  const first = j.sync()
  assert.equal(first, j.sync())
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(writes, 1)
  j.checkpoint('auto', save(2))
  release()
  assert.equal(await first, 'synced')
  assert.equal(writes, 2)
  assert.equal(JSON.parse(remote.ridge1_auto).data.course.seed, 2)
  assert.equal(j.load('auto')?.course.seed, 2)
})

test('malformed or unsupported cloud saves cannot replace local play, rate limits back off', async () => {
  const { sdk, remote } = memoryCloud()
  const j = new Journal({ getItem: () => '{', setItem: () => { throw Error('full') } })
  j.connect(sdk)
  j.checkpoint('two', save())
  assert.equal(j.persistent, false)
  assert.ok(j.load('two'))
  remote.ridge1_two = '{"t":12,"v":9}'
  assert.equal(await j.sync(), 'invalid')
  assert.equal(remote.ridge1_two, '{"t":12,"v":9}')
  let calls = 0
  j.connect({ ...sdk, getCloudStorage: async () => { calls++; throw { code: 307044 } } })
  assert.equal(await j.sync(), 'limited')
  assert.equal(await j.sync(), 'limited')
  assert.equal(calls, 1)
  const bad = save()
  bad.body.s = -8
  assert.throws(() => j.checkpoint('two', bad), HostError)
  assert.ok(j.load('two')!.body.s > 870)
  assert.equal(beijingDay(Date.parse('2026-12-29T15:59:59Z')), '2026-12-29')
  assert.equal(beijingDay(Date.parse('2026-12-29T16:00:00Z')), '2026-12-30')
})

const portrait: Container = { orientation: 'portrait', immersive: false, viewport: { width: 390, height: 844 },
  safeArea: { top: 49, left: 0, right: 0, bottom: 30 } }
const landscape: Container = { ...portrait, orientation: 'landscape', immersive: true, viewport: { width: 844, height: 390 } }

test('asynchronous SDK discovery and reattachment register each instance once', () => {
  const target = Object.assign(new EventTarget(), { toy: undefined as Toy | undefined })
  const script = new EventTarget()
  Object.assign(globalThis, { window: target, document: { querySelector: () => script } })
  try {
    let count = 0
    const off = watchToy(() => { count++ })
    target.toy = {}
    script.dispatchEvent(new Event('load'))
    target.dispatchEvent(new Event('focus'))
    assert.equal(count, 1)
    target.toy = {}
    target.dispatchEvent(new Event('pageshow'))
    assert.equal(count, 2)
    off()
    target.toy = {}
    target.dispatchEvent(new Event('focus'))
    assert.equal(count, 2)
  } finally {
    Reflect.deleteProperty(globalThis, 'document')
    Reflect.deleteProperty(globalThis, 'window')
  }
})

test('container mode needs an actual state event, late initial reads never overwrite rotation', async () => {
  let update!: (s: Container) => void
  let unsubscribe = 0, calls = 0
  const api: Toy = {
    onContainerChange: cb => { update = cb; return () => { unsubscribe++ } },
    getContainerState: async () => { update(landscape); return portrait },
    setContainerMode: async () => { calls++ },
  }
  const style: Record<string, string> = {}
  const target = { style: { setProperty: (k: string, v: string) => { style[k] = v } }, dataset: {} }
  const host = new ContainerBridge(api, s => applyInsets(s, target as unknown as HTMLElement))
  await host.init(() => {})
  assert.equal(style['--host-width'], '844px')
  assert.equal(style['--safe-top'], '49px')
  assert.equal(await host.request({ immersive: false }, 20), false)
  const next = host.request({ immersive: false, orientation: 'portrait' })
  await new Promise(resolve => setImmediate(resolve))
  update(portrait)
  assert.equal(await next, true)
  assert.equal(calls, 2)
  host.dispose()
  assert.equal(unsubscribe, 1)
  update(landscape)
  assert.equal(style['--host-width'], '390px')
  const web = new ContainerBridge({ ...api, isSupport: async () => false }, () => assert.fail())
  await web.init(() => {})
  await assert.rejects(web.request({ immersive: true }), /unsupported/)
  await assert.rejects(deadline(() => new Promise(() => {}), 10), /timeout/)
})

test('leaderboard reads are cached by board and period, including legitimate zero and negative scores', async () => {
  let reads = 0, submissions = 0
  const ranks = new Leaderboards({
    submitScore: async r => { submissions++; return { score: r.score } },
    getRankList: async r => {
      reads++
      return [{ rank: 1, score: -17, nickname: '山友', scoreNote: r.period }]
    },
    getMyRank: async () => ({ ranked: true, score: 0, rank: 3 }),
  })
  assert.equal((await ranks.list(1, 'day'))[0].score, -17)
  await ranks.list(1, 'day')
  assert.equal(reads, 1)
  await ranks.list(1, 'all')
  assert.equal(reads, 2)
  assert.deepEqual(await ranks.mine(1, 'week'), { rank: 3, score: 0 })
  assert.equal(await ranks.submit(5, -16777216, '🏔'.repeat(200)), -16777216)
  for (const board of [0, 6]) await assert.rejects(ranks.list(board as Board, 'all'), /invalid/)
  for (const value of [16777216, -16777217, NaN, 1.2]) await assert.rejects(ranks.submit(1, value, ''), /invalid/)
  await assert.rejects(ranks.submit(2, 0, '🏔'.repeat(201)), /invalid/)
  assert.equal(submissions, 1)
  await assert.rejects(new Leaderboards().list(1, 'day'), /offline/)
})

test('a shared browser never merges two signed-in accounts or fills an unrelated empty account', async () => {
  const sameDisk = disk()
  const a = memoryCloud(), b = memoryCloud(), empty = memoryCloud()
  const initialB = new Journal(disk())
  initialB.connect(b.sdk)
  initialB.checkpoint('one', save(22))
  initialB.unlock(3)
  await initialB.sync()
  const bBefore = { ...b.remote }
  const playerA = new Journal(sameDisk)
  playerA.connect(a.sdk)
  playerA.checkpoint('one', save(11))
  playerA.unlock(2)
  await playerA.sync()
  assert.notEqual(a.remote.ridge1_owner, b.remote.ridge1_owner)
  const nextLogin = new Journal(sameDisk)
  assert.equal(nextLogin.load('one'), null)
  nextLogin.connect(b.sdk)
  await nextLogin.sync()
  assert.equal(nextLogin.load('one')?.course.seed, 22)
  assert.equal(nextLogin.medals, 8)
  assert.deepEqual(b.remote, bBefore)
  nextLogin.connect(empty.sdk)
  await nextLogin.sync()
  assert.equal(nextLogin.load('one'), null)
  assert.equal(nextLogin.medals, 0)
  assert.deepEqual(Object.keys(empty.remote), ['ridge1_owner'])
  nextLogin.connect(a.sdk)
  await nextLogin.sync()
  assert.equal(nextLogin.load('one')?.course.seed, 11)
  assert.equal(nextLogin.medals, 4)
})

test('one damaged save leaves the rest of cloud synchronization usable', async () => {
  const { sdk, remote } = memoryCloud()
  remote.ridge1_one = 'old save format'
  const j = new Journal(disk())
  j.connect(sdk)
  j.checkpoint('two', save(9))
  j.unlock(1)
  assert.equal(await j.sync(), 'invalid')
  assert.equal(remote.ridge1_one, 'old save format')
  assert.equal(JSON.parse(remote.ridge1_two).data.course.seed, 9)
  assert.equal(JSON.parse(remote.ridge1_medals).data, 2)
})

test('a long consent pause and a slow SDK connection do not time out successful progress', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { sdk, remote } = memoryCloud()
  const backup = new Journal(disk())
  backup.connect(sdk)
  backup.checkpoint('auto', save(48))
  await backup.sync()
  const read = new Journal(disk())
  read.connect({ ...sdk, getCloudStorage: async () => {
    await new Promise(resolve => setTimeout(resolve, 8000))
    return remote
  } })
  const leaderboard = new Leaderboards({ submitScore: async r => {
    await new Promise(resolve => setTimeout(resolve, 14_000))
    return { score: r.score }
  } })
  const submit = leaderboard.submit(1, 8120, '北坡')
  const restore = read.sync()
  await new Promise(resolve => setImmediate(resolve))
  t.mock.timers.tick(8100)
  assert.equal(await restore, 'synced')
  assert.equal(read.load('auto')?.course.seed, 48)
  t.mock.timers.tick(6100)
  assert.equal(await submit, 8120)
})

test('orientation lock requests always reach the SDK, including auto and the current direction', async () => {
  const calls: string[] = []
  const host = new ContainerBridge({
    onContainerChange: cb => { cb(landscape); return () => {} },
    setContainerMode: async mode => { calls.push(mode.orientation!) },
  }, () => {})
  await host.init(() => {})
  assert.equal(await host.request({ orientation: 'landscape' }), true)
  assert.equal(await host.request({ orientation: 'auto' }), true)
  assert.deepEqual(calls, ['landscape', 'auto'])
  host.dispose()
})

test('a save made during initial owner lookup preserves the displaced run as a backup', async () => {
  const { sdk, remote } = memoryCloud()
  const shared = disk()
  const a = new Journal(shared)
  a.connect(sdk)
  a.checkpoint('auto', save(11))
  await a.sync()
  const reloaded = new Journal(shared)
  assert.ok(reloaded.awaitingIdentity)
  reloaded.connect(sdk)
  const loading = reloaded.sync()
  reloaded.checkpoint('auto', save(99))
  assert.equal(await loading, 'synced')
  assert.equal(reloaded.awaitingIdentity, false)
  assert.deepEqual([reloaded.load('auto')?.course.seed, reloaded.load('previous')?.course.seed].sort(), [11, 99])
  assert.ok(remote.ridge1_previous)
  const anotherDevice = new Journal(disk())
  anotherDevice.connect(sdk)
  await anotherDevice.sync()
  assert.deepEqual(anotherDevice.load('previous'), reloaded.load('previous'))
})

test('a failed login keeps offline progress with the prior owner when another user signs in first', async () => {
  const shared = disk(), a = memoryCloud(), b = memoryCloud()
  const first = new Journal(shared)
  first.connect(a.sdk)
  first.checkpoint('auto', save(11))
  await first.sync()
  const second = new Journal(disk())
  second.connect(b.sdk)
  second.checkpoint('auto', save(22))
  await second.sync()
  const offline = new Journal(shared)
  offline.connect({ ...a.sdk, getCloudStorage: async () => { throw { type: 'not_logged_in' } } })
  assert.equal(await offline.sync(), 'login')
  offline.checkpoint('auto', save(77))
  offline.unlock(5)
  const bBefore = { ...b.remote }
  const after = new Journal(shared)
  after.connect(b.sdk)
  await after.sync()
  assert.deepEqual(b.remote, bBefore)
  assert.equal(after.load('auto')?.course.seed, 22)
  assert.equal(after.medals, 0)
  const back = new Journal(shared)
  back.connect(a.sdk)
  await back.sync()
  assert.deepEqual([back.load('auto')?.course.seed, back.load('previous')?.course.seed].sort(), [11, 77])
  assert.equal(back.medals, 32)
})

test('a full set of checkpoints retains an offline conflict until there is a vacant slot', async () => {
  const shared = disk(), a = memoryCloud()
  const first = new Journal(shared)
  first.connect(a.sdk)
  const slots = ['auto', 'one', 'two', 'three', 'previous'] as const
  slots.forEach((slot, i) => first.checkpoint(slot, save(i + 1)))
  await first.sync()
  const before = { ...a.remote }
  const loaded = new Journal(shared)
  loaded.checkpoint('auto', save(88))
  loaded.connect(a.sdk)
  assert.equal(await loaded.sync(), 'conflict')
  loaded.checkpoint('auto', save(89))
  assert.equal(await loaded.sync(), 'conflict')
  assert.deepEqual(a.remote, before)
  const again = new Journal(shared)
  again.connect(a.sdk)
  assert.equal(await again.sync(), 'conflict')
  again.checkpoint('two', null)
  assert.equal(await again.sync(), 'synced')
  assert.deepEqual([again.load('auto')?.course.seed, again.load('two')?.course.seed].sort(), [1, 89])
})

test('an autosave inside the retry pass cannot overwrite a full journal', async () => {
  const shared = disk(), a = memoryCloud()
  const initial = new Journal(shared)
  initial.connect(a.sdk)
  const slots = ['auto', 'one', 'two', 'three', 'previous'] as const
  slots.forEach((slot, i) => initial.checkpoint(slot, save(i + 1)))
  await initial.sync()
  const before = { ...a.remote }
  const next = new Journal(shared)
  let reads = 0
  next.connect({
    ...a.sdk,
    getCloudStorage: async keys => {
      reads++
      if (reads <= 2) next.checkpoint('auto', save(87 + reads))
      return a.sdk.getCloudStorage!(keys)
    },
  })
  assert.equal(await next.sync(), 'conflict')
  assert.equal(reads, 3)
  assert.deepEqual(a.remote, before)
  next.checkpoint('three', null)
  assert.equal(await next.sync(), 'synced')
  assert.equal(next.load('auto')?.course.seed, 89)
  assert.equal(next.load('three')?.course.seed, 1)
})

test('standalone adopts unlinked legacy records only when the destination has never been written',()=>{
  const d=disk()
  const guest=new Journal(d)
  guest.checkpoint('auto',save(88))
  guest.checkpoint('two',save(15))
  guest.record({board:1,score:5678,seconds:225,top:8848.86,date:''})
  guest.unlock(2)
  const offline=new Journal(d,true)
  assert.equal(offline.load('auto')?.course.seed,88)
  assert.equal(offline.best(1)?.score,5678)
  assert.equal(offline.medals,4)
  offline.checkpoint('two',null)
  assert.equal(new Journal(d,true).load('two'),null)
  d.setItem('ridge1_owner','a'.repeat(32))
  const separated=new Journal(d,true)
  assert.equal(separated.load('auto'),null)
  assert.equal(separated.best(1),undefined)
  assert.equal(separated.medals,0)
  assert.equal(d.getItem('ridge1_guest_auto')!==null,true)
})
