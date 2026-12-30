import { BASE, SUMMIT, lengthOf, routes, laneWidth } from '../../shared/route.ts'
import type { Course } from '../../shared/route.ts'
import { ALL_GEAR, newClimber } from '../../shared/trek.ts'
import type { Climber } from '../../shared/trek.ts'
import { deadline, HostError, issue } from './toy.ts'
import type { Board, Issue, Toy } from './toy.ts'

export const SLOTS = ['auto', 'one', 'two', 'three', 'previous'] as const
export type Slot = (typeof SLOTS)[number]
export type Difficulty = 'standard' | 'light' | 'alpine'
export interface Checkpoint {
  course: Course
  body: Climber
  difficulty: Difficulty
  date: string
  color: number
}
export interface RecordEntry {
  board: Board
  score: number
  seconds: number
  date: string
  top: number
}
const fields = [...SLOTS, 'best1', 'best2', 'best3', 'best4', 'best5', 'daily', 'medals', 'relics'] as const
export type Field = (typeof fields)[number]
type Payload = Checkpoint | RecordEntry | number | null
interface Row { v: 1; t: number; data: Payload }
const prefix = 'ridge1_'
const ownerKey = prefix + 'owner'
const cloudTimeout = 22_000
const ownerPattern = /^[a-f0-9]{32}$/
const newOwner = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('')
const byteLength = (s: string) => new TextEncoder().encode(s).length
const isSlot = (s: string): s is Slot => SLOTS.includes(s as Slot)
const inRange = (num: unknown, min: number, max: number): num is number =>
  typeof num === 'number' && Number.isFinite(num) && num >= min && num <= max
const isDate = (day: unknown) => typeof day === 'string' && /^(\d{4}-\d{2}-\d{2})?$/.test(day)
export function beijingDay(now = Date.now()) {
  return new Date(now + 8 * 3600000).toISOString().slice(0, 10)
}
export function verifyBatch(values: Record<string, string>) {
  if (Object.keys(values).length > 128) throw new HostError('invalid')
  for (const [key, value] of Object.entries(values)) {
    if (!/^(?!__)[a-zA-Z0-9_-]{1,128}$/.test(key) || typeof value !== 'string' || byteLength(value) > 1024)
      throw new HostError('invalid')
  }
}

function validRun(run: Checkpoint): boolean {
  if (!run || !run.course || !run.body || !isDate(run.date)) return false
  const { course, body: p } = run
  if (!['standard', 'light', 'alpine'].includes(run.difficulty) || !Number.isInteger(run.color) || !inRange(run.color, 0, 7)) return false
  if (!routes.includes(course.route) || course.mission !== 'climb' || !Number.isInteger(course.seed) || !inRange(course.seed, 0, 100_000_000)) return false
  if (p.outcome !== 'active' || !p.stock || typeof p.notice !== 'string' || !/^[A-Za-z]{1,18}$/.test(p.notice)) return false
  const template = newClimber(course)
  for (const key of Object.keys(template) as (keyof Climber)[]) {
    const v = p[key]
    if (typeof v !== typeof template[key]) return false
    if (typeof v === 'number' && !inRange(v, -100, 1000000)) return false
  }
  if (![p.stamina, p.lamp, p.energy, p.hydration, p.health, p.spo2, p.oxygen].every(n => inRange(n, 0, 100))) return false
  if (![p.gear, p.worn, p.flow, p.caches, p.samples].every(n => Number.isInteger(n) && inRange(n, 0, ALL_GEAR))) return false
  if (p.flow > 4 || (p.worn & p.gear) !== p.worn || p.time < 0 || p.samples > 31 || !inRange(p.archives,0,511) || !inRange(p.camps,0,31) || !Number.isInteger(p.archives) || !Number.isInteger(p.camps) || !inRange(p.focus,0,100) || p.caches !== 0) return false
  if (p.summit && (!p.returning || p.top !== SUMMIT)) return false
  if (p.shelterUntil !== undefined && (!inRange(p.shelterUntil,p.time,p.time+5.001) || p.shelterUntil!==p.heldUntil)) return false
  for (const key of Object.keys(template.stock) as (keyof Climber['stock'])[]) {
    if (!Number.isInteger(p.stock[key]) || !inRange(p.stock[key], 0, 99)) return false
  }
  return inRange(p.s, 0, lengthOf(course)) && Math.abs(p.x) <= laneWidth(course.route)
    && inRange(p.top, BASE, SUMMIT) && inRange(p.temperature, -10, 40)
}

function valid(field: Field, data: Payload) {
  if (data === null) return true
  if (isSlot(field)) return validRun(data as Checkpoint)
  if (field === 'medals' || field === 'relics') return Number.isSafeInteger(data) && inRange(data, 0, 65535)
  const entry = data as RecordEntry
  return typeof entry === 'object' && Number.isInteger(entry.board) && inRange(entry.board, 1, 5)
    && (field === 'daily' ? entry.board === 3 && !!entry.date : field === 'best' + entry.board)
    && isDate(entry.date) && Number.isInteger(entry.score) && inRange(entry.score, 0, 16777215)
    && inRange(entry.seconds, 0, 1000000) && inRange(entry.top, BASE, SUMMIT)
}
function parse(field: Field, raw: string | null | undefined) {
  if (!raw || typeof raw !== 'string' || byteLength(raw) > 1024) return
  try {
    const row = JSON.parse(raw) as Row
    if (row.v === 1 && Number.isSafeInteger(row.t) && inRange(row.t, 0, Date.now() + 86400000) && valid(field, row.data)) return row
  } catch { /* Ignore an incomplete or incompatible save. */ }
}
function encode(field: Field, row: Row) {
  const raw = JSON.stringify(row, (_, v) => typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 10000) / 10000 : v)
  verifyBatch({ [prefix + field]: raw })
  if (!parse(field, raw)) throw new HostError('invalid')
  return raw
}
function winner(field: Field, a: Row | undefined, b: Row): Row {
  if (!a) return b
  if ((field === 'medals' || field === 'relics') && typeof a.data === 'number' && typeof b.data === 'number') {
    return { v: 1, t: Math.max(a.t, b.t), data: a.data | b.data }
  }
  if (field.startsWith('best') && a.data && b.data) {
    const x = (a.data as RecordEntry).score, y = (b.data as RecordEntry).score
    if (x !== y) return x > y ? a : b
  }
  return b.t >= a.t ? b : a
}

type Local = Pick<Storage, 'getItem' | 'setItem'>
export type SyncResult = 'synced' | 'local' | 'conflict' | Issue
export class Journal {
  private rows = new Map<Field, Row>()
  private owner = ''
  private lastOwner = ''
  private staged = new Map<string, Map<Field, Row>>()
  private disk?: Local
  private active?: Promise<SyncResult>
  private requested = false
  private tryAfter = 0
  private delay = 3000
  private api?: Toy
  persistent = false
  status: SyncResult = 'local'

  constructor(local?: Local, localOnly=false) {
    if(localOnly)this.owner='standalone'
    try {
      this.disk = local ?? globalThis.localStorage
      if (!this.disk) return
      const last = this.disk.getItem(ownerKey)
      if (!localOnly && last && ownerPattern.test(last)) this.lastOwner = last
      this.readLocal()
      this.persistent = true
    } catch { this.persistent = false }
  }

  connect(api: Toy) { this.api = api; this.tryAfter = 0 }
  get awaitingIdentity() { return !this.owner && Boolean(this.lastOwner || this.api) }
  hasPending(slot:Slot) { return !!this.staged.get(this.owner)?.get(slot)?.data }
  private localRow(field: Field) { return this.rows.get(field) ?? this.staged.get(this.owner)?.get(field) }
  stamp(field: Field) { return this.localRow(field)?.t ?? 0 }
  load(slot: Slot) { return structuredClone(this.localRow(slot)?.data as Checkpoint | null | undefined) ?? null }
  best(board: Board) { return this.rows.get(('best' + board) as Field)?.data as RecordEntry | undefined }
  today() { return this.rows.get('daily')?.data as RecordEntry | undefined }
  get medals() { return (this.rows.get('medals')?.data as number | undefined) ?? 0 }

  get relics() { return (this.rows.get('relics')?.data as number | undefined) ?? 0 }

  private queueKey(owner: string, field: Field) {
    return prefix + (owner ? 'pending_' + owner : 'guest') + '_' + field
  }
  private key(field: Field) {
    return this.owner ? prefix + this.owner + '_' + field : this.queueKey(this.lastOwner, field)
  }
  private readLocal() {
    if (!this.disk) return
    const allowGuest=this.owner==='standalone' && !this.disk.getItem(ownerKey)
    for (const field of fields) {
      const stored=this.disk.getItem(this.key(field))
      const row = parse(field, stored??(allowGuest?this.disk.getItem(this.queueKey('',field)):null))
      if (row) this.rows.set(field, row)
    }
  }
  private selectOwner(owner: string) {
    if (owner === this.owner) return
    // Pending offline rows belong only to the last confirmed account. A
    // never-linked guest may be adopted once, on its first successful read.
    if (!this.owner) this.staged.set(this.lastOwner || owner, this.rows)
    const pending = this.staged.get(owner) ?? new Map<Field, Row>()
    if (!this.lastOwner && this.disk) {
      for (const [field, row] of pending) {
        try { this.disk.setItem(this.queueKey(owner, field), encode(field, row)) }
        catch { this.persistent = false }
      }
    }
    this.owner = owner
    this.lastOwner = owner
    this.rows = new Map()
    this.staged.set(owner, pending)
    try { this.disk?.setItem(ownerKey, owner) } catch { this.persistent = false }
    try {
      this.readLocal()
      for (const field of fields) {
        const queued = parse(field, this.disk?.getItem(this.queueKey(owner, field)))
        if (queued && !pending.has(field)) pending.set(field, queued)
      }
    } catch { this.persistent = false }
  }

  private reconcile(remote: Record<string, string>) {
    const queue = this.staged.get(this.owner)!
    const invalid = new Set<Field>()
    const valid = new Map<Field, Row>()
    const cloud = new Map<Field, Row>()
    for (const field of fields) {
      const raw = remote[prefix + field]
      const fromCloud = parse(field, raw)
      if (raw && !fromCloud) { invalid.add(field); continue }
      if (fromCloud) cloud.set(field, fromCloud)
      const local = this.rows.get(field)
      const best = fromCloud ? winner(field, local, fromCloud) : local
      if (best) valid.set(field, best)
    }
    const adopted = new Map<Field, Row>()
    const available = (['previous', 'three', 'two', 'one'] as const).filter(slot =>
      !queue.has(slot) && !invalid.has(slot) && !valid.get(slot)?.data)
    for (const [field, pending] of queue) {
      if (invalid.has(field)) continue
      const existing = valid.get(field)
      const best = winner(field, existing, pending)
      if (isSlot(field)) {
        const versions = new Map<string, Row>()
        for (const row of [this.rows.get(field), cloud.get(field), pending]) {
          if (row?.data) versions.set(JSON.stringify(row.data), row)
        }
        versions.delete(JSON.stringify(best.data))
        for (const slot of SLOTS) {
          if (slot !== field) versions.delete(JSON.stringify(valid.get(slot)?.data))
        }
        // Never replace an occupied checkpoint unless all displaced versions
        // can be preserved. A full journal retains the pending row locally.
        if (versions.size > available.length) continue
        for (const row of versions.values()) {
          const slot = available.shift()!
          const backup = { ...row, t: Math.max(Date.now(), (valid.get(slot)?.t ?? 0) + 1) }
          this.put(slot, backup)
          valid.set(slot, backup)
        }
      }
      valid.set(field, best)
      adopted.set(field, pending)
    }
    const dirty: Record<string, string> = {}
    for (const [field, row] of valid) {
      if (this.rows.get(field) !== row) this.put(field, row)
      const encoded = encode(field, row)
      if (encoded !== remote[prefix + field]) dirty[prefix + field] = encoded
    }
    return { dirty, adopted, invalid: invalid.size > 0 }
  }

  private put(field: Field, row: Row) {
    const raw = encode(field, row)
    this.rows.set(field, JSON.parse(raw))
    if (!this.disk) return
    try {
      this.disk.setItem(this.key(field), raw)
      this.persistent = true
    } catch { this.persistent = false }
  }
  private save(field: Field, data: Payload) {
    const queue = this.staged.get(this.owner)
    const pending = queue?.get(field)
    const t = Math.max(this.stamp(field) + 1, (pending?.t ?? 0) + 1, Date.now())
    if (queue && pending && isSlot(field)) {
      // Later autosaves belong to the unconfirmed run, never the protected slot.
      const raw = data === null ? '' : encode(field, { v: 1, t, data })
      if (raw) queue.set(field, JSON.parse(raw))
      else queue.delete(field)
      try { this.disk?.setItem(this.queueKey(this.owner, field), raw) }
      catch { this.persistent = false }
    } else this.put(field, { v: 1, t, data })
    if (this.active) this.requested = true
    this.status = 'local'
  }
  checkpoint(slot: Slot, data: Checkpoint | null) { this.save(slot, data) }
  record(entry: RecordEntry) {
    if (entry.score > (this.best(entry.board)?.score ?? -1)) this.save(('best' + entry.board) as Field, entry)
    if (entry.board === 3 && this.today()?.date !== entry.date) this.save('daily', entry)
  }
  unlock(bit: number) {
    if (!Number.isInteger(bit) || !inRange(bit, 0, 15)) throw new HostError('invalid')
    if (!(this.medals & (1 << bit))) this.save('medals', this.medals | (1 << bit))
  }
  /** Archive finds persist across runs. */
  collect(mask: number) {
    if (!Number.isInteger(mask) || !inRange(mask, 0, 511)) throw new HostError('invalid')
    if (mask & ~this.relics) this.save('relics', this.relics | mask)
  }

  sync(): Promise<SyncResult> {
    if (this.active) return this.active
    if (!this.api?.getCloudStorage || !this.api.setCloudStorage) return Promise.resolve(this.status = 'local')
    if (Date.now() < this.tryAfter) return Promise.resolve(this.status)
    const api = this.api
    this.active = this.exchange(api).finally(() => { this.active = undefined })
    return this.active
  }

  private async exchange(api: Toy): Promise<SyncResult> {
    try {
      let invalid = false
      do {
        this.requested = false
        const remote = await deadline(() => api.getCloudStorage!([ownerKey, ...fields.map(k => prefix + k)]), cloudTimeout)
        if (!remote || typeof remote !== 'object' || Array.isArray(remote)) throw new HostError('invalid')
        if (api !== this.api) return this.status = 'local'
        const owner = remote[ownerKey] || newOwner()
        if (!ownerPattern.test(owner)) throw new HostError('invalid')
        if (!remote[ownerKey]) {
          // Never merge the last signed-in user's local data into an empty account.
          await deadline(() => api.setCloudStorage!({ [ownerKey]: owner }), cloudTimeout)
          if (api !== this.api) return this.status = 'local'
        }
        this.selectOwner(owner)
        const batch = this.reconcile(remote)
        const { dirty } = batch
        invalid = invalid || batch.invalid
        if (Object.keys(dirty).length) {
          verifyBatch(dirty)
          await deadline(() => api.setCloudStorage!(dirty), cloudTimeout)
        }
        for (const [field, submitted] of batch.adopted) {
          if (this.staged.get(owner)?.get(field) !== submitted) continue
          this.staged.get(owner)?.delete(field)
          try { this.disk?.setItem(this.queueKey(owner, field), '') }
          catch { this.persistent = false }
        }
      } while (this.requested)
      this.delay = 3000
      return this.status = invalid ? 'invalid' : this.staged.get(this.owner)?.size ? 'conflict' : 'synced'
    } catch (error) {
      this.status = issue(error)
      this.tryAfter = Date.now() + (this.status === 'limited' ? Math.max(30000, this.delay) : this.delay)
      this.delay = Math.min(this.delay * 2, 180000)
      return this.status
    }
  }
}
