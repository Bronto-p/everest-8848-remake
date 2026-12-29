import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { WebSocket, WebSocketServer } from 'ws'
import { decode } from '../shared/wire.ts'
import { Rooms } from './rooms.ts'
import type { Peer } from './rooms.ts'

interface Options {
  port?: number
  origins?: string[]
  capacity?: number
  grace?: number
}
export async function listen(options: Options = {}) {
  const host = '127.0.0.1'
  const origins = new Set(options.origins ?? [])
  const rooms = new Rooms(options.capacity, options.grace)
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 1536, perMessageDeflate: false })
  const http = createServer((request, response) => {
    response.setHeader('Cache-Control', 'no-store')
    response.setHeader('X-Content-Type-Options', 'nosniff')
    if (request.method !== 'GET' || request.url !== '/health') {
      response.writeHead(404).end()
      return
    }
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ ok: true, rooms: rooms.size }))
  })
  http.on('upgrade', (request, socket, head) => {
    const origin = request.headers.origin
    if (request.url !== '/expedition' || !origin || !origins.has(origin) || sockets.clients.size >= 512) {
      socket.on('error', () => socket.destroy())
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n', () => socket.destroy())
      return
    }
    sockets.handleUpgrade(request, socket, head, ws => sockets.emit('connection', ws, request))
  })

  const alive = new WeakSet<WebSocket>()
  sockets.on('connection', socket => {
    const peer: Peer = {
      send: message => {
        if (socket.readyState !== WebSocket.OPEN) return
        if (socket.bufferedAmount > 128 * 1024) { socket.terminate(); return }
        socket.send(JSON.stringify(message))
      },
      close: () => socket.close(4001, 'reconnected'),
    }
    let messages = 0, windowStart = performance.now()
    alive.add(socket)
    socket.on('pong', () => alive.add(socket))
    socket.on('error', () => socket.terminate())
    socket.on('close', () => rooms.disconnect(peer, performance.now()))
    socket.on('message', (data, binary) => {
      if (socket.readyState !== WebSocket.OPEN) return
      const now = performance.now()
      if (now - windowStart >= 1000) { messages = 0; windowStart = now }
      if (++messages > 48) {
        if (messages === 49) peer.send({ type: 'error', error: 'too_fast' })
        if (messages > 72) socket.close(1008, 'too many messages')
        return
      }
      const cmd = binary ? null : decode(data.toString())
      if (!cmd) return peer.send({ type: 'error', error: 'bad_request' })
      rooms.command(peer, cmd, now)
    })
  })

  await new Promise<void>((resolve, reject) => {
    http.once('error', reject)
    http.listen(options.port ?? 0, host, () => {
      http.off('error', reject)
      resolve()
    })
  })
  const port = (http.address() as AddressInfo).port
  if (origins.size === 0) {
    for (const p of [port, 5173, 4173]) {
      origins.add('http://127.0.0.1:' + p)
      origins.add('http://localhost:' + p)
    }
  }

  let previous = performance.now(), acc = 0, tick = 0
  const loop = setInterval(() => {
    const now = performance.now()
    acc += Math.min(250, now - previous)
    previous = now
    while (acc >= 50) {
      acc -= 50
      rooms.advance(now - acc, 0.05, ++tick % 2 === 0)
    }
  }, 25)
  const pulse = setInterval(() => {
    for (const socket of sockets.clients) {
      if (!alive.has(socket)) socket.terminate()
      else if (socket.readyState === WebSocket.OPEN) {
        alive.delete(socket)
        socket.ping()
      }
    }
  }, 12_000)

  return {
    port,
    async stop() {
      clearInterval(loop)
      clearInterval(pulse)
      for (const socket of sockets.clients) socket.terminate()
      sockets.close()
      await new Promise<void>((resolve, reject) => http.close(err => err ? reject(err) : resolve()))
    },
  }
}
