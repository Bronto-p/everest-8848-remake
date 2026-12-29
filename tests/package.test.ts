import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pack } from '../scripts/package.ts'
import { SDK_SRC } from '../src/host/toy.ts'

test('the Toy archive round-trips a relative bundle and rejects bad layouts', t => {
  const dir = mkdtempSync(join(process.cwd(), 'artifacts-package-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const write = (name: string, body: string) => writeFileSync(join(dir, name), body)
  const entry = (src: string) => '<script src="' + SDK_SRC + '" async></script><script src="' + src + '"></script>'
  assert.throws(() => pack(dir), /Missing root/)
  mkdirSync(join(dir, 'assets'))
  write('assets/main.js', 'export const example = 1')
  write('index.html', entry('/assets/main.js'))
  assert.throws(() => pack(dir), /relative URL/)
  write('index.html', entry('./assets/missing.js'))
  assert.throws(() => pack(dir), /Missing HTML asset/)
  write('index.html', entry('./assets/main.js'))
  assert.equal(pack(dir).entries, 2)
  assert.deepEqual(pack(dir).zip, pack(dir).zip)
  for (const forbidden of ['wall.ktx2', 'bundle.js.map', 'x.mjs', '.DS_Store', 'helper.ts']) {
    write(forbidden, '')
    assert.throws(() => pack(dir))
    rmSync(join(dir, forbidden))
  }
  write('assets/main.js', "fetch('http://localhost:8787')")
  assert.throws(() => pack(dir), /Development URL/)
  symlinkSync(join(dir, 'index.html'), join(dir, 'assets', 'link.html'))
  assert.throws(() => pack(dir), /Unexpected file/)
})
