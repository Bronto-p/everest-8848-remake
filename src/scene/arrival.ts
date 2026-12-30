import { Group, Vector3, type PerspectiveCamera, type Quaternion } from 'three'
import type { Models } from './assets.ts'
import type { ClimberRig } from './climber.ts'
import type { Ground } from './ground.ts'
import { mix, smooth } from './noise.ts'
import { CUTS, shotAt } from './cuts.ts'
import { Aircraft, Downwash } from './rescue.ts'
import type { Air } from './sky.ts'

export class Arrival {
  root = new Group()
  /** What the light and shadow should centre on. */
  focus = new Vector3()
  /** Things nearer than this travel with the camera and stay free of motion blur. */
  keep = 0
  private craft: Aircraft
  private wash: Downwash
  private pad = new Vector3()
  private slope = new Vector3()
  private yaw = 0
  private from = new Vector3()
  private to = new Vector3()
  private eye = new Vector3()
  private aim = new Vector3()
  private ground: Ground

  constructor(ground: Ground, models: Models, air: Air) {
    this.ground = ground;
    this.craft = new Aircraft(models); this.wash = new Downwash(air)
    this.root.add(this.craft.root, this.wash.mesh)
    const x = ground.axis(0) + 4.6, q = -12.5, h = (dx: number, dq: number) => ground.terrain(x + dx, q + dq)
    this.pad.set(x, Math.max(h(-1.08, 1), h(1.08, 1), h(-1.08, -1.6), h(1.08, -1.6)), -q)
    this.slope.set((h(6, 0) - h(-6, 0)) / 12, 0, (h(0, -6) - h(0, 6)) / 12)
    this.yaw = 1.02
    this.root.visible = false
  }
  private local(x: number, y: number, z: number, out: Vector3) {
    this.craft.root.updateMatrixWorld()
    return out.set(x, y, z).applyMatrix4(this.craft.root.matrixWorld)
  }
  /** Places everything for time t. eyes is where play begins, so the last shot can end exactly there. */
  play(t: number, dt: number, time: number, camera: PerspectiveCamera, climber: ClimberRig, eyes: { position: Vector3; quaternion: Quaternion }) {
    const { craft, wash, ground: g, pad } = this, root = craft.root, shot = shotAt(t), k = t - CUTS[shot], n = k / (CUTS[shot + 1] - CUTS[shot])
    const tall = Math.max(1, Math.pow(1.25 / camera.aspect, .62)), look = (at: Vector3) => camera.lookAt(at)
    const sway = Math.sin(time * 1.9) * .012, bob = Math.sin(time * 2.7) * .05
    camera.up.set(0, 1, 0)
    climber.root.visible = false; craft.seen(shot === 1); this.keep = 0; root.visible = true
    let rpm = 1, door = 0, light = 1.1, blow = 0
    if (shot === 0) {
      // Dawn above the cloud sea, with the summit pyramid ahead.
      const q = 820 + 34 * k, x = g.axis(1920) - 760 + 44 * k
      root.position.set(x, 905 + 3 * k + bob, -q); root.rotation.set(-.10 + sway, -1.08 + .05 * k, -.10 + .05 * Math.sin(k * .9), 'YXZ')
      this.eye.set(mix(-9.5, -5.5, n), mix(3.4, 4.6, smooth(0, 1, n)), mix(13.5, 17.5, n)).multiplyScalar(tall).add(root.position)
      camera.position.copy(this.eye); look(this.aim.copy(root.position).add(this.to.set(mix(3.6, 2.2, n) / tall, mix(1.9, 2.5, n), 0)))
      this.keep = 34 * tall
    } else if (shot === 1) {
      // From the back seat, over the pilots' shoulders, down the glacier to the coloured tents.
      const q = mix(-182, -72, smooth(-.35, 1.2, n)), x = mix(g.axis(0) - 26, g.axis(0) + 2, n)
      root.position.set(x, g.terrain(x, q) + mix(44, 21, n) + bob, -q); root.rotation.set(-.17 + .05 * n + sway, mix(-.12, .02, n), .10 * Math.cos(n * 3.4), 'YXZ')
      this.local(mix(.07, -.02, n), .50 + .004 * Math.sin(time * 23), mix(-.06, -.46, smooth(0, 1, n)), camera.position)
      look(this.local(mix(-.35, .06, n), -.55, -4, this.aim)); camera.rotateZ(root.rotation.z * .55)
      this.keep = 4
    } else if (shot === 2) {
      // Nose up to bleed off speed, a moment's hover, then the skids settle.
      const a = smooth(0, .66, n), down = smooth(.50, .86, n), hover = 1 - down
      root.position.set(pad.x + 27 * (1 - a) ** 1.7, pad.y + Aircraft.ground + 1.9 * hover + 9 * (1 - a) ** 1.5 + bob * hover * 2, pad.z - 5 * (1 - a) ** 1.7)
      root.rotation.set(.20 * Math.sin(Math.PI * smooth(0, .8, n)) * hover + sway * hover, this.yaw + .42 * (1 - a), .17 * (1 - a) + sway * hover * 2, 'YXZ')
      this.eye.set(-7.4, 1.1, 11.6).multiplyScalar(tall).add(pad); this.eye.y = Math.max(g.terrain(this.eye.x, -this.eye.z) + 1.05, this.eye.y); this.eye.x += k * .16
      camera.position.copy(this.eye); look(this.aim.copy(root.position).sub(pad).multiplyScalar(.62).add(pad).add(this.to.set(-.9, .9, -1.4)))
      blow = .85 * smooth(.16, .55, n); light = 1.6; this.keep = 0
    } else {
      root.position.copy(pad); root.position.y += Aircraft.ground; root.rotation.set(0, this.yaw, 0, 'YXZ')
      rpm = shot === 3 ? mix(.95, .62, n) : mix(.62, .5, n); door = shot === 3 ? smooth(.05, .82, k) : 1; light = 1.2
      blow = shot === 3 ? mix(.62, .26, n) : .26 * (1 - n)
      this.walk(shot === 3 ? k : k + CUTS[4] - CUTS[3], time, climber, eyes.position)
      if (shot === 3) {
        climber.root.visible = true
        this.local(mix(-6.2, -5.4, n) * tall, -.35, mix(-2.1, -2.7, n), camera.position); camera.position.y = Math.max(camera.position.y, g.terrain(camera.position.x, -camera.position.z) + .8)
        this.local(-1.1, -.42, .15, this.aim); this.aim.lerp(this.from.copy(climber.root.position).setY(climber.root.position.y + 1.1), .55 * smooth(.35, 1, n)); look(this.aim)
      } else {
        // Follow at the shoulder, then drift forward until the camera is the climber.
        const into = smooth(.52, 1, n), at = climber.root.position, dir = this.to.copy(eyes.position).sub(at).setY(0)
        if (dir.lengthSq() < .04) dir.set(0, 0, -1).applyQuaternion(eyes.quaternion).setY(0)
        dir.normalize()
        this.eye.copy(at).addScaledVector(dir, -mix(3.5, 2.5, n) * tall); this.eye.x += .85; this.eye.y += 1.95
        this.eye.y = Math.max(this.eye.y, g.terrain(this.eye.x, -this.eye.z) + 1.1)
        camera.position.copy(this.eye); look(this.aim.copy(at).addScaledVector(dir, 9).add(this.from.set(.5, 2.35, 0)))
        camera.position.lerp(eyes.position, into); camera.quaternion.slerp(eyes.quaternion, into)
        // Pass the shoulder, not through the pack.
        const swing = Math.sin(Math.PI * into); camera.position.x += .75 * swing; camera.position.y += .22 * swing
        climber.root.visible = into < .98 && camera.position.distanceTo(this.from.copy(at).setY(at.y + 1.2)) > .95
      }
    }
    craft.run(time, dt, rpm, door, light)
    wash.update(time, blow, pad, this.slope)
    this.focus.copy(root.position); if (shot > 1) this.focus.lerp(shot > 2 ? climber.root.position : pad, .5)
    return { gust: 1 + blow * 2.2 }
  }
  /** Off the step, two paces clear of the skid, then round toward the tents. */
  private walk(k: number, time: number, climber: ClimberRig, start: Vector3) {
    const g = this.ground, root = climber.root, tucked = 1 - smooth(.72, 1.35, k), sill = this.local(-.76 + 1.08 * tucked, -.40, .18, new Vector3()), off = this.local(-1.62, -Aircraft.ground, .10, new Vector3())
    const clear = this.local(-3.1, -Aircraft.ground, -6.2, new Vector3()), end = this.to.copy(start).clone()
    const out = this.yaw + Math.PI / 2, hop = smooth(1.35, 2.15, k), GO = 2.35
    if (k < GO) {
      root.position.lerpVectors(sill, off, hop); root.position.y = mix(sill.y, g.terrain(off.x, -off.z), hop)
      root.rotation.y = out
      climber.rise(hop, tucked, .5 * Math.sin(k * 1.7), { phase: 1.2, stride: 0, lean: 0, incline: 0, low: .85 * Math.max(0, 1 - Math.abs(k - 2.1) / .4), rope: 0, time })
      return
    }
    const span = off.distanceTo(clear) + clear.distanceTo(end), u = Math.min(1, (k - GO) / 4.9), at = (w: number, v: Vector3) => {
      // A quadratic bend keeps the feet on one smooth line.
      const i = 1 - w; return v.set(0, 0, 0).addScaledVector(off, i * i).addScaledVector(clear, 2 * i * w).addScaledVector(end, w * w)
    }
    const pace = smooth(0, .12, u), w = u - .06 * (1 - pace) * u, next = at(Math.min(1, w + .02), new Vector3())
    at(w, root.position); const dx = next.x - root.position.x, dz = next.z - root.position.z
    if (Math.hypot(dx, dz) > 1e-3) { const want = Math.atan2(-dx, -dz), turn = Math.atan2(Math.sin(want - out), Math.cos(want - out)); root.rotation.y = out + turn * smooth(0, .10, u) }
    root.position.y = g.terrain(root.position.x, -root.position.z)
    climber.pose({ phase: w * span * 3.3, stride: .9 * pace * (1 - smooth(.93, 1, u)), lean: 0, incline: .03, low: .06, rope: 0, time })
  }
}
