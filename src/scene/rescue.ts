import {
  AdditiveBlending, CanvasTexture, CircleGeometry, Color, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicMaterial,
  MeshPhysicalMaterial, MeshStandardMaterial, PlaneGeometry, RingGeometry, ShaderMaterial, SRGBColorSpace, Vector3, type BufferGeometry,
} from 'three'
import { dress, type Models } from './assets.ts'
import { ClimberRig } from './climber.ts'
import { Model, paint } from './model.ts'
import { randomSource, smooth } from './noise.ts'
import type { Air } from './sky.ts'

const tau = Math.PI * 2, steel = '#8f979c', coal = '#14171c'

function canvas(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  draw(c.getContext('2d')!)
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8
  return t
}
const lettering = (text: string, font: string, color: string, w = 512, h = 128) => canvas(w, h, x => {
  x.font = font; x.fillStyle = color; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, w / 2, h / 2 + 4)
})
/** Two flight displays: attitude and speed on the left, engine and map on the right. */
const displays = () => canvas(1024, 330, x => {
  x.fillStyle = '#05070a'; x.fillRect(0, 0, 1024, 330)
  const frame = (l: number) => { x.save(); x.beginPath(); x.roundRect(l, 14, 484, 302, 14); x.clip() }
  frame(14)
  x.translate(256, 170); x.rotate(-.05)
  x.fillStyle = '#2f7fc4'; x.fillRect(-400, -400, 800, 400); x.fillStyle = '#7a4a22'; x.fillRect(-400, 0, 800, 400)
  x.strokeStyle = '#f4f6f8'; x.lineWidth = 3; x.beginPath(); x.moveTo(-400, 0); x.lineTo(400, 0)
  for (const [y, w] of [[-60, 46], [-30, 26], [30, 26], [60, 46], [-90, 26], [90, 26]]) { x.moveTo(-w, y); x.lineTo(w, y) }
  x.stroke(); x.rotate(.05); x.translate(-256, -170)
  x.strokeStyle = '#ffc531'; x.lineWidth = 7; x.beginPath(); x.moveTo(176, 170); x.lineTo(226, 170); x.lineTo(240, 186); x.moveTo(336, 170); x.lineTo(286, 170); x.lineTo(272, 186); x.stroke()
  x.fillStyle = '#0a0d12d0'; x.fillRect(24, 40, 82, 250); x.fillRect(406, 40, 82, 250)
  x.font = '600 25px "DIN Alternate","Arial Narrow",sans-serif'; x.fillStyle = '#dfe6ea'; x.textAlign = 'center'
  for (let i = 0; i < 6; i++) { x.fillText(String(110 - i * 10), 65, 70 + i * 42); x.fillText(String(5500 - i * 100), 447, 70 + i * 42) }
  x.fillStyle = '#05070a'; x.fillRect(24, 148, 82, 44); x.fillRect(406, 148, 82, 44)
  x.fillStyle = '#63f0a4'; x.font = '700 31px "DIN Alternate","Arial Narrow",sans-serif'; x.fillText('84', 65, 181); x.fillText('5310', 447, 181)
  x.restore(); frame(526)
  x.fillStyle = '#0a1016'; x.fillRect(526, 14, 484, 302)
  ;['TQ', 'N1', 'T4', 'NR'].forEach((name, i) => {
    const cx = 590 + (i % 2) * 112, cy = 96 + Math.floor(i / 2) * 136, end = [.62, .78, .55, .84][i]
    x.lineWidth = 9; x.strokeStyle = '#26323c'; x.beginPath(); x.arc(cx, cy, 41, 2.3, 7.1); x.stroke()
    x.strokeStyle = i === 2 ? '#ffc531' : '#63f0a4'; x.beginPath(); x.arc(cx, cy, 41, 2.3, 2.3 + 4.8 * end); x.stroke()
    x.fillStyle = '#e6edf0'; x.font = '700 27px "DIN Alternate","Arial Narrow",sans-serif'; x.fillText(String([71, 96, 742, 100][i]), cx, cy + 10)
    x.fillStyle = '#8fa1ad'; x.font = '600 19px "DIN Alternate","Arial Narrow",sans-serif'; x.fillText(name, cx, cy + 45)
  })
  x.strokeStyle = '#3a6a5a'; x.lineWidth = 2
  for (let i = 0; i < 9; i++) { x.beginPath(); for (let a = 0; a < 6.4; a += .2) { const r = 14 + i * 15 + 9 * Math.sin(a * 3 + i * .7) + 6 * Math.sin(a * 5 - i); x.lineTo(886 + r * Math.cos(a), 150 + r * .8 * Math.sin(a)) } x.stroke() }
  x.strokeStyle = '#ff9a56'; x.lineWidth = 5; x.setLineDash([12, 8]); x.beginPath(); x.moveTo(812, 296); x.quadraticCurveTo(900, 230, 886, 150); x.stroke(); x.setLineDash([])
  x.fillStyle = '#ff9a56'; x.beginPath(); x.moveTo(886, 134); x.lineTo(898, 162); x.lineTo(874, 162); x.fill()
  x.restore()
})

/** A mountain rescue helicopter. Local forward is -Z; the skids touch the ground at y = -1.555. */
export class Aircraft {
  root = new Group()
  static readonly ground = 1.555
  private rotor = new Group()
  private tail = new Group()
  private blades: Mesh
  private fan: Mesh
  private discs: ShaderMaterial[] = []
  private left = new Group()
  private board!: Mesh
  private strobe: Mesh
  private beam: Mesh
  private pilots: ClimberRig[]
  private turned = 0

  constructor(models: Models) {
    const kit = models.helicopter
    const coat = dress(kit.hull.material, { anisotropy: 8 }); coat.side = DoubleSide
    // The cabin is lit by its own reading lamps: a little of its colour glows back.
    const lining = dress(kit.cabin.material, { anisotropy: 8 }); lining.emissive = new Color('#ffdcb0'); lining.emissiveMap = lining.map; lining.emissiveIntensity = .34
    const pane = new MeshPhysicalMaterial({ color: '#0d161c', roughness: .04, metalness: 0, transparent: true, opacity: .30, side: DoubleSide, depthWrite: false, envMapIntensity: 1.7 })
    const add = (to: Group, geometry: BufferGeometry, material: MeshStandardMaterial, shadow = true) => {
      const m = new Mesh(geometry, material); m.castShadow = shadow; m.receiveShadow = shadow; to.add(m)
      if (!shadow) m.renderOrder = 6
      return m
    }
    seam(kit.hull.geometry); seam(kit.cabin.geometry); seam(kit.glass.geometry)
    for (const sign of [-1, 1]) {
      const side = new Group(); side.scale.x = sign
      add(side, kit.hull.geometry, coat); add(side, kit.skid.geometry, coat); add(side, kit.cabin.geometry, lining)
      add(side, kit.glass.geometry, pane, false)
      const door = sign < 0 ? this.left : new Group()
      add(door, kit.door.geometry, coat); add(door, kit.door_glass.geometry, pane, false)
      side.add(door); this.root.add(side)
    }
    const sign = (map: CanvasTexture, w: number, h: number, at: [number, number, number], side: number, lean = 0) => {
      const m = new Mesh(new PlaneGeometry(w, h), new MeshStandardMaterial({ map, transparent: true, roughness: .4, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, depthWrite: false }))
      m.position.set(at[0] * side, at[1], at[2]); m.rotation.set(0, side * Math.PI / 2, 0); m.rotateX(-lean); this.root.add(m); return m
    }
    const name = lettering('雪线救援', '900 84px "PingFang SC","Noto Sans SC",sans-serif', '#1a1d22'), reg = lettering('B-8848', '700 96px "DIN Alternate","Arial Narrow",sans-serif', '#1a1d22')
    for (const side of [-1, 1]) { const board = sign(name, .72, .18, [.922, -.400, .06], side, -.62); if (side < 0) this.board = board; sign(reg, .92, .23, [.205, .36, 4.72], side, 0) }

    const screen = new Mesh(new PlaneGeometry(.86, .262), new MeshBasicMaterial({ map: displays(), toneMapped: false }))
    screen.position.set(0, -.10, -1.872); screen.rotation.x = -.10; this.root.add(screen)

    // Three composite blades on a star hub.
    const hub = new Model(), blade = new Model(), metal = paint(.42, .55)
    hub.rod([0, -.10, 0], [0, .10, 0], .115, coal, .10, 20); hub.oval([0, .12, 0], [.10, .045, .10], '#b0b7ba')
    for (let i = 0; i < 3; i++) {
      const a = tau * i / 3, s = Math.sin(a), c = Math.cos(a), out = (r: number, y = 0, w = 0): [number, number, number] => [s * r + c * w, y, c * r - s * w]
      hub.rod(out(.05), out(.62), .062, steel, .050, 12); hub.box(out(.40), [.17, .07, .20], coal, .02, [0, a, 0]); hub.rod(out(.62, 0, -.05), out(.62, 0, .05), .05, '#c5cacc', .05, 10)
      hub.tube([[s * .17 + c * .11, -.24, c * .17 - s * .11], out(.34, -.05, .12)], .013, steel, 6, 6)
      for (let n = 0; n < 9; n++) {
        const r = .64 + n * .545, tip = n === 8
        blade.box(out(r + .272, .012 * (r * .32) ** 2, -.045), [n ? .32 : .22, .026, .548], tip ? '#e8a11c' : n === 7 ? '#e7e4da' : '#1e2227', .006, [0, a, .10 - .012 * n])
      }
    }
    this.blades = blade.mesh(metal); this.blades.castShadow = true
    const mast = hub.mesh(metal); mast.castShadow = true
    this.rotor.position.y = 1.90
    this.rotor.add(mast, this.blades, this.disc(.6, 5.53, 3))
    this.root.add(this.rotor)
    const fan = new Model()
    fan.rod([-.05, 0, 0], [.12, 0, 0], .055, steel, .045, 12)
    for (const s of [-1, 1]) { fan.box([.09, s * .50, 0], [.022, .84, .15], '#1e2227', .006, [0, .16 * s, 0]); fan.box([.09, s * .86, 0], [.024, .12, .152], '#c22a16', .006, [0, .16 * s, 0]) }
    this.fan = fan.mesh(metal); const whirl = this.disc(.10, .93, 2); whirl.rotation.set(0, Math.PI / 2, 0); whirl.position.x = .09
    this.tail.add(this.fan, whirl); this.tail.position.set(.21, .62, 6.76); this.root.add(this.tail)

    const glow = (r: number, color: string) => new Mesh(new CircleGeometry(r, 24), new ShaderMaterial({
      uniforms: { tint: { value: new Color(color) }, power: { value: 1 } }, transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: `varying vec2 at; void main(){ at=position.xy/${r.toFixed(3)}; vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.); p.xy+=position.xy; p.z+=.25; gl_Position=projectionMatrix*p; }`,
      fragmentShader: `uniform vec3 tint; uniform float power; varying vec2 at; void main(){ float d=length(at), s=pow(max(0.,1.-abs(at.y)*9.),3.)*max(0.,1.-abs(at.x)); gl_FragColor=vec4(tint*power*(pow(max(0.,1.-d),3.)+1.6*smoothstep(.13,.05,d)+s*.35),1.); }`,
    }))
    this.beam = glow(.95, '#ffe9c4'); this.beam.position.set(0, -.74, -2.0)
    this.strobe = glow(.45, '#ff3a1c'); this.strobe.position.set(0, 1.30, 1.05)
    this.root.add(this.beam, this.strobe)

    this.pilots = [-1, 1].map((side, i) => {
      const rig = new ClimberRig(models, i ? 7 : 2)
      rig.sit(); rig.root.scale.setScalar(.84); rig.root.position.set(side * .43, -.19, -1.02); this.root.add(rig.root)
      return rig
    })
  }
  private disc(inner: number, outer: number, blades: number) {
    const material = new ShaderMaterial({
      uniforms: { turn: { value: 0 }, speed: { value: 1 } }, transparent: true, depthWrite: false, side: DoubleSide,
      vertexShader: 'varying vec2 at; void main(){ at=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform float turn,speed; varying vec2 at;
        void main(){ float r=length(at)/${outer.toFixed(2)}, a=atan(at.y,at.x)+turn;
          float streak=pow(.5+.5*cos(a*${blades}.),7.), tip=smoothstep(.955,.965,r)*smoothstep(1.,.985,r);
          float veil=(.055+.30*streak)*smoothstep(.06,.2,r)*(1.-.35*r);
          gl_FragColor=vec4(mix(vec3(.035,.04,.048),vec3(.86,.55,.14),tip*.8),speed*(veil+tip*(.02+.14*streak))); }`,
    })
    this.discs.push(material)
    const mesh = new Mesh(new RingGeometry(inner, outer, 72, 1), material); mesh.rotation.x = -Math.PI / 2; mesh.renderOrder = 7
    return mesh
  }
  /** rpm 1 is flight speed; below about .3 the blades can be told apart. door 0 is shut, 1 slid right back. */
  run(time: number, dt: number, rpm: number, door: number, light: number) {
    this.turned += dt * 38 * rpm
    this.rotor.rotation.y = -this.turned; this.tail.rotation.x = this.turned * 4.7
    const solid = 1 - smooth(.28, .55, rpm)
    this.blades.visible = this.fan.visible = solid > 0
    // At speed a camera sees slow, drifting ghosts of the blades.
    this.discs[0].uniforms.turn.value = -this.turned + time * 5.2; this.discs[1].uniforms.turn.value = this.turned * 4.7 - time * 9
    for (const d of this.discs) d.uniforms.speed.value = smooth(.18, .7, rpm)
    this.left.position.set(.055 * smooth(0, .12, door), 0, 1.13 * smooth(.08, 1, door))
    this.board.position.set(-.922 - this.left.position.x, -.400, .06 + this.left.position.z)
    ;(this.strobe.material as ShaderMaterial).uniforms.power.value = 1.8 * Math.pow(Math.max(0, Math.sin(time * 5.4)), 18)
    ;(this.beam.material as ShaderMaterial).uniforms.power.value = light
    this.pilots.forEach((p, i) => p.sit(Math.sin(time * .7 + i * 2) * .22, Math.sin(time * 1.3 + i) * .03))
  }
  seen(inside: boolean) { this.beam.visible = this.strobe.visible = !inside }
}
/** The mirrored halves meet at x = 0; their normals must agree there or the join shows. */
function seam(g: BufferGeometry) {
  if (g.userData.joined) return
  const p = g.getAttribute('position'), n = g.getAttribute('normal')
  for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < .0012) { const y = n.getY(i), z = n.getZ(i), l = Math.hypot(y, z) || 1; n.setXYZ(i, 0, y / l, z / l) }
  n.needsUpdate = true; g.userData.joined = true
}

/** Snow driven outward along the ground by the rotor. */
export class Downwash {
  mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>
  constructor(air: Air, count = 170) {
    const quad = new PlaneGeometry(1, 1), g = new InstancedBufferGeometry(), r = randomSource(4418)
    g.index = quad.index; g.setAttribute('position', quad.getAttribute('position')); g.setAttribute('uv', quad.getAttribute('uv'))
    g.setAttribute('seed', new InstancedBufferAttribute(new Float32Array(Array.from({ length: count * 4 }, () => r())), 4))
    g.instanceCount = count
    this.mesh = new Mesh(g, new ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { ...air, centre: { value: new Vector3() }, tilt: { value: new Vector3() }, power: { value: 0 }, tick: { value: 0 } },
      vertexShader: `
        attribute vec4 seed; uniform vec3 centre, tilt; uniform float power, tick;
        varying vec2 at; varying float alpha, high; varying vec4 id;
        void main(){
          float life=fract(tick*(.20+.16*seed.y)+seed.x), a=seed.z*6.2832+life*.55;
          float r=1.6+pow(life,.62)*(9.+9.*seed.w);
          vec3 p=centre+vec3(cos(a)*r,0.,sin(a)*r);
          p.y+=dot(tilt.xz,p.xz-centre.xz);
          float size=mix(1.3,5.6,life)*(.65+.7*seed.y);
          float lift=.12+size*.20+life*life*(.4+2.2*seed.w);
          p.y+=lift; at=uv; id=seed; high=lift;
          vec4 v=viewMatrix*vec4(p,1.);
          v.xy+=position.xy*vec2(size*1.45,size*.80);
          alpha=power*smoothstep(0.,.10,life)*pow(1.-life,1.25)*smoothstep(1.2,4.5,-v.z);
          gl_Position=projectionMatrix*v;
        }`,
      fragmentShader: `
        uniform sampler2D cloud; uniform vec3 sun; uniform float warmth, lightLevel, tick;
        varying vec2 at; varying float alpha, high; varying vec4 id;
        float puff(vec2 u){ return texture2D(cloud,u*.23+id.xy*7.+tick*.02).r*.62+texture2D(cloud,u*.71+id.zw*5.-tick*.05).r*.38; }
        void main(){
          vec2 c=at*2.-1.; float n=puff(at), edge=1.-smoothstep(.15,1.,length(c)+(.5-n)*.9);
          float d=edge*smoothstep(.22,.66,n)*(1.-smoothstep(.5,.98,length(c)));
          float lit=clamp(.55+(n-puff(at+vec2(.10,-.12)))*3.4+c.y*.22,0.,1.);
          vec3 tint=mix(vec3(.47,.55,.70),mix(vec3(1.10,1.02,.94),vec3(1.28,.94,.68),warmth),lit)*lightLevel;
          gl_FragColor=vec4(tint,d*alpha*.62*smoothstep(0.,.22,at.y));
        }`,
    }))
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.visible = false
  }
  update(time: number, power: number, centre: Vector3, slope: Vector3) {
    const u = this.mesh.material.uniforms
    this.mesh.visible = power > .01
    u.tick.value = time; u.power.value = power; u.centre.value.copy(centre); u.tilt.value.copy(slope)
  }
}
