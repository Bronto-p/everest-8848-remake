import { defineConfig, type Plugin } from 'vite'
import { mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

// Development only: inspection pages post canvas captures here. Never part of a build.
const captures = (): Plugin => ({
  name: 'field-captures', apply: 'serve',
  configureServer(server) {
    const dir = join(homedir(), '.t3/scratch/everest-art/shots')
    server.middlewares.use('/__shot/', (req, res) => {
      const name = (req.url ?? '').replace(/[^a-z0-9-]/gi, '')
      if (req.method !== 'POST' || !name) { res.statusCode = 400; res.end(); return }
      const parts: Buffer[] = []
      req.on('data', (part: Buffer) => parts.push(part))
      req.on('end', () => {
        mkdirSync(dir, { recursive: true })
        writeFileSync(join(dir, name + '.jpg'), Buffer.concat(parts))
        res.end('ok')
      })
    })
  },
})

export default defineConfig({
  base: './',
  plugins: [captures()],
  build: { target: 'es2022', sourcemap: false, assetsInlineLimit: 2048 },
  server: { host: '127.0.0.1', strictPort: true },
})
