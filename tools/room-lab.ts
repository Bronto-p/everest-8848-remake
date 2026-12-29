import { Radio } from '../shared/radio.ts'
import { CACHES, countBits, lengthOf } from '../shared/route.ts'
import { rest, score } from '../shared/trek.ts'
import { errors } from '../shared/wire.ts'
import type { Mission } from '../shared/route.ts'
import type { Snapshot } from '../shared/wire.ts'

const el = (id: string) => document.getElementById(id)!
const button = (id: string) => el(id) as HTMLButtonElement
const log = (message: string) => {
  const item = document.createElement('li')
  const time = document.createElement('time')
  time.textContent = new Date().toTimeString().slice(0, 8)
  item.append(time, message)
  el('log').prepend(item)
  while (el('log').childElementCount > 7) el('log').lastElementChild?.remove()
}
const status = { offline: '未连接', joined: '已连接', connecting: '连接中', retrying: '正在重连', left: '已离开' }
const title = { forming: '等待队友', running: '进行中', done: '全队已结算' }
const outcome = { active: '行进', safe: '安全返回', failed: '未撤出', retreated: '中途返回' }
let auto = false, direction = 0, lastEvent = '', pending = ''
const radio = new Radio('ws://127.0.0.1:8787/expedition', event => {
  if (event.kind === 'status') {
    const label = status[event.status]
    el('radio').textContent = label
    log(label)
    if (event.status === 'left') {
      auto = false
      direction = 0
      pending = lastEvent = ''
      display(false)
    }
  } else if (event.kind === 'error') {
    log(event.reason === 'network' || event.reason === 'version' ? event.reason : errors[event.reason])
  } else render(event.frame)
})
function display(active: boolean) {
  for (const id of ['controls', 'details', 'people']) el(id).style.display = active ? '' : 'none'
  for (const id of ['cycle', 'leave']) button(id).disabled = !active
  el('setup').style.display = active ? 'none' : 'flex'
  for (const id of ['controls', 'details', 'people']) el(id).hidden = !active
}
function render(s: Snapshot) {
  display(true)
  const me = radio.me
  if (!me) return
  const own = me.body
  const playing = s.phase === 'running' && own.outcome === 'active'
  const recovery = s.course.mission === 'recovery'
  el('details').textContent = [s.code, recovery ? '回收撤离' : '结伴登顶', title[s.phase], '第 ' + s.tick + ' 次同步'].join('　')
  const rows = s.members.map(m => {
    const p = m.body
    const line = document.createElement('div')
    line.className = 'line'
    const entries = ['队员 ' + (m.slot + 1) + (m === me ? ' · 我' : '') + (!m.online ? ' · 离线' : ''),
      p.s.toFixed(1) + ' m', '饮水 ' + p.stock.water, '回收 ' + countBits(p.caches), outcome[p.outcome],
      p.outcome === 'safe' ? score(s.course, p) + ' 分' : Math.floor(p.time) + ' s']
    for (const [i, value] of entries.entries()) {
      const label = document.createElement(i ? 'span' : 'strong')
      label.textContent = value
      line.append(label)
    }
    const rail = document.createElement('div')
    rail.className = 'rail'
    if (recovery) CACHES.forEach((d, i) => {
      const dot = document.createElement('b')
      dot.style.left = (100 * d / lengthOf(s.course)) + '%'
      if (p.caches & (1 << i)) dot.className = 'active'
      rail.append(dot)
    })
    const dot = document.createElement('i')
    dot.style.left = (100 * p.s / lengthOf(s.course)) + '%'
    rail.append(dot)
    const row = document.createElement('div')
    row.append(line, rail)
    return row
  })
  el('people').replaceChildren(...rows)
  for (const id of ['move', 'stop', 'take', 'back', 'run', 'share']) button(id).disabled = !playing
  button('run').disabled = !playing || !recovery
  button('start').style.display = s.phase === 'forming' && !s.match && me.id === s.leader ? '' : 'none'
  const event = s.members.map(m => (m.slot + 1) + ' 号' + (m.online ? '在线' : '离线') + ' · 水 ' + m.body.stock.water +
    ' · 取回 ' + countBits(m.body.caches) + ' · ' + outcome[m.body.outcome]).join(' / ')
  if (lastEvent !== event) { lastEvent = event; log(event) }
  if (!playing) { auto = false; direction = 0; return }
  if (!auto) return
  if (!own.caches && own.s < CACHES[0] - 1) direction = 1
  else if (!own.caches) {
    direction = 0
    if (pending !== 'sample') { radio.send({ type: 'action', action: 'sample' }); pending = 'sample' }
  } else if (!own.returning) {
    direction = 0
    if (own.time >= own.heldUntil && pending !== 'turn') {
      radio.send({ type: 'action', action: 'turn' })
      pending = 'turn'
    }
  } else direction = -1
}
display(false)
for (const type of ['host', 'match'] as const) {
  button(type).onclick = () => radio.connect({ type, route: 'north', mission: (el('mission') as HTMLSelectElement).value as Mission })
}
button('join').onclick = () => radio.connect({ type: 'join', code: (el('code') as HTMLInputElement).value.toUpperCase() })
button('start').onclick = () => radio.send({ type: 'start' })
button('move').onclick = () => { auto = false; direction = 1 }
button('stop').onclick = () => { auto = false; direction = 0 }
button('take').onclick = () => radio.send({ type: 'action', action: 'sample' })
button('back').onclick = () => { auto = false; direction = -1; if (!radio.me?.body.returning) radio.send({ type: 'action', action: 'turn' }) }
button('run').onclick = () => { auto = true; pending = '' }
button('share').onclick = () => {
  const other = radio.latest?.members.find(m => m.id !== radio.id)
  if (other) radio.send({ type: 'assist', id: other.id })
}
button('cycle').onclick = () => { pending = ''; radio.reconnect() }
button('leave').onclick = () => radio.close()
setInterval(() => radio.input({ ...rest(), forward: direction, fast: true }), 80)
window.addEventListener('pagehide', () => radio.close())
