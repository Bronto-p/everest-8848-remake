import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, extname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { strFromU8, unzipSync, zipSync } from 'fflate'
import { SDK_SRC } from '../src/host/toy.ts'

const allowed = new Set('html css js json wasm webmanifest txt data csv tsv png jpg jpeg gif svg webp avif ico woff2 woff ttf otf mp3 wav ogg m4a mp4 webm mov atlas bin dat glb hdr'.split(' '))
const external = new Set([SDK_SRC])
const max = 50_000_000
const binary = /\.(?:avif|png|jpe?g|mp[34]|webp|woff2|m4a|ogg)$/i
function ensure(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

export function pack(dist: string) {
  const files: Record<string, [Uint8Array, { level: 0 | 8 }]> = Object.create(null)
  const names = new Set<string>()
  let bytes = 0
  function walk(dir: string) {
    for (const item of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const file = join(dir, item.name)
      const path = relative(dist, file).split(sep).join('/')
      ensure(!item.name.startsWith('.') && !item.isSymbolicLink() && !['node_modules', 'src', 'server', 'tools', 'docs', 'tests'].includes(item.name), 'Unexpected file: ' + path)
      ensure(!/[\\?#\x00-\x1f]/.test(item.name), 'Unsafe path: ' + path)
      if (item.isDirectory()) { walk(file); continue }
      const ext = extname(path).slice(1).toLowerCase()
      ensure(item.isFile() && allowed.has(ext), 'Unsupported file: ' + path)
      ensure(!names.has(path.toLowerCase()), 'Duplicate path: ' + path)
      names.add(path.toLowerCase())
      ensure(names.size <= 2000, 'Too many package entries')
      const raw = readFileSync(file)
      bytes += raw.length
      ensure(bytes < max, 'Unpacked build must stay below 50 MB')
      files[path] = [raw, { level: binary.test(path) ? 0 : 8 }]
    }
  }
  walk(dist)
  ensure(files['index.html'], 'Missing root index.html')
  const page = strFromU8(files['index.html'][0])
  ensure(page.includes('<script src="' + SDK_SRC + '" async></script>'), 'Missing async Toy SDK')
  for (const [, ref] of page.matchAll(/\b(?:src|href)=["']([^"']+)["']/g)) {
    if (external.has(ref) || ref.startsWith('data:') || ref.startsWith('#')) continue
    ensure(!/^(?:[a-z]+:|\/|\.\.\/)/i.test(ref), 'Use a relative URL: ' + ref)
    const key = ref.replace(/^\.\//, '').split(/[?#]/)[0]
    ensure(files[key], 'Missing HTML asset: ' + key)
  }
  for (const [key, [raw]] of Object.entries(files)) {
    if (!/\.(?:js|css|html|json)$/.test(key)) continue
    const text = strFromU8(raw)
    ensure(!/(?:https?|wss?):\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0)(?=[:/]|$)/i.test(text), 'Development URL in ' + key)
    ensure(!/(?:url\(\s*["']?|["'])\/assets\//i.test(text), 'Root-relative asset in ' + key)
    ensure(!/sourceMappingURL=/.test(text), 'Source map in ' + key)
  }
  const init = new Date(2020, 0, 1)
  const zip = zipSync(files, { mtime: init })
  ensure(zip.byteLength < max, 'Archive must stay below 50 MB')
  const extracted = unzipSync(zip)
  ensure(Object.keys(extracted).length === names.size, 'ZIP entry count mismatch')
  for (const [key, [raw]] of Object.entries(files)) {
    ensure(extracted[key] && Buffer.from(raw).equals(extracted[key]), 'ZIP round-trip failed: ' + key)
  }
  return { bytes, entries: names.size, zip }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { bytes, entries, zip } = pack(resolve('dist'))
  const destination = resolve('release/everest-8848-remake-toy.zip')
  mkdirSync(dirname(destination), { recursive: true })
  writeFileSync(destination, zip)
  console.log(destination, { entries, rawBytes: bytes, zipBytes: zip.byteLength })
}
