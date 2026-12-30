import {
  CanvasTexture, Color, DoubleSide, Euler, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry,
  Quaternion, SRGBColorSpace, Vector3, type BufferGeometry, type Material,
} from 'three'
import { dress, type Models } from './assets.ts'
import { ClimberRig } from './climber.ts'
import { Model, rawGeometry, type P } from './model.ts'
import { Ground } from './ground.ts'
import { randomSource } from './noise.ts'

const accent = '#f47925', black = '#232c37', alloy = '#9ba8ac'
const flagColors = ['#b32622', '#097f86', '#e8ac1b', '#f6f0dd', '#26518d']
const tau = Math.PI * 2
const rad = Math.PI / 180

export function instrument() {
  const k = new Model()
  for(let i=0;i<3;i++) {
    const a=tau*i/3
    k.rod([.87*Math.sin(a),-.27,.87*Math.cos(a)],[0,1.3,0],.035,alloy)
    k.rod([Math.sin(a)*.47,.42,Math.cos(a)*.47],[0,.79,0],.016,black)
  }
  k.rod([0,0,0],[0,3.9,0],.046,alloy,.023)
  k.box([0,1.18,0],[.39,.43,.29],accent,.034)
  k.box([0,1.2,.156],[.29,.18,.02],black,.006)
  k.box([0,1.26,.174],[.22,.028,.015],'#b3eadf')
  for(let j=0;j<5;j++) k.rod([0,1.52+.044*j,0],[0,1.549+.044*j,0],.135,'#faf8ea')
  k.box([0,2.08,.28],[.91,.54,.05],alloy,0,[-.68,0,0])
  for(let x=0;x<6;x++)for(let y=0;y<4;y++) {
    const d = (y-1.5)*.128
    k.box([(x-2.5)*.144,2.102+d*.78,.307-d*.63],[.138,.12,.02],'#23376c',0,[-.68,0,0])
  }
  k.tube([[-.35,2,.28],[-.36,1.75,.21],[-.21,1.55,.05],[0,1.30,.08]],.016,black)
  k.rod([-.36,3,0],[.36,3,0],.019,black)
  k.rod([0,3.6,0],[0,3.9,0],.033,accent)
  for(let i=0;i<3;i++) {
    const a=tau*i/3, x=Math.sin(a)*.31, z=Math.cos(a)*.31
    k.rod([0,3.8,0],[x,3.8,z],.014,black)
    k.oval([x,3.8,z],[.077,.071,.074],black)
  }
  return k.build()
}
export function pennants(k: Model, a: P, b: P, count: number, droop = .45, size = .43) {
  function point(t: number): P {
    return [a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t - droop * Math.sin(Math.PI*t),a[2]+(b[2]-a[2])*t]
  }
  k.tube([a,point(.4),point(.72),b],.008,'#574842',14,4)
  for (let i=0;i<count;i++) {
    const start=(i+.1)/count
    const end=(i+.84)/count
    const u=point(start),v=point(end)
    const verts:number[]=[],faces:number[]=[]
    for (let row=0;row<=4;row++) for(let col=0;col<=4;col++) {
      const s=row/4,t=col/4, wobble=.065*Math.sin(5*s+6*t+i*9)*s
      verts.push(u[0]+(v[0]-u[0])*t+.07*s+wobble,u[1]+(v[1]-u[1])*t-s*size+wobble*.55,u[2]+(v[2]-u[2])*t+.26*s+wobble)
      const p=row*5+col
      if (row<4&&col<4)faces.push(p,p+1,p+5,p+1,p+6,p+5)
    }
    k.add(rawGeometry(verts,faces),flagColors[i%5])
  }
}

export function signBoard(text: string, sub: string) {
  const c = document.createElement('canvas')
  c.width = 640; c.height = 206
  const ctx=c.getContext('2d')!
  ctx.fillStyle='#1e303e';ctx.fillRect(0,0,640,206)
  ctx.fillStyle='#f19743';ctx.fillRect(0,0,14,206)
  ctx.fillStyle='#f5f2e4';ctx.textAlign='center'
  ctx.font='bold 70px "PingFang SC", sans-serif';ctx.fillText(text,325,91)
  ctx.fillStyle='#f4bd72';ctx.font='bold 49px "DIN Alternate", sans-serif';ctx.fillText(sub,325,170)
  const texture=new CanvasTexture(c)
  texture.colorSpace=SRGBColorSpace
  texture.anisotropy=4
  const sign=new Mesh(new PlaneGeometry(1.62,.52),new MeshStandardMaterial({map:texture,roughness:.6}))
  const reverse=new Mesh(sign.geometry,sign.material)
  reverse.rotation.y=Math.PI
  reverse.position.z=-.29
  sign.add(reverse)
  return sign
}

/** One tent as a mesh. The fly is dyed; skirt, poles and settled snow keep their own colour. */
export function tent(models: Models, dye: string, snow = 0) {
  const m = new Mesh(models.camp.tent.geometry, dress(models.camp.tent.material, { tint: dye, snow }))
  m.castShadow = m.receiveShadow = true
  return m
}
/** Lung-ta in their traditional order, moved by a travelling wave in the vertex shader. */
export class Flags {
  mesh: InstancedMesh
  private wind = { value: 0 }
  private gust = { value: 1 }
  constructor(lines: { from: Vector3; to: Vector3; count: number; droop: number; size: number }[]) {
    const order = ['#1f4fa8', '#e9e6dc', '#c3271f', '#1d7a43', '#e8b423']
    const total = lines.reduce((n, l) => n + l.count, 0)
    const cloth = new PlaneGeometry(1, 1, 7, 6); cloth.translate(0, -.5, 0)
    const material = new MeshStandardMaterial({ map: print(), roughness: .86, side: DoubleSide, transparent: false, alphaTest: .5 })
    material.onBeforeCompile = shader => {
      shader.uniforms.flagTime = this.wind; shader.uniforms.flagGust = this.gust
      shader.vertexShader = 'uniform float flagTime,flagGust;\n' + shader.vertexShader
        .replace('#include <beginnormal_vertex>', `
          float hang=-position.y; float seed=instanceMatrix[3].x*1.7+instanceMatrix[3].z*.9;
          float w1=flagTime*(3.1+flagGust)+seed+position.x*2.4-hang*3.2, w2=flagTime*7.3+seed*1.9+position.x*6.-hang*4.5;
          float amp=hang*(.16+.20*flagGust);
          vec3 objectNormal=normalize(vec3(-amp*2.4*cos(w1)-.05*6.*hang*cos(w2),0.,1.));`)
        .replace('#include <begin_vertex>', `vec3 transformed=position;
          transformed.z+=amp*sin(w1)+hang*.05*sin(w2)+hang*hang*(.10+.42*flagGust);
          transformed.y+=hang*hang*(.05+.26*flagGust)*(.8+.2*sin(w1*.5)); transformed.x+=hang*.05*sin(w1*.7);`)
    }
    this.mesh = new InstancedMesh(cloth, material, total)
    const m = new Matrix4(), q = new Quaternion(), scale = new Vector3(), at = new Vector3(), next = new Vector3()
    let i = 0
    for (const { from, to, count, droop, size } of lines) {
      const spot = (t: number, out: Vector3) => { out.lerpVectors(from, to, t); out.y -= droop * 4 * t * (1 - t); return out }
      for (let n = 0; n < count; n++, i++) {
        const t = (n + .5) / count
        spot(t, at); spot(t + .01, next)
        const heading = Math.atan2(-(next.z - at.z), next.x - at.x), slope = Math.atan2(next.y - at.y, Math.hypot(next.x - at.x, next.z - at.z))
        q.setFromEuler(new Euler(0, heading, slope, 'YZX'))
        this.mesh.setMatrixAt(i, m.compose(at, q, scale.set(size * .98, size, size)))
        this.mesh.setColorAt(i, new Color(order[n % 5]))
      }
    }
    this.mesh.castShadow = this.mesh.receiveShadow = true
    this.mesh.computeBoundingSphere()
    this.mesh.boundingSphere!.radius += 1
  }
  update(time: number, gust: number) { this.wind.value = time; this.gust.value = gust }
}
function print() {
  const c = document.createElement('canvas'); c.width = c.height = 128
  const x = c.getContext('2d')!, r = randomSource(91)
  x.fillStyle = '#fff'; x.fillRect(0, 0, 128, 128)
  x.fillStyle = 'rgba(20,16,30,.42)'
  for (let row = 0; row < 11; row++) for (let col = 0; col < 24; col++) {
    if (row > 2 && row < 8 && col > 7 && col < 16) continue
    if (r() > .18) x.fillRect(9 + col * 4.6, 13 + row * 9.4, 1.4 + r() * 2.4, 4 + r() * 2.4)
  }
  x.lineWidth = 2; x.strokeStyle = 'rgba(20,16,30,.42)'; x.strokeRect(5, 8, 118, 112)
  x.beginPath(); x.arc(64, 62, 17, 0, 7); x.moveTo(50, 74); x.quadraticCurveTo(64, 34, 78, 74); x.moveTo(52, 58); x.lineTo(76, 58); x.stroke()
  // Frayed hem.
  for (let i = 0; i < 128; i += 2) x.clearRect(i, 128 - r() ** 3 * 13, 2, 14)
  for (let i = 0; i < 128; i += 3) { x.clearRect(0, i, r() ** 4 * 5, 3); x.clearRect(128 - r() ** 4 * 5, i, 5, 3) }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4
  return t
}
export const line = (k: Model, a: Vector3, b: Vector3, droop: number, r = .009) => {
  k.tube(Array.from({ length: 9 }, (_, i): P => {
    const t = i / 8
    return [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - droop * 4 * t * (1 - t), a.z + (b.z - a.z) * t]
  }), r, '#6d5a4a', 22, 5)
}
function plaque() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 384
  const x = c.getContext('2d')!
  x.fillStyle = '#9c1f17'; x.fillRect(0, 0, 512, 384)
  x.strokeStyle = '#e8c06a'; x.lineWidth = 9; x.strokeRect(20, 20, 472, 344); x.lineWidth = 2; x.strokeRect(34, 34, 444, 316)
  x.fillStyle = '#f0cf80'; x.textAlign = 'center'
  x.font = '700 74px "Songti SC","STSong","Noto Serif SC",serif'; x.fillText('珠峰大本营', 256, 138)
  x.font = '700 92px "DIN Alternate","Arial Narrow",sans-serif'; x.fillText('5200 m', 256, 244)
  x.font = '500 28px "PingFang SC","Noto Sans SC",sans-serif'; x.fillText('中国 · 绒布冰川', 256, 312)
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8
  return new Mesh(new PlaneGeometry(.86, .645), new MeshStandardMaterial({ map: t, roughness: .42, metalness: .25 }))
}
export function baseCamp(g: Ground, models: Models, material: Material) {
  const group = new Group()
  const add = (geometry: BufferGeometry, coat: Material, list: [number, number, number, number, number?][]) => {
    // x, distance, turn in degrees, scale, sink
    const m = new InstancedMesh(geometry, coat, list.length), matrix = new Matrix4(), q = new Quaternion()
    list.forEach(([x, s, spin, scale, sink = 0], i) => {
      const at = g.position(s, x, -sink), dx = g.position(s, x + 1).sub(g.position(s, x - 1)).normalize(), ds = g.position(s + 1, x).sub(g.position(s - 1, x)).normalize()
      const up = dx.cross(ds).normalize(); if (up.y < 0) up.negate()
      q.setFromUnitVectors(new Vector3(0, 1, 0), up.lerp(new Vector3(0, 1, 0), .5).normalize()).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), spin * rad))
      m.setMatrixAt(i, matrix.compose(at, q, new Vector3(scale, scale, scale)))
    })
    m.castShadow = m.receiveShadow = true
    m.computeBoundingSphere()
    group.add(m)
    return m
  }
  const { camp, rocks } = models
  const fly = (dye: string) => dress(camp.tent.material, { tint: dye })
  add(camp.tent.geometry, fly('#c8280e'), [[-5.6, 12.4, 38, 1.06], [6.1, 5.2, -62, 1.12], [10.6, 20, -34, 1], [-14.5, 9, 52, 1], [-8.5, 27, 20, .9]])
  add(camp.tent.geometry, fly('#dc8a08'), [[4.6, 12.6, -30, .98], [6.9, 15.8, -48, .92], [-9.8, 17.5, 40, 1], [14.5, 11, -70, .95], [-6.8, 2.2, 66, 1.05]])
  add(camp.tent.geometry, fly('#1f5f9c'), [[-13, 23, 30, .9], [15.5, 27, -20, .95]])
  const box = (dye: string) => dress(camp.case.material, { tint: dye, snow: .55 })
  add(camp.case.geometry, box('#b5380f'), [[-3.6, 7.6, 22, 1], [3.9, 7.4, -31, 1], [-3.2, 15.2, 71, .95], [7.7, 9.6, 12, 1.05]])
  add(camp.case.geometry, box('#5f7350'), [[-4.4, 8.1, -12, 1.12], [4.6, 8.3, 8, 1.1], [3.3, 16.4, -50, 1], [-7.2, 9.2, 34, 1]])
  add(camp.case.geometry, box('#d08c12'), [[-3.9, 8.9, 49, .9], [5.5, 9.4, -22, .92]])
  const stack = add(camp.case.geometry, box('#b5380f'), [[4.5, 8.3, 20, .88, -.505], [-4.3, 8.1, 2, .9, -.505]]); stack.name = 'stacked'
  add(camp.oxygen.geometry, dress(camp.oxygen.material), [[-2.9, 9.4, 14, 1], [6.3, 10.6, -40, 1], [-6.4, 7.6, 80, 1]])
  add(camp.cairn.geometry, dress(camp.cairn.material), [[-3.35, 19.2, 0, 1.15, .04], [3.9, 24, 60, .9, .04]])
  // Hero boulders frame the valley on both sides, stacked the way a moraine leaves them.
  const coat = dress(rocks.boulder_a.material, { snow: .95, anisotropy: 8 })
  add(rocks.boulder_a.geometry, coat, [[-10.8, 8.6, 200, 2.9, -.9], [11.6, 17.5, 20, 3.1, -1], [8.6, 24, 130, 2, -.6], [-17, 15, 100, 3.6, -1.4], [19, 9, 60, 3.4, -1.2]])
  add(rocks.boulder_b.geometry, coat, [[9.2, 12.4, 65, 2.1, -.45], [14.4, 14.6, 300, 2.7, -.8], [-12, 13.4, 10, 2.2, -.5], [-8.8, 21.5, 160, 1.7, -.4]])
  add(rocks.boulder_c.geometry, coat, [[12.9, 21, 110, 2.6, -1.4], [-14.2, 19, 35, 2.7, -1.4], [17.5, 18, 250, 3.1, -1.8]])
  add(rocks.slab_a.geometry, coat, [[8.4, 10.1, 160, 1.35, -.2], [11, 14.2, 200, 1.9, -1.8], [-8.3, 9.4, 75, 1.4, -.25], [-11.2, 10.5, 40, 1.9, -2.4]])
  add(rocks.stone_a.geometry, coat, [[7.3, 13.2, 10, .75, -.1], [-6.9, 14.7, 80, .7, -.1], [9.8, 8.4, 40, .8, -.15], [-9.3, 6.7, 150, .85, -.15], [6.4, 19.6, 70, .55, -.08], [-2.7, 22.7, 20, .42, -.05]])

  const kit = new Model()
  kit.add(instrument(), 0xffffff, g.position(13.4, 2.75).toArray(), [0, -.51, 0], [.86, .86, .86])
  const pole = (s: number, x: number, h: number) => {
    const p = g.position(s, x)
    kit.rod([p.x, p.y - .5, p.z], [p.x + .04, p.y + h, p.z], .042, '#4a3a2e', .03, 9)
    for (const t of [.22, .55, .9]) kit.rod([p.x, p.y + h * t, p.z], [p.x, p.y + h * t + .07, p.z], .046, '#2a2320', .046, 9)
    return new Vector3(p.x + .04, p.y + h - .03, p.z)
  }
  const left = pole(13.4, -3.9, 3.5), right = pole(14, 4, 3.6), far = pole(26, -7.6, 3.6), wing = pole(8, 9.8, 4.6)
  const spans = [{ from: left, to: right, count: 11, droop: .42, size: .60 }, { from: right, to: wing, count: 11, droop: .5, size: .60 }, { from: left, to: far, count: 13, droop: .5, size: .54 }]
  for (const s of spans) line(kit, s.from, s.to, s.droop)
  for (const [a, dx, dz] of [[left, -1.7, .8], [left, .4, 1.9], [right, 1.6, .9], [right, -.3, 1.9]] as const) line(kit, a, new Vector3(a.x + dx, g.terrain(a.x + dx, -(a.z + dz)), a.z + dz), 0, .006)
  const gear = kit.mesh(material)
  gear.castShadow = gear.receiveShadow = true
  const flags = new Flags(spans)
  const stone = new Mesh(camp.monument.geometry, dress(camp.monument.material)), spot = g.position(18.6, -1.95, -.05)
  stone.position.copy(spot); stone.rotation.y = .10; stone.castShadow = stone.receiveShadow = true
  const plate = plaque(); plate.position.set(0, 1.72, .195); stone.add(plate)
  // Two of the team sort themselves out by the trail while the climber takes in the mountain.
  const crew = new Group()
  const mates = ([[-1.75, 5.1, 2.5, 3], [1.35, 6.3, -2.2, 1]] as const).map(([x, s, turn, coat], i) => {
    const rig = new ClimberRig(models, coat)
    rig.root.position.copy(g.position(s, x)); rig.root.rotation.y = turn
    rig.root.userData.turn = turn
    crew.add(rig.root)
    return (time: number) => {
      rig.root.rotation.y = turn + Math.sin(time * .23 + i * 2) * .16
      rig.pose({ phase: 0, stride: 0, lean: Math.sin(time * .5 + i) * .25, incline: .02, low: .05 + .04 * Math.sin(time * .37 + i * 3), rope: 0, time: time + i * 7 })
    }
  })
  group.userData.crew = crew
  group.add(gear, flags.mesh, stone, crew)
  group.userData.wind = (time: number, gust: number) => { flags.update(time, gust); if (crew.visible) mates.forEach(m => m(time)) }
  return group
}
