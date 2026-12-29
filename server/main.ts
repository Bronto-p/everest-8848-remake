import { listen } from './server.ts'

const port = Number(process.env.PORT ?? 8787)
if (!Number.isInteger(port) || port < 0 || port > 65535) throw Error('Invalid PORT')
const origins = process.env.TOY_ORIGINS?.split(',').map(s => s.trim()).filter(Boolean)
if (origins?.some(s => !/^https?:$/.test(new URL(s).protocol) || new URL(s).origin !== s)) throw Error('Expected exact HTTP(S) origins')
const server = await listen({ port, origins })
console.log('Expedition server listening on ws://127.0.0.1:' + server.port + '/expedition')
const stop = () => void server.stop().catch(() => { process.exitCode = 1 })
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
