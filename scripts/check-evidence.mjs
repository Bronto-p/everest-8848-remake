import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { resolve, dirname } from 'node:path'

const read = (path) => readFileSync(path, 'utf8')
const views = JSON.parse(read('docs/original/camp-buttons.json'))
const sizes = ['390x420', '390x844', '844x390', '1280x720']
assert.deepEqual(views.map(v => v.viewport.join('x')), sizes)
for (const view of views) {
  const [width, height] = view.viewport
  const mask = new Uint8Array(width * height)
  const overlaps = []
  let hits = 0, occupied = 0
  for (const [i, button] of view.buttons.entries()) {
    const [x, y, w, h] = button.rect
    assert.ok(button.rect.every(Number.isInteger) && w > 0 && h > 0)
    for (let row = Math.max(0, y); row < Math.min(height, y + h); row++) {
      for (let col = Math.max(0, x); col < Math.min(width, x + w); col++) {
        if (mask[row * width + col]++) hits++
        else occupied++
      }
    }
    for (const other of view.buttons.slice(i + 1)) {
      const [a, b, c, d] = other.rect
      const dx = Math.min(x + w, a + c) - Math.max(a, x)
      const dy = Math.min(y + h, b + d) - Math.max(b, y)
      if (dx >= 2 && dy >= 2) overlaps.push([button.name, other.name, dx, dy])
    }
  }
  const size = view.viewport.join('x')
  assert.deepEqual(overlaps, view.overlapPairs)
  assert.equal(hits, view.hits)
  assert.equal(Number((occupied * 100 / mask.length).toFixed(1)), view.unionPercent)
  assert.equal(view.buttons.length, view.count)
  assert.equal(view.buttons.filter(({ rect }) => Math.min(rect[2], rect[3]) < 40).length, view.small)
  for (const input of ['camp', 'touch']) {
    const name = 'docs/original/' + input + '-' + size + '.jpg'
    assert.ok(statSync(name).size > 10000, name)
  }
  console.log(size, view.count, 'buttons,', view.unionPercent + '% area,', overlaps.length, 'overlaps')
}
for (const file of ['README.md', ...readdirSync('docs').filter(p => p.endsWith('.md')).map(p => 'docs/' + p)]) {
  for (const [, link] of read(file).matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^https?:|^#/.test(link)) continue
    assert.ok(existsSync(resolve(dirname(file), decodeURIComponent(link.split('#')[0]))), file + ' -> ' + link)
  }
}
