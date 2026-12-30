import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { WebSocket } from 'ws'
import { listen } from '../server/server.ts'
import { rest } from '../shared/trek.ts'
import type { Command, ServerMessage, Snapshot } from '../shared/wire.ts'

type Message<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>
async function lab(t: TestContext) {
  const server = await listen()
  t.after(() => server.stop())
  const origin = 'http://127.0.0.1:' + server.port
  const endpoint = 'ws://127.0.0.1:' + server.port + '/expedition'
  async function connect() {
    const socket = new WebSocket(endpoint, { origin })
    const inbox: ServerMessage[] = []
    let wake: (() => void) | undefined
    socket.on('message', raw => {
      inbox.push(JSON.parse(raw.toString()))
      wake?.()
    })
    await once(socket, 'open')
    function read<T extends ServerMessage['type']>(type: T, predicate: (m: Message<T>) => boolean = () => true) {
      return new Promise<Message<T>>((resolve, reject) => {
        const timer = setTimeout(() => {
          wake = undefined
          reject(Error('Timed out waiting for ' + type))
        }, 4000)
        wake = () => {
          const i = inbox.findIndex(m => m.type === type && predicate(m as Message<T>))
          if (i >= 0) {
            clearTimeout(timer)
            wake = undefined
            resolve(inbox.splice(0, i + 1).at(-1) as Message<T>)
          }
        }
        wake()
      })
    }
    const send = (cmd: Command) => socket.send(JSON.stringify(cmd))
    return { socket, read, send }
  }
  return { connect, endpoint, origin }
}

test('two actual sockets match, assist, move, lose contact, and rejoin with a fresh ticket', async t => {
  const { connect, origin } = await lab(t)
  const a = await connect(), b = await connect()
  const cmd = { type: 'match', route: 'south', mission: 'recovery' } as const
  a.send(cmd)
  const alice = await a.read('welcome')
  assert.equal((await a.read('state')).phase, 'forming')
  b.send(cmd)
  const bob = await b.read('welcome')
  const frame = await a.read('state', s => s.phase === 'running')
  assert.equal(alice.code, bob.code)
  assert.equal(frame.members.length, 2)
  assert.ok(!JSON.stringify(frame).includes(bob.secret))
  a.send({ type: 'assist', id: bob.id })
  const share = await b.read('state', s => s.members[1]?.body.stock.water === 5)
  assert.equal(share.members[0].body.stock.water, 3)
  b.send({ type: 'signal', signal: '等一下' })
  await a.read('state', s => s.members[1]?.message === '等一下')
  b.send({ type: 'input', seq: 5, controls: { ...rest(), forward: 1 } })
  b.send({ type: 'input', seq: 1, controls: { ...rest(), forward: -1 } })
  const moving = await a.read('state', s => s.members[1].body.s > 0.2)
  assert.equal(moving.members[1].ack, 5)
  const stopped = await a.read('state', s => s.members[1].body.time > 0.85)
  assert.ok(stopped.members[1].body.s < 3.6)
  assert.equal((await a.read('state')).members[1].body.s, stopped.members[1].body.s)
  b.socket.terminate()
  const lost = await a.read('state', s => !s.members[1].online)
  const fresh = await connect()
  fresh.send({ type: 'resume', code: alice.code, secret: bob.secret })
  const ticket = await fresh.read('welcome')
  assert.equal(ticket.id, bob.id)
  assert.notEqual(ticket.secret, bob.secret)
  fresh.send({ type: 'confirm' })
  const resumed = await a.read('state', s => s.members[1].online)
  assert.equal(resumed.members[1].body.s, lost.members[1].body.s)
  const stale = await connect()
  stale.send({ type: 'resume', code: bob.code, secret: bob.secret })
  assert.equal((await stale.read('error')).error, 'cannot_resume')
  fresh.send({ type: 'leave' })
  await fresh.read('left')
  a.send({ type: 'leave' })
  await a.read('left')
  assert.deepEqual(await (await fetch(origin + '/health')).json(), { ok: true, rooms: 0 })
})

test('match pools and private rooms are isolated, reject cross-room actions and stale joins', async t => {
  const { connect } = await lab(t)
  const [host, guest, remote, other] = await Promise.all([connect(), connect(), connect(), connect()])
  host.send({ type: 'host', route: 'north', mission: 'climb' })
  const { code } = await host.read('welcome')
  host.send({ type: 'start' })
  assert.equal((await host.read('error')).error, 'need_partner')
  remote.send({ type: 'match', route: 'north', mission: 'climb' })
  const third = await remote.read('welcome')
  other.send({ type: 'match', route: 'north', mission: 'recovery' })
  const fourth = await other.read('welcome')
  assert.equal(new Set([third.code, fourth.code, code]).size, 3)
  guest.send({ type: 'join', code: third.code })
  assert.equal((await guest.read('error')).error, 'unknown')
  guest.send({ type: 'join', code })
  await guest.read('welcome')
  guest.send({ type: 'start' })
  assert.equal((await guest.read('error')).error, 'leader_only')
  host.send({ type: 'start' })
  const started: Snapshot = await guest.read('state', s => s.phase === 'running')
  assert.equal(started.members.length, 2)
  host.send({ type: 'assist', id: third.id })
  assert.equal((await host.read('error')).error, 'unavailable')
  const late = await connect()
  late.send({ type: 'join', code })
  assert.equal((await late.read('error')).error, 'in_progress')
  for (const data of ['not a command', '{"type":"action","action":"impersonate"}',
    '{"type":"input","seq":4,"controls":{"forward":10}}', '{"type":"signal","signal":"custom name"}']) {
    guest.socket.send(data)
    assert.equal((await guest.read('error')).error, 'bad_request')
  }
  host.socket.terminate()
  const change = await guest.read('state', s => s.leader === s.members[1].id)
  assert.equal(change.members[0].online, false)
})

test('the handshake only accepts a configured web origin and the expedition path', async t => {
  const { origin, endpoint } = await lab(t)
  for (const [url, from] of [[endpoint, 'https://unlisted.invalid'], [endpoint + '/elsewhere', origin]]) {
    const ws = new WebSocket(url, { origin: from })
    const [error] = await once(ws, 'error')
    assert.match(error.message, /403/)
  }
})
