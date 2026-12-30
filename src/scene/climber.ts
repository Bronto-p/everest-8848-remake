import { Color, Group, Mesh, type MeshStandardMaterial, type Object3D, type Vector3 } from 'three'
import { clamp } from '../../shared/route.ts'
import { suits } from './alpine-kit.ts'
import { dress, type Models, type Part } from './assets.ts'

export interface Pose {
  phase: number
  stride: number
  lean: number
  incline: number
  low: number
  rope: number
  time: number
}
const packs = ['#ffffff', '#ff9a62', '#c8ff9a', '#ffd36a']

export class ClimberRig {
  root = new Group()
  private hips = new Group()
  private coat: Mesh
  private hood: Mesh
  private pack: Mesh
  private arms: { sleeve: Object3D; fore: Object3D; hand: Group; tool: Mesh }[]
  private legs: { upper: Object3D; shin: Object3D; foot: Object3D }[]

  constructor(models: Models, colorIndex = 0) {
    const kit = models.climber, cloth = dress(kit.torso.material, { tint: suits[colorIndex % suits.length] })
    const mesh = (part: Part, material: MeshStandardMaterial = cloth) => new Mesh(part.geometry, material)
    this.coat = mesh(kit.torso)
    this.hood = mesh(kit.head)
    this.hood.position.set(0, .752, -.030)
    const bag = cloth.clone(); bag.onBeforeCompile = cloth.onBeforeCompile; bag.customProgramCacheKey = cloth.customProgramCacheKey
    bag.color = new Color(packs[colorIndex % packs.length])
    this.pack = mesh(kit.pack, bag)
    this.pack.position.set(0, .02, .015)
    this.coat.add(this.hood, this.pack)
    this.arms = [-1, 1].map(sign => {
      // Mirrored through a parent group so the left side reuses the same sculpt.
      const side = new Group(); side.scale.x = sign
      const sleeve = new Group(), fore = new Group(), hand = new Group()
      sleeve.position.set(.232, .520, -.012)
      sleeve.add(mesh(kit.upper_arm), fore)
      fore.position.y = -.302
      fore.add(mesh(kit.forearm), hand)
      hand.position.set(0, -.345, 0)
      const grip = new Group(); grip.add(mesh(kit.hand))
      grip.position.set(-.066, -.030, -.074)
      const kind = sign > 0 ? models.tools.ice_axe : models.tools.pole
      const tool = mesh(kind, dress(kind.material))
      if (sign > 0) tool.rotation.y = Math.PI
      grip.add(tool)
      hand.add(grip)
      side.add(sleeve)
      this.coat.add(side)
      return { sleeve, fore, hand, tool }
    })
    this.legs = [-1, 1].map(sign => {
      const side = new Group(); side.scale.x = sign
      const upper = new Group(), shin = new Group()
      upper.position.set(.108, 0, 0)
      upper.add(mesh(kit.thigh), shin)
      shin.position.y = -.409
      shin.add(mesh(kit.shin))
      side.add(upper)
      this.hips.add(side)
      return { upper, shin, foot: shin }
    })
    this.hips.add(this.coat)
    this.root.add(this.hips)
    this.root.traverse(o => { if (o instanceof Mesh) { o.castShadow = true; o.receiveShadow = true } })
    this.pose({ phase: 0, stride: 0, lean: 0, incline: 0, low: 0, rope: 0, time: 0 })
  }
  outfit(gear: { goggles: boolean; air: boolean; pack: boolean; axe: boolean; spikes: boolean }) {
    this.pack.visible = gear.pack
    this.arms[1].tool.visible = gear.axe
  }
  ropeExit(point: Vector3) {
    this.arms[1].hand.getWorldPosition(point)
  }
  /** Strapped into a seat, hands on the controls. The root is the seat pan. */
  sit(look = 0, nod = 0) {
    this.pack.visible = false
    this.seated(look, nod, 1.40, -.40)
  }
  private seated(look: number, nod: number, thigh: number, shinBend: number) {
    this.hips.position.set(0, 0, 0); this.hips.rotation.set(0, 0, 0)
    this.coat.rotation.set(.10, 0, 0); this.hood.rotation.set(-.12 + nod, look, 0)
    this.arms.forEach(({ sleeve, fore, hand, tool }) => { tool.visible = false; sleeve.rotation.set(.42 + nod, 0, .12); fore.rotation.set(.95, 0, -.16); hand.rotation.set(-.2, 0, 0) })
    this.legs.forEach(({ upper, shin }) => { upper.rotation.set(thigh, 0, .10); shin.rotation.x = shinBend })
  }
  /** From perched on a door sill (0) to standing (1); tucked draws the legs up inside. The root is the seat at 0 and the feet at 1. */
  rise(w: number, tucked: number, look: number, stand: Pose) {
    const joints: Object3D[] = [this.hips, this.coat, this.hood, ...this.arms.flatMap(a => [a.sleeve, a.fore, a.hand]), ...this.legs.flatMap(l => [l.upper, l.shin])]
    this.seated(look, 0, 1.45 + .12 * tucked, -1.30 + 1.12 * tucked)
    this.coat.rotation.x = -.34 + .30 * tucked
    const from = joints.map(j => j.quaternion.clone()), low = this.hips.position.clone()
    this.pose(stand)
    joints.forEach((j, i) => j.quaternion.slerpQuaternions(from[i], j.quaternion.clone(), w))
    this.hips.position.lerpVectors(low, this.hips.position.clone(), w)
    this.arms.forEach(a => { a.tool.visible = w > .5 })
  }
  pose({ phase, stride, lean, incline, low, rope, time }: Pose) {
    const roll = Math.sin(phase) * stride
    const lift = Math.abs(Math.sin(phase)) * stride
    const hip = .985 - low * .235 - stride * .054 + lift * .032
    this.hips.position.set(.024 * roll, hip, .085 * low)
    this.hips.rotation.y = roll * .087
    const bend = .07 + .11 * stride + .37 * low + Math.max(-.06, incline * .22)
    this.coat.rotation.set(-bend + Math.sin(time * 2) * .009, -roll * .22, -lean * .14 - roll * .024)
    this.hood.rotation.set(bend * .56 + incline * .39, roll * .163 + Math.sin(time * .41) * .05, lean * .11)
    this.pack.rotation.x = Math.cos(phase * 2) * stride * .012
    this.arms.forEach(({ sleeve, fore, hand, tool }, i) => {
      const sign = i ? 1 : -1
      const swing = -.41 * sign * roll
      const raise = -.05 + swing + bend * .8 + rope * (i ? .67 : .18), bendElbow = .92 - swing * .3 + rope * (i ? .54 : .23) + low * .26
      sleeve.rotation.set(raise, 0, .17 + sign * lean * .06)
      fore.rotation.set(bendElbow, 0, -.12)
      // Keep the shaft near vertical whatever the elbow does.
      hand.rotation.set(-raise - bendElbow + bend + (i ? -.10 : .16) + swing * .5, 0, -.05)
      if (i && rope > .5) tool.visible = false
    })
    this.legs.forEach(({ upper, shin }, i) => {
      const a = phase + i * Math.PI
      const reach = Math.cos(a) * stride * .275 - .030 + low * .081 + (stride < .1 ? (i ? .05 : -.05) * (1 - stride * 10) : 0)
      const raised = Math.max(0, Math.sin(a)) * stride * .167
      const ankle = .175 + raised + reach * clamp(Math.tan(incline), -.6, .61)
      const dy = Math.max(.17, hip - ankle)
      const length = clamp(Math.hypot(reach, dy), .23, .8206)
      const flex = Math.acos(clamp((.409 * .409 + .412 * .412 - length * length) / (2 * .409 * .412), -1, 1)) - Math.PI
      upper.rotation.set(Math.atan2(reach, dy) - flex * .5, 0, .047)
      shin.rotation.x = flex
    })
  }
}
