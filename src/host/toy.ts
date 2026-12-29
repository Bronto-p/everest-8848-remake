export const SDK_SRC = '//s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js'
export const BOARDS = ['北坡远征', '南坡远征', '每日挑战', '回收撤离', '结伴登顶'] as const
export type Board = 1 | 2 | 3 | 4 | 5
export type Period = 'all' | 'month' | 'week' | 'day'
export interface Rank {
  rank: number
  score: number
  nickname: string
  scoreNote: string
}
export interface Insets { top: number; right: number; bottom: number; left: number }
export interface Container {
  orientation: 'portrait' | 'landscape'
  immersive: boolean
  viewport: { width: number; height: number }
  safeArea: Insets
}
export interface Mode {
  orientation?: 'portrait' | 'landscape' | 'auto'
  immersive?: boolean
}
export interface Toy {
  isSupport?: (ability: string) => Promise<boolean>
  getContainerState?: () => Promise<Container>
  onContainerChange?: (listen: (state: Container) => void) => () => void
  setContainerMode?: (mode: Mode) => Promise<void>
  onPageClose?: (listen: () => void) => () => void
  setCloudStorage?: (items: Record<string, string>) => Promise<void>
  getCloudStorage?: (keys: string[]) => Promise<Record<string, string>>
  submitScore?: (request: { board: Board; score: number; scoreNote: string }) => Promise<{ score: number }>
  getRankList?: (request: { board: Board; period: Period; limit: number; withScoreNote: boolean }) => Promise<Rank[]>
  getMyRank?: (request: { board: Board; period: Period }) => Promise<{ ranked: boolean; rank: number; score: number }>
}
declare global {
  interface Window { toy?: Toy }
}

export type Issue = 'offline' | 'unsupported' | 'timeout' | 'limited' | 'login' | 'declined' | 'invalid' | 'failed'
export class HostError extends Error {
  issue: Issue
  constructor(issue: Issue) { super(issue); this.issue = issue }
}
export function issue(e: unknown): Issue {
  if (e instanceof HostError) return e.issue
  const err = e as { type?: string; code?: number }
  if (err?.code === 307044) return 'limited'
  if (err?.type === 'unsupported') return 'unsupported'
  if (err?.type === 'not_logged_in') return 'login'
  if (err?.type === 'user_denied' || err?.type === 'unauthorized') return 'declined'
  if (err?.type === 'invalid_param') return 'invalid'
  return 'failed'
}
export const issueText: Record<Issue, string> = {
  offline: '本机模式，未连接 B 站', unsupported: '当前容器不支持这项功能',
  timeout: '等待宿主响应超时', limited: '操作较频繁，请稍后再试',
  login: '登录 B 站后可用', declined: '未获得授权', invalid: '数据格式不符', failed: '连接暂时不可用',
}
export function deadline<T>(run: () => Promise<T>, ms = 4500): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new HostError('timeout')), ms)
    Promise.resolve().then(run).then(resolve, reject).finally(() => clearTimeout(t))
  })
}
export async function supports(api: Toy, method: keyof Toy) {
  if (typeof api[method] !== 'function') return false
  if (!api.isSupport) return true
  try { return await deadline(() => api.isSupport!(method), 1800) } catch { return false }
}

export function watchToy(attach: (api: Toy) => void) {
  const tag = document.querySelector<HTMLScriptElement>('script[src*="/toy/app/sdk/toy-sdk.js"]')
  let current: Toy | undefined
  function inspect() {
    if (window.toy && window.toy !== current) {
      current = window.toy
      attach(current)
    }
  }
  tag?.addEventListener('load', inspect)
  window.addEventListener('pageshow', inspect)
  window.addEventListener('focus', inspect)
  inspect()
  return () => {
    tag?.removeEventListener('load', inspect)
    window.removeEventListener('pageshow', inspect)
    window.removeEventListener('focus', inspect)
  }
}

export function applyInsets(state: Container, target = document.documentElement) {
  const { safeArea, viewport } = state
  if (!safeArea || !viewport) return
  for (const edge of ['top', 'right', 'bottom', 'left'] as const) {
    const value = safeArea[edge]
    if (Number.isFinite(value) && value >= 0) target.style.setProperty('--safe-' + edge, value + 'px')
  }
  if (viewport.width > 0 && viewport.height > 0) {
    target.style.setProperty('--host-width', viewport.width + 'px')
    target.style.setProperty('--host-height', viewport.height + 'px')
  }
  target.dataset.orientation = state.orientation
  target.dataset.immersive = String(state.immersive)
}

export class ContainerBridge {
  private api: Toy
  private onUpdate: (next: Container) => void
  private unwatch: (() => void)[] = []
  private received = 0
  private closed = false
  private pending?: { mode: Mode; finish: (ok: boolean) => void }
  current?: Container
  canSwitch = false
  constructor(api: Toy, update: (next: Container) => void) {
    this.api = api
    this.onUpdate = update
  }

  private receive = (state: Container) => {
    if (this.closed || !state?.viewport || !state.safeArea) return
    this.received++
    this.current = state
    this.onUpdate(state)
    if (this.pending && this.matches(this.pending.mode)) this.pending.finish(true)
  }
  private matches(request: Mode) {
    if (!this.current) return false
    return (request.immersive === undefined || this.current.immersive === request.immersive) &&
      (!request.orientation || request.orientation === 'auto' || request.orientation === this.current.orientation)
  }
  async init(onClose: () => void) {
    const api = this.api
    const [listen, read, mode, close] = await Promise.all([
      supports(api, 'onContainerChange'), supports(api, 'getContainerState'),
      supports(api, 'setContainerMode'), supports(api, 'onPageClose'),
    ])
    if (this.closed) return
    if (listen) {
      try {
        const cancel = api.onContainerChange!(this.receive)
        if (typeof cancel === 'function') this.unwatch.push(cancel)
        this.canSwitch = mode
      } catch { this.canSwitch = false }
    }
    if (close) {
      try {
        const cancel = api.onPageClose!(onClose)
        if (typeof cancel === 'function') this.unwatch.push(cancel)
      } catch { /* DOM pagehide remains available */ }
    }
    if (read) {
      const version = this.received
      try {
        const initial = await deadline(() => api.getContainerState!())
        if (version === this.received) this.receive(initial)
      } catch { /* Web uses its CSS viewport. */ }
    }
  }
  async request(mode: Mode, timeout = 2200): Promise<boolean> {
    if (this.closed || !this.canSwitch || !this.api.setContainerMode) throw new HostError('unsupported')
    this.pending?.finish(false)
    return new Promise<boolean>((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timer)
        if (this.pending === task) this.pending = undefined
      }
      const task = { mode, finish: (ok: boolean) => { cleanup(); resolve(ok) } }
      const timer = setTimeout(() => task.finish(false), timeout)
      this.pending = task
      Promise.resolve().then(async () => {
        if (this.pending !== task) return
        await this.api.setContainerMode!(mode)
        // An already-matching lock produces no rotation event. The SDK cannot
        // report an "auto" lock, only the resulting physical orientation.
        if (this.pending === task && this.matches(mode)) task.finish(true)
      }).catch(err => { cleanup(); reject(err) })
    })
  }
  dispose() {
    this.closed = true
    this.canSwitch = false
    this.pending?.finish(false)
    for (const off of this.unwatch.splice(0)) { try { off() } catch { /* already removed */ } }
  }
}

function validBoard(board: number) {
  if (!Number.isInteger(board) || board < 1 || board > BOARDS.length) throw new HostError('invalid')
}
export class Leaderboards {
  private api?: Toy
  private cache = new Map<string, { time: number; rows: Rank[] }>()
  private recentlySubmitted = new Map<Board, number>()
  private cooldown = 0

  constructor(api?: Toy) { this.api = api }
  private async run<T>(fn: (api: Toy) => Promise<T>, consent = false) {
    if (!this.api) throw new HostError('offline')
    if (Date.now() < this.cooldown) throw new HostError('limited')
    try { return await (consent ? fn(this.api) : deadline(() => fn(this.api!), 12_000)) }
    catch (err) {
      if (issue(err) === 'limited') this.cooldown = Date.now() + 30_000
      throw err
    }
  }
  async list(board: Board, period: Period, refresh = false) {
    validBoard(board)
    const key = board + period
    const entry = this.cache.get(key)
    const recent = entry && entry.time - (this.recentlySubmitted.get(board) ?? -Infinity) < 6000
    if (entry && Date.now() - entry.time < (refresh ? 4000 : recent ? 5000 : 45_000)) return entry.rows
    const result = await this.run(async api => {
      if (!api.getRankList) throw new HostError('unsupported')
      return api.getRankList({ board, period, limit: 30, withScoreNote: true })
    })
    if (!Array.isArray(result)) throw new HostError('invalid')
    const rows = result.filter(row => row && Number.isInteger(row.rank) && Number.isFinite(row.score))
      .slice(0, 30).map(row => ({
        rank: row.rank, score: row.score, nickname: String(row.nickname || '山友').slice(0, 40),
        scoreNote: String(row.scoreNote || '').slice(0, 200),
      }))
    this.cache.set(key, { rows, time: Date.now() })
    return rows
  }
  async mine(board: Board, period: Period) {
    validBoard(board)
    const me = await this.run(async api => {
      if (!api.getMyRank) throw new HostError('unsupported')
      return api.getMyRank({ board, period })
    })
    return me.ranked ? { rank: me.rank, score: me.score } : null
  }
  async submit(board: Board, score: number, note: string) {
    validBoard(board)
    if (!Number.isInteger(score) || score < -16777216 || score > 16777215 || [...note].length > 200) throw new HostError('invalid')
    const response = await this.run(async api => {
      if (!api.submitScore) throw new HostError('unsupported')
      return api.submitScore({ board, score, scoreNote: note })
    }, true)
    if (!Number.isInteger(response.score)) throw new HostError('invalid')
    for (const key of this.cache.keys()) if (key.startsWith(String(board))) this.cache.delete(key)
    this.recentlySubmitted.set(board, Date.now())
    return response.score
  }
}
