import { PROTOCOL } from './wire.ts'
import type { Command, Failure, Join, ServerMessage, Snapshot } from './wire.ts'
import type { Controls } from './trek.ts'

export type RadioStatus = 'offline' | 'connecting' | 'joined' | 'retrying' | 'left'
export type RadioEvent =
  | { kind: 'status'; status: RadioStatus }
  | { kind: 'error'; reason: Failure | 'network' | 'version' }
  | { kind: 'snapshot'; frame: Snapshot }

export interface Pass {
  code: string
  id: string
  secret: string
  grace: number
}

/** One connection per game. Tickets are never placed in URLs or state snapshots. */
export class Radio {
  private url: string
  private emit: (e: RadioEvent) => void
  private socket?: WebSocket
  private retry?: ReturnType<typeof setTimeout>
  private attempts = 0
  private lostAt = 0
  private seq = 0
  private lastInput = -Infinity
  private lastKey = ''
  private pass?: Pass
  private state?: Snapshot
  private status: RadioStatus = 'offline'

  /** Keeps the seat ticket for this tab, so a page refresh can walk back into the team. */
  private keep?: (pass?: Pass) => void

  constructor(url: string, listener: (event: RadioEvent) => void, keep?: (pass?: Pass) => void) {
    this.url = url
    this.keep = keep
    this.emit = listener
  }
  get id() { return this.pass?.id }
  get latest() { return this.state }
  get connection() { return this.status }
  get me() { return this.state?.members.find(m => m.id === this.id) }

  private change(status: RadioStatus) {
    if (status === this.status) return
    this.status = status
    this.emit({ kind: 'status', status })
  }
  connect(join: Join) {
    this.close()
    this.dial(join)
  }
  restore(pass: Pass) {
    this.pass = pass
    this.lostAt = Date.now()
    this.dial({ type: 'resume', code: pass.code, secret: pass.secret })
  }
  private dial(join: Join) {
    const reconnect = join.type === 'resume'
    this.change(reconnect ? 'retrying' : 'connecting')
    let ws: WebSocket
    try { ws = new WebSocket(this.url) } catch { this.failure('network'); return }
    this.socket = ws
    const timeout = setTimeout(() => {
      if (this.socket === ws && this.status !== 'joined') ws.close()
    }, 6500)
    ws.onopen = () => { if (this.socket === ws) ws.send(JSON.stringify(join)) }
    ws.onmessage = event => {
      if (this.socket !== ws) return
      let data: ServerMessage
      try { data = JSON.parse(event.data) } catch { return }
      if (data.type === 'welcome') {
        clearTimeout(timeout)
        if (data.version !== PROTOCOL) return this.failure('version')
        if (this.state?.code !== data.code) this.state = undefined
        this.pass = { code: data.code, id: data.id, secret: data.secret, grace: data.grace }
        this.keep?.(this.pass)
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'confirm' }))
        this.attempts = this.lostAt = this.seq = 0
        this.lastInput = -Infinity
        this.change('joined')
      } else if (data.type === 'state' && data.code === this.pass?.code) {
        if (this.state && data.tick <= this.state.tick) return
        this.state = data
        this.emit({ kind: 'snapshot', frame: data })
      } else if (data.type === 'error') {
        if (this.status !== 'joined') this.failure(data.error)
        else this.emit({ kind: 'error', reason: data.error })
      } else if (data.type === 'left') this.close()
    }
    ws.onclose = event => {
      clearTimeout(timeout)
      if (this.socket !== ws) return
      this.socket = undefined
      if (event.code === 4001 || event.code === 1008) return this.failure('cannot_resume')
      if (!this.pass) return this.failure('network')
      if (!this.lostAt) this.lostAt = Date.now()
      if (Date.now() - this.lostAt >= this.pass.grace) return this.failure('cannot_resume')
      this.change('retrying')
      const wait = Math.min(3000, 300 * 2 ** this.attempts++)
      this.retry = setTimeout(() => {
        if (this.pass) this.dial({ type: 'resume', code: this.pass.code, secret: this.pass.secret })
      }, wait)
    }
  }

  private failure(reason: Failure | 'network' | 'version') {
    this.close()
    this.emit({ kind: 'error', reason })
  }
  send(command: Exclude<Command, Join>) {
    if (this.status !== 'joined' || this.socket?.readyState !== WebSocket.OPEN) return false
    this.socket.send(JSON.stringify(command))
    return true
  }

  input(controls: Controls, now = performance.now()) {
    if (this.state?.phase !== 'running' || this.me?.body.outcome !== 'active') return
    const key = JSON.stringify(controls)
    const stopping = !controls.forward && !controls.side && !controls.rope && !controls.crouch
    if (now - this.lastInput < (key === this.lastKey ? 160 : stopping ? 0 : 50)) return
    if (this.send({ type: 'input', seq: ++this.seq, controls })) {
      this.lastKey = key
      this.lastInput = now
    }
  }

  /** Deliberately reconnect after a network switch without forfeiting the seat. */
  reconnect() {
    if (this.status !== 'joined' || !this.pass) return
    const old = this.socket
    this.socket = undefined
    old?.close(4002, 'network change')
    this.lostAt = Date.now()
    this.dial({ type: 'resume', code: this.pass.code, secret: this.pass.secret })
  }

  /** Explicit leave relinquishes the seat. A dropped connection keeps it for a short time. */
  close() {
    clearTimeout(this.retry)
    const ws = this.socket
    this.socket = undefined
    if (ws) {
      if (ws.readyState === WebSocket.OPEN && this.status === 'joined') ws.send(JSON.stringify({ type: 'leave' }))
      ws.close()
    }
    if (this.pass) this.keep?.()
    this.pass = this.state = undefined
    this.attempts = this.lostAt = 0
    if (this.status !== 'offline' && this.status !== 'left') this.change('left')
  }
}
