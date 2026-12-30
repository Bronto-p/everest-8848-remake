import { routes } from './route.ts'
import type { Course, Route, Mission } from './route.ts'
import { actions } from './trek.ts'
import type { Action, Climber, Controls } from './trek.ts'

export const PROTOCOL = 2
export const ROOM_SIZE = 4
export const GRACE_MS = 45_000
export const SIGNALS = ['等一下', '跟我走', '需要补给', '注意落冰', '准备返程', '收到'] as const
export type Signal = (typeof SIGNALS)[number]
export type Phase = 'forming' | 'running' | 'done'
export type Join =
  | { type: 'host' | 'match'; route: Route; mission: Mission }
  | { type: 'join'; code: string }
  | { type: 'resume'; code: string; secret: string }
export type Command = Join
  | { type: 'leave' | 'start' | 'confirm' }
  | { type: 'input'; seq: number; controls: Controls }
  | { type: 'action'; action: Action }
  | { type: 'assist'; id: string }
  | { type: 'signal'; signal: Signal }

export interface Member {
  id: string
  slot: number
  online: boolean
  body: Climber
  message: Signal | null
  ack: number
}
export interface Snapshot {
  type: 'state'
  code: string
  course: Course
  tick: number
  phase: Phase
  leader: string
  match: boolean
  members: Member[]
}
export const errors = {
  bad_request: '数据格式不正确',
  busy: '房间暂时已满',
  joined: '请先离开当前队伍',
  unknown: '未找到队伍，请核对房间号',
  in_progress: '这支队伍已经出发',
  cannot_resume: '重连期限已过或通行证失效',
  not_joined: '请先加入队伍',
  leader_only: '由队长发起出发',
  need_partner: '至少两名队员在线才能一起出发',
  not_running: '本局还未开始或已结束',
  too_fast: '操作太频繁，请稍后再试',
  unavailable: '队友暂时不在线',
} as const
export type Failure = keyof typeof errors
export type ServerMessage =
  | { type: 'welcome'; code: string; id: string; secret: string; version: number; grace: number }
  | { type: 'error'; error: Failure }
  | { type: 'left' }
  | Snapshot

const unit = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 1
const code = (s: unknown): s is string => typeof s === 'string' && /^[A-Z2-9]{6}$/.test(s)
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

export function decode(payload: string): Command | null {
  let obj: unknown
  try { obj = JSON.parse(payload) } catch { return null }
  if (!record(obj)) return null
  const { type } = obj
  switch (type) {
    case 'match':
    case 'host':
      if (!routes.includes(obj.route as Route) || (obj.mission !== 'climb' && obj.mission !== 'recovery')) return null
      return { type, route: obj.route as Route, mission: obj.mission }
    case 'join': return code(obj.code) ? { type, code: obj.code } : null
    case 'resume': return code(obj.code) && typeof obj.secret === 'string' && /^[a-zA-Z0-9_-]{32}$/.test(obj.secret)
      ? { type, code: obj.code, secret: obj.secret } : null
    case 'confirm':
    case 'start':
    case 'leave': return { type }
    case 'input': {
      const { seq, controls: v } = obj
      if (!record(v) || typeof seq !== 'number' || !Number.isSafeInteger(seq) || seq < 0) return null
      const { forward, side, rope, crouch, fast } = v
      if (!unit(forward) || !unit(side) || typeof rope !== 'boolean' || typeof crouch !== 'boolean' || typeof fast !== 'boolean') return null
      return { type, seq, controls: { forward, side, rope, crouch, fast } }
    }
    case 'action':
      return actions.includes(obj.action as Action) ? { type, action: obj.action as Action } : null
    case 'assist':
      return typeof obj.id === 'string' && /^[a-f0-9]{16}$/.test(obj.id) ? { type, id: obj.id } : null
    case 'signal':
      return SIGNALS.includes(obj.signal as Signal) ? { type, signal: obj.signal as Signal } : null
    default: return null
  }
}
