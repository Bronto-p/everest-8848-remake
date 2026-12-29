import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Rooms, type Peer } from '../server/rooms.ts'
import { rest } from '../shared/trek.ts'
import { GRACE_MS, type ServerMessage, type Snapshot } from '../shared/wire.ts'

class Agent implements Peer {
  last!: ServerMessage
  ticket!: Extract<ServerMessage, { type: 'welcome' }>
  state!: Snapshot
  closed = false
  close() { this.closed = true }
  send(message: ServerMessage) {
    this.last = structuredClone(message)
    if (message.type === 'welcome') this.ticket = message
    if (message.type === 'state') this.state = this.last as Snapshot
  }
}
const host = { type: 'host', route: 'north', mission: 'climb' } as const

test('a stale socket cannot disconnect its replacement, and expired tickets release slots', () => {
  const r = new Rooms(1)
  const [a, b, c, d, e] = Array.from({ length: 5 }, () => new Agent())
  r.command(a, host, 0)
  const { code, secret } = a.ticket
  const join = { type: 'join', code } as const
  for (const p of [b, c, d, e]) r.command(p, join, 0)
  assert.deepEqual(e.last, { type: 'error', error: 'busy' })
  r.command(e, { type: 'resume', code, secret }, 100)
  assert.ok(a.closed)
  r.disconnect(a, 110)
  assert.equal(e.state.members.length, 4)
  assert.equal(e.ticket.id, a.ticket.id)
  r.disconnect(e, 120)
  r.command(a, { type: 'resume', code, secret: e.ticket.secret }, GRACE_MS + 120)
  assert.deepEqual(a.last, { type: 'error', error: 'cannot_resume' })
  r.advance(GRACE_MS + 121, 0.05, true)
  assert.equal(b.state.members.length, 3)
  assert.equal(b.state.leader, b.ticket.id)
  r.command(a, join, GRACE_MS + 122)
  assert.equal(a.state.members.at(-1)?.slot, 0)
  assert.notEqual(a.ticket.id, e.ticket.id)
  r.advance(601000, 0.05, true)
  assert.equal(r.size, 0)
  assert.deepEqual(b.last, { type: 'left' })
})

test('two members recover data, return separately and receive one final result', () => {
  const r = new Rooms()
  const peers = [new Agent(), new Agent()]
  for (const p of peers) r.command(p, { ...host, type: 'match', mission: 'recovery' }, 0)
  for (let tick = 1; tick < 1200 && peers[0].state.phase === 'running'; tick++) {
    const now = tick * 50
    peers.forEach((p, index) => {
      const body = p.state.members[index].body
      if (body.outcome !== 'active') return
      if (!body.caches && body.s >= 70) r.command(p, { type: 'action', action: 'sample' }, now)
      if (body.caches && !body.returning && body.heldUntil <= body.time) r.command(p, { type: 'action', action: 'turn' }, now)
      if (tick % 3 === 0) r.command(p, {
        type: 'input', seq: tick, controls: { ...rest(), forward: body.returning ? -1 : 1, fast: index === 0 },
      }, now)
    })
    r.advance(now, 0.05, tick % 2 === 0)
  }
  assert.equal(peers[0].state.phase, 'done')
  assert.deepEqual(peers[0].state, peers[1].state)
  const [a, b] = peers[0].state.members
  assert.equal(a.body.outcome, 'safe')
  assert.equal(b.body.outcome, 'safe')
  assert.ok(a.body.time < b.body.time)
  r.advance(200_000, 0.05, true)
  assert.equal(r.size, 0)
})

test('a reconnecting solo player finds the next matching party even if the new ticket is lost', () => {
  const r = new Rooms()
  const [a, b, lost, recovered, replay] = Array.from({ length: 5 }, () => new Agent())
  const queue = { ...host, type: 'match' } as const
  r.command(a, queue, 0)
  r.disconnect(a, 100)
  r.command(b, queue, 200)
  assert.equal(r.size, 2)
  const resume = { type: 'resume', code: a.ticket.code, secret: a.ticket.secret } as const
  r.command(lost, resume, 300)
  assert.equal(r.size, 1)
  assert.equal(lost.state.phase, 'running')
  assert.equal(lost.state.code, b.ticket.code)
  r.disconnect(lost, 310)
  r.command(recovered, resume, 700)
  assert.equal(recovered.ticket.id, a.ticket.id)
  assert.equal(recovered.state.members[1].id, a.ticket.id)
  assert.equal(recovered.state.members[1].slot, 1)
  assert.deepEqual(recovered.state, b.state)
  r.command(recovered, { type: 'confirm' }, 710)
  r.command(replay, resume, 800)
  assert.deepEqual(replay.last, { type: 'error', error: 'cannot_resume' })
  assert.equal(recovered.closed, false)
})

for (const leave of [true, false]) {
  test('finished recovery stays in the result after ' + (leave ? 'leaving' : 'resume timeout'), () => {
    const r = new Rooms(5, 500)
    const a = new Agent(), b = new Agent()
    for (const p of [a, b]) r.command(p, { ...host, type: 'match', mission: 'recovery' }, 0)
    for (let i = 1; i <= 500; i++) {
      const now = i * 50
      const me = a.state.members[0].body
      if (me.outcome === 'safe') break
      if (!me.caches && me.s >= 70) r.command(a, { type: 'action', action: 'sample' }, now)
      if (me.caches && !me.returning && me.heldUntil <= me.time) r.command(a, { type: 'action', action: 'turn' }, now)
      r.command(a, { type: 'input', seq: i, controls: { ...rest(), fast: true, forward: me.returning ? -1 : 1 } }, now)
      r.advance(now, 0.05, true)
    }
    assert.equal(a.state.members[0].body.outcome, 'safe')
    const { code, secret } = a.ticket
    r.disconnect(a, 25000, leave)
    for (let i = 1; i <= 2305; i++) r.advance(25000 + i * 50, 0.05, false)
    assert.equal(b.state.phase, 'done')
    assert.deepEqual(b.state.members.map(m => m.body.outcome), ['safe', 'failed'])
    r.command(a, { type: 'resume', code, secret }, 141000)
    assert.deepEqual(a.last, { type: 'error', error: 'cannot_resume' })
    r.disconnect(b, 141100, true)
    assert.equal(r.size, 0)
  })
}

test('four players on a rope maintain separate lanes across both bridges, without a progress advantage',()=>{
  const service=new Rooms(), group=[new Agent(),new Agent(),new Agent(),new Agent()]
  service.command(group[0],host,0)
  for(const other of group.slice(1))service.command(other,{type:'join',code:group[0].ticket.code},0)
  service.command(group[0],{type:'start'},1)
  assert.equal(group[3].state.course.twoBridges,true)
  for(let tick=1;tick<=2140;tick++){
    if(tick%4===0)for(const peer of group)service.command(peer,{type:'input',seq:tick,controls:{...rest(),forward:1,fast:true,rope:true}},tick*50)
    service.advance(tick*50,.05,tick%8===0)
    if(tick%8!==0)continue
    const people=group[0].state.members
    assert.equal(people.length,4)
    assert.equal(new Set(people.map(m=>m.body.s)).size,1)
    const x=people.map(m=>m.body.x).sort((a,b)=>a-b)
    for(let i=1;i<4;i++)assert.ok(x[i]-x[i-1]>.85)
    if(tick>50)assert.ok(x[0]>=-1.78 && x[3]<=1.78)
  }
})

test('a four-person group pushed to the same edge cannot collapse into one body',()=>{
  const service=new Rooms(), group=[new Agent(),new Agent(),new Agent(),new Agent()]
  service.command(group[0],host,0)
  for(const other of group.slice(1))service.command(other,{type:'join',code:group[0].ticket.code},0)
  service.command(group[0],{type:'start'},1)
  for(let tick=1;tick<120;tick++) {
    if(tick%4===0)for(const peer of group)service.command(peer,{type:'input',seq:tick,controls:{...rest(),side:1}},tick*50)
    service.advance(tick*50,.05,tick===119)
  }
  const positions=group[0].state.members.map(m=>m.body.x).sort((a,b)=>a-b)
  assert.ok(positions.at(-1)!<=6)
  for(let i=1;i<4;i++)assert.ok(positions[i]-positions[i-1]>.85)
})
