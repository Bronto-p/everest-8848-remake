import { randomBytes, randomInt } from 'node:crypto'
import { bridgeEdge, clamp, inCrossing, laneWidth, teamLane, type Course } from '../shared/route.ts'
import { act, assist, newClimber, rest, step } from '../shared/trek.ts'
import type { Controls } from '../shared/trek.ts'
import { GRACE_MS, PROTOCOL, ROOM_SIZE } from '../shared/wire.ts'
import type { Command, Failure, Join, Member, Phase, ServerMessage, Snapshot } from '../shared/wire.ts'

export interface Peer {
  send: (message: ServerMessage) => void
  close: () => void
}
interface Seat {
  data: Member
  peer: Peer | null
  secret: string
  previous?: { code: string; secret: string }
  controls: Controls
  inputUntil: number
  messageUntil: number
  resumeUntil: number
}
interface Room {
  code: string
  matched: boolean
  course: Course
  phase: Phase
  leader: string
  seats: Map<string, Seat>
  expires: number
  tick: number
}
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const newCode = () => Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')
const ticket = () => randomBytes(24).toString('base64url')
const reject = (peer: Peer, error: Failure) => peer.send({ type: 'error', error })
const formingTTL = 10 * 60_000
const finishedTTL = 2 * 60_000
const gameTTL = 45 * 60_000

/** The clock is monotonic milliseconds, supplied by the transport (or a test). */
export class Rooms {
  private rooms = new Map<string, Room>()
  private peers = new Map<Peer, { room: Room; seat: Seat }>()
  private capacity: number
  private grace: number

  constructor(capacity = 128, grace = GRACE_MS) {
    this.capacity = capacity
    this.grace = grace
  }

  get size() { return this.rooms.size }

  private send(room: Room) {
    const state: Snapshot = {
      type: 'state', code: room.code, course: room.course, tick: ++room.tick,
      phase: room.phase, leader: room.leader, match: room.matched,
      members: Array.from(room.seats.values(), s => s.data),
    }
    for (const s of room.seats.values()) s.peer?.send(state)
  }

  private bind(room: Room, seat: Seat, peer: Peer, previous?: Seat['previous']) {
    const old = seat.peer
    if (old) {
      this.peers.delete(old)
      old.close()
    }
    seat.peer = peer
    seat.previous = previous
    seat.secret = ticket()
    seat.data.online = true
    seat.data.ack = -1
    seat.controls = rest()
    seat.inputUntil = seat.resumeUntil = 0
    this.peers.set(peer, { room, seat })
    peer.send({ type: 'welcome', id: seat.data.id, code: room.code, secret: seat.secret, version: PROTOCOL, grace: this.grace })
  }

  private waiting(course: Pick<Course, 'route' | 'mission'>, now: number, skip?: Room) {
    return Array.from(this.rooms.values()).find(r => r !== skip && r.matched && r.phase === 'forming' &&
      r.course.route === course.route && r.course.mission === course.mission && r.expires > now &&
      r.seats.size === 1 && Array.from(r.seats.values()).some(s => s.peer))
  }

  private resume(peer: Peer, cmd: Extract<Join, { type: 'resume' }>, now: number) {
    for (let room of this.rooms.values()) {
      const seat = Array.from(room.seats.values()).find(s =>
        (room.code === cmd.code && s.secret === cmd.secret) ||
        (s.previous?.code === cmd.code && s.previous.secret === cmd.secret))
      if (!seat || room.expires <= now || (!seat.peer && seat.resumeUntil <= now)) continue
      // A compatible player might have queued while this seat was disconnected.
      if (room.matched && room.phase === 'forming' && room.seats.size === 1) {
        const match = this.waiting(room.course, now, room)
        if (match) {
          this.rooms.delete(room.code)
          room = match
          seat.data.slot = 1
          seat.data.body = newClimber(room.course)
          seat.data.body.x = 1.2
          room.seats.set(seat.data.id, seat)
          this.begin(room, now)
        }
      }
      // The previous ticket remains valid until the new socket confirms delivery.
      this.bind(room, seat, peer, { code: cmd.code, secret: cmd.secret })
      this.promote(room)
      return this.send(room)
    }
    reject(peer, 'cannot_resume')
  }

  private admit(peer: Peer, cmd: Join, now: number) {
    if (this.peers.has(peer)) return reject(peer, 'joined')
    let room: Room | undefined
    if (cmd.type === 'resume') return this.resume(peer, cmd, now)
    if (cmd.type === 'join') {
      room = this.rooms.get(cmd.code)
      if (!room || room.matched || room.expires <= now) return reject(peer, 'unknown')
      if (room.phase !== 'forming') return reject(peer, 'in_progress')
      if (room.seats.size >= ROOM_SIZE) return reject(peer, 'busy')
    } else {
      if (cmd.type === 'match') room = this.waiting(cmd, now)
      if (!room) {
        if (this.rooms.size >= this.capacity) return reject(peer, 'busy')
        let code = newCode()
        while (this.rooms.has(code)) code = newCode()
        room = { code, matched: cmd.type === 'match', phase: 'forming', leader: '', tick: 0,
          seats: new Map(), course: { route: cmd.route, mission: cmd.mission, seed: randomInt(1, 1_000_000) },
          expires: now + formingTTL }
        this.rooms.set(code, room)
      }
    }
    const slots = new Set(Array.from(room.seats.values(), s => s.data.slot))
    let slot = 0
    while (slots.has(slot)) slot++
    const id = randomBytes(8).toString('hex')
    const body = newClimber(room.course)
    body.x = [-1.2, 1.2, -2.4, 2.4][slot]
    const seat: Seat = { data: { id, slot, online: true, ack: -1, body, message: null },
      peer: null, secret: '', controls: rest(), inputUntil: 0, messageUntil: 0, resumeUntil: 0 }
    room.seats.set(id, seat)
    this.bind(room, seat, peer)
    this.promote(room)
    if (room.matched && room.seats.size >= 2) this.begin(room, now)
    this.send(room)
  }

  private promote(room: Room) {
    if (room.seats.get(room.leader)?.peer) return
    room.leader = Array.from(room.seats.values()).find(s => s.peer)?.data.id ?? ''
  }

  private begin(room: Room, now: number) {
    room.phase = 'running'
    room.course.twoBridges = Array.from(room.seats.values()).some(s=>s.data.slot>=2)
    room.expires = now + gameTTL
  }

  private finish(room: Room, now: number) {
    if (room.phase === 'running' && Array.from(room.seats.values()).every(s => s.data.body.outcome !== 'active')) {
      room.phase = 'done'
      room.expires = now + finishedTTL
    }
  }

  command(peer: Peer, cmd: Command, now: number) {
    if (cmd.type === 'join' || cmd.type === 'host' || cmd.type === 'match' || cmd.type === 'resume') {
      return this.admit(peer, cmd, now)
    }
    const entry = this.peers.get(peer)
    if (!entry) return reject(peer, 'not_joined')
    const { room, seat } = entry
    if (cmd.type === 'confirm') {
      seat.previous = undefined
      return
    }
    if (cmd.type === 'leave') {
      this.disconnect(peer, now, true)
      peer.send({ type: 'left' })
      return
    }
    if (cmd.type === 'start') {
      if (room.leader !== seat.data.id) return reject(peer, 'leader_only')
      if (room.phase !== 'forming') return reject(peer, 'in_progress')
      if (Array.from(room.seats.values()).filter(s => s.peer).length < 2) return reject(peer, 'need_partner')
      this.begin(room, now)
      return this.send(room)
    }
    if (room.phase !== 'running' || seat.data.body.outcome !== 'active') return reject(peer, 'not_running')
    switch (cmd.type) {
      case 'input':
        if (cmd.seq <= seat.data.ack) return
        seat.data.ack = cmd.seq
        seat.controls = cmd.controls
        seat.inputUntil = now + 520
        return
      case 'action': act(room.course, seat.data.body, cmd.action); break
      case 'assist': {
        const partner = room.seats.get(cmd.id)
        if (!partner?.peer || partner === seat) return reject(peer, 'unavailable')
        assist(seat.data.body, partner.data.body)
        break
      }
      case 'signal':
        if (seat.messageUntil - now > 3000) return reject(peer, 'too_fast')
        seat.data.message = cmd.signal
        seat.messageUntil = now + 4000
        break
      default: return
    }
    this.send(room)
  }

  private release(room: Room, seat: Seat) {
    if (seat.data.body.outcome === 'active') room.seats.delete(seat.data.id)
    // Preserve the results for the rest of the team without retaining credentials.
    seat.secret = ''
    seat.previous = undefined
    seat.resumeUntil = 0
  }

  private cleanup(room: Room, now: number) {
    if (Array.from(room.seats.values()).some(s => s.peer || s.resumeUntil > now)) return false
    this.rooms.delete(room.code)
    return true
  }

  disconnect(peer: Peer, now: number, explicit = false) {
    const entry = this.peers.get(peer)
    if (!entry) return
    const { seat, room } = entry
    this.peers.delete(peer)
    seat.peer = null
    seat.data.online = false
    seat.controls = rest()
    seat.data.message = null
    seat.resumeUntil = now + this.grace
    if (explicit) this.release(room, seat)
    if (this.cleanup(room, now)) return
    this.promote(room)
    this.finish(room, now)
    this.send(room)
  }

  advance(now: number, dt: number, broadcast: boolean) {
    for (const room of this.rooms.values()) {
      if (room.expires <= now) {
        for (const seat of room.seats.values()) {
          if (seat.peer) {
            this.peers.delete(seat.peer)
            seat.peer.send({ type: 'left' })
          }
        }
        this.rooms.delete(room.code)
        continue
      }
      let changed = false
      for (const seat of room.seats.values()) {
        if (!seat.peer && !seat.resumeUntil) continue
        if (!seat.peer && seat.resumeUntil <= now) {
          this.release(room, seat)
          changed = true
          continue
        }
        if (room.phase !== 'running') continue
        if (seat.messageUntil <= now) seat.data.message = null
        if (seat.inputUntil <= now) seat.controls = rest()
        // Losing the radio stops movement, not the weather or the evacuation clock.
        step(room.course, seat.data.body, seat.controls, dt, teamLane(seat.data.slot))
      }
      if(room.phase==='running')this.spaceTeam(room)
      if (this.cleanup(room, now)) continue
      const phase = room.phase
      this.finish(room, now)
      if (phase !== room.phase || changed || (broadcast && room.phase === 'running')) this.send(room)
    }
  }

  private spaceTeam(room:Room) {
    const people=Array.from(room.seats.values(),seat=>seat.data)
      .filter(m=>m.body.outcome==='active'&&!m.body.shelterUntil)
      .sort((a,b)=>a.body.x-b.body.x || teamLane(a.slot)-teamLane(b.slot))
    if(people.length<2)return
    const edge=(m:Member):number=>room.course.route!=='free' && inCrossing(room.course,m.body.s)
      ? bridgeEdge(room.course) : laneWidth(room.course.route)
    // Only push sideways. Do not award vertical progress or stop a teammate on the bridge.
    const limits=people.map(edge)
    const beside=(i:number,j:number)=>Math.abs(people[i].body.s-people[j].body.s)<=.96
    for(let i=people.length-2;i>=0;--i){
      for(let j=i+1;j<people.length;j++)if(beside(i,j))limits[i]=Math.min(limits[i],limits[j]-.88)
    }
    for(const [i,a] of people.entries()) {
      let minimum=-edge(a)
      for(let j=0;j<i;j++)if(beside(i,j))minimum=Math.max(minimum,people[j].body.x+.88)
      a.body.x=clamp(a.body.x,minimum,limits[i])
    }
  }
}
