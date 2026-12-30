import { CylinderGeometry, Group, MathUtils, Mesh, MeshPhysicalMaterial, Quaternion, Vector3, type BufferGeometry, type Material } from 'three'
import { coal, gold, silver, slate, suits, tape } from './alpine-kit.ts'
import { Model, paint } from './model.ts'
import { dress, type Models, type Part } from './assets.ts'
import type { Action } from '../../shared/trek.ts'
import type { TaskView } from '../ui/task.ts'

/** Vacuum bottle. The stopper is its own mesh so it can be unscrewed. */
function drink(cap=false){
  const k=new Model()
  if(cap){
    k.rod([0,.118,0],[0,.165,0],.037,coal,.036,36)
    for(let i=0;i<24;i++){const a=i*Math.PI/12;k.rod([Math.sin(a)*.0365,.122,Math.cos(a)*.0365],[Math.sin(a)*.0365,.158,Math.cos(a)*.0365],.0016,slate,.0016,5)}
    k.tube([[.037,.142,0],[.066,.150,0],[.072,.118,0],[.050,.098,0]],.004,coal,16,8)
    return k.build()
  }
  k.loft([[-.176,.040,.040],[-.170,.045,.045],[-.157,.046,.046],[.077,.046,.046],[.092,.043,.043],[.107,.030,.030]],'#0a5f74',40)
  k.rod([0,.093,0],[0,.120,0],.032,silver,.032,36)
  k.rod([0,.117,0],[0,.122,0],.0305,'#0b1016',.0305,30)
  k.rod([0,.100,0],[0,.108,0],.0335,slate,.0335,30);k.rod([0,.113,0],[0,.119,0],.0333,slate,.0333,30)
  k.ring([0,.086,0],.0455,.0022,silver,[Math.PI/2,0,0],[1,1,1],36)
  k.ring([0,-.160,0],.0462,.0022,silver,[Math.PI/2,0,0],[1,1,1],36)
  for(let i=0;i<8;i++)k.box([.0,-.110+i*.022,.0452],[i%2?.010:.018,.0016,.0012],'#e9eef0')
  k.ring([0,.058,0],.0463,.0034,gold,[Math.PI/2,0,0],[1,1,1.6],36)
  return k.build()
}
/** Thin-walled steel cup, open at the top. */
function cup(){
  const k=new Model()
  const wall:[number,number][]=[[.0405,-.040],[.0425,-.030],[.0440,.030],[.0448,.036],[.0420,.036],[.0408,.028],[.0392,-.034]]
  for(let r=0;r<wall.length-1;r++)k.rod([0,wall[r][1],0],[0,wall[r+1][1]+.0001,0],wall[r][0],r<3?'#9aa3aa':'#c8ced2',wall[r+1][0],44,true)
  k.rod([0,-.041,0],[0,-.036,0],.0400,'#8b949b',.0400,44)
  k.tube([[.043,.022,0],[.068,.022,0],[.072,.004,0],[.064,-.016,0],[.043,-.018,0]],.0042,'#aab2b8',22,9)
  for(let i=0;i<4;i++)k.box([0,-.020+i*.012,.0432],[i%2?.008:.014,.0014,.0012],'#e9eef0')
  return k.build()
}
function bar(){
  const k=new Model()
  k.box([0,.008,0],[.050,.118,.022],gold,.006)
  k.box([0,.078,0],[.044,.038,.019],'#4a2413',.005)
  for(let i=0;i<9;i++)k.oval([-.018+(i%3)*.018,.078+((i/3|0)-1)*.011,.010],[.0055,.0045,.003],i%2?'#c79a5c':'#7a4a24')
  k.box([0,.060,0],[.053,.007,.024],silver,.002)
  k.box([0,.012,.0115],[.036,.040,.001],'#7e2f13'); k.box([0,.018,.0122],[.026,.006,.001],tape)
  return k.build()
}
function radio(){
  const k=new Model()
  k.box([0,.011,0],[.058,.120,.034],coal,.009)
  k.box([0,.040,.0175],[.040,.028,.002],'#7fd8bf',.001)
  k.rod([.018,.066,0],[.018,.082,0],.0062,slate,.0058,16); k.rod([.018,.080,0],[.018,.190,0],.0044,coal,.003,12)
  k.rod([-.014,.066,0],[-.014,.080,0],.0075,gold,.0068,18)
  for(let r=0;r<3;r++)for(let c=0;c<3;c++)k.box([-.013+c*.013,.012-r*.010,.0175],[.0098,.0066,.003],slate,.001)
  for(let i=0;i<5;i++)k.box([0,-.024-i*.0052,.0174],[.036,.0022,.002],'#0a0d12')
  return k.build()
}
function ascender(){
  const k=new Model()
  k.tube([[-.075,-.30,.24],[-.030,-.135,.10],[-.004,-.060,.012],[0,.030,-.004],[.002,.095,-.018],[.004,.135,-.120]],.0062,'#e58a16',46,10)
  k.plate([[-.026,.098],[.030,.095],[.041,.066],[.033,.044],[.004,.062],[-.020,.055]],.013,'#c23d12',[0,0,-.022])
  k.plate([[-.030,.060],[-.014,.060],[-.012,-.074],[.026,-.082],[.026,-.098],[-.024,-.094],[-.034,-.074]],.015,'#c23d12',[0,0,-.023])
  k.box([.004,.076,-.004],[.024,.030,.010],silver,.003)
  k.rod([.002,.078,-.028],[.002,.078,.006],.0052,coal,.0052,16)
  k.rod([-.014,.084,-.026],[-.014,.084,.004],.0075,silver,.0075,18)
  return k.build()
}

/** Right hand carries the axe, left carries the pole. Both are the same sculpt, mirrored. */
function firstArm(sign: number, color: string, models: Models) {
  const group = new Group(), fist = new Group(), mirror = new Group()
  const piece = (part: Part, material: Material) => { const m = new Mesh(part.geometry, material); m.receiveShadow = true; return m }
  const glove = piece(models.glove.hand, dress(models.glove.hand.material, { anisotropy: 8 }))
  const sleeve = piece(models.sleeve.sleeve, dress(models.sleeve.sleeve.material, { tint: color, anisotropy: 8 }))
  // The sleeve's local z axis follows the wrist.
  sleeve.position.set(.0715, -.0345, .083)
  sleeve.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), new Vector3(.30, -.50, .81).normalize())
  mirror.scale.x = sign
  mirror.add(glove, sleeve)
  fist.add(mirror)
  if (sign < 0) {
    const watch = piece(models.tools.watch, dress(models.tools.watch.material, { anisotropy: 8 }))
    // Strap follows the cuff; the dial leans back toward the eye.
    watch.scale.setScalar(1.12)
    watch.position.set(-.104, -.008, .152)
    watch.rotation.set(-.62, -.34, .46)
    fist.add(watch)
  }
  const kind = sign < 0 ? models.tools.pole : models.tools.ice_axe
  const tool = piece(kind, dress(kind.material, { anisotropy: 8 }))
  tool.position.y = sign < 0 ? -.015 : -.085
  group.add(fist, tool)
  return { group, fist, tool }
}

/** Real perspective meshes attached to the camera. No screen-space cutouts. */
export class Hands {
  root = new Group()
  private right: ReturnType<typeof firstArm>
  private left: ReturnType<typeof firstArm>
  private flask: Mesh
  private snack: Mesh
  private device: Mesh
  private safety: Mesh
  private cap: Mesh
  private mug: Mesh
  private tea: Mesh
  private pour: Mesh
  private opened = 0
  private lean = 0
  private until = 0
  private motion: Action | null = null
  private tilt = new Quaternion()

  constructor(models: Models, color = 0) {
    this.left = firstArm(-1, suits[color], models)
    this.right = firstArm(1, suits[color], models)
    const prop = (g: BufferGeometry, rough: number, metal: number) => {
      const m = new Mesh(g, new MeshPhysicalMaterial({ vertexColors: true, roughness: rough, metalness: metal, clearcoat: .35, clearcoatRoughness: .4, side: 2 }))
      this.right.group.add(m)
      return m
    }
    this.flask = prop(drink(), .34, .3)
    this.cap = new Mesh(drink(true), this.flask.material)
    this.flask.add(this.cap)
    const steel = new MeshPhysicalMaterial({ vertexColors: true, roughness: .3, metalness: .85, side: 2 })
    this.mug = new Mesh(cup(), steel)
    const water = new MeshPhysicalMaterial({ color: '#7a3a12', roughness: .08, transmission: 0, clearcoat: 1 })
    this.tea = new Mesh(new CylinderGeometry(.0408, .0392, .001, 36), water)
    this.pour = new Mesh(new CylinderGeometry(.0042, .0026, 1, 12), new MeshPhysicalMaterial({ color: '#c47a35', roughness: .05, transparent: true, opacity: .82, clearcoat: 1 }))
    this.mug.add(this.tea)
    this.left.group.add(this.mug)
    this.root.add(this.pour)
    this.snack = prop(bar(), .5, .1)
    this.device = prop(radio(), .55, .1)
    this.safety = new Mesh(ascender(), paint(.42, .35))
    this.right.group.add(this.safety)
    this.root.add(this.left.group, this.right.group)
  }
  reset() { this.until = 0; this.motion = null }
  ropeExit(target: Vector3) {
    if (!this.safety.visible) return false
    this.safety.localToWorld(target.set(.004, .135, -.120))
    return true
  }
  animate(action: Action, time: number) {
    this.motion = action
    this.until = time + (action === 'drink' ? 2.1 : 1.3)
  }
  pose(aspect: number, time: number, phase: number, effort: number, rope: number, axe: boolean, task?: TaskView) {
    if (task) return this.work(aspect, time, task, axe)
    this.opened = this.lean = 0
    this.mug.visible = this.pour.visible = false
    this.cap.visible = true; this.cap.position.set(0, 0, 0); this.cap.rotation.y = 0
    this.left.fist.rotation.set(0, 0, 0); this.right.fist.rotation.set(0, 0, 0)
    const active = time < this.until ? this.motion : null
    const move = active ? Math.sin(Math.PI * (this.until - time) / (active === 'drink' ? 2.1 : 1.3)) : 0
    const narrow = 1 - Math.min(1, Math.max(0, (aspect - .42) / 1.1))
    for (const [i, part] of [this.left, this.right].entries()) {
      const s = i ? 1 : -1, { group, tool } = part
      const step = Math.sin(phase) * s * effort
      const breathe = Math.sin(time * 1.9 + i) * .0032
      const lift = i ? Math.max(move, rope * .62) : rope * .25
      group.scale.setScalar(.80 - narrow * .14)
      group.position.set(
        (i ? 0 : .118 * (1 - narrow * .72)) + s * ((.262 - .140 * narrow) * (1 - .38 * lift) + .010 * step),
        -.172 + breathe + .012 * step + .008 * Math.cos(phase * 2) * effort + lift * .085 - narrow * .055 + (i ? 0 : .040),
        -.40 - .040 * step - narrow * .10 + lift * .03)
      group.rotation.set(-.10 + .06 * step + .20 * lift, s * (-.16 + .10 * lift), s * (-.13 + .05 * step))
      if (i) {
        this.flask.visible = active === 'drink'
        this.snack.visible = active === 'eat'
        this.device.visible = active === 'sample' || active === 'thaw'
        for (const o of [this.flask, this.snack, this.device]) {
          o.position.set(0, o === this.flask ? .052 : .072, -.004)
          o.rotation.set(o === this.device ? -.2 : .1 + move * (o === this.flask ? .9 : .5), o === this.device ? -.35 : -.2, 0)
        }
        const busy = this.flask.visible || this.snack.visible || this.device.visible
        this.safety.visible = !busy && rope >= .5
        tool.visible = axe && !busy && rope < .5
        // The pick leads forward and slightly inboard, so its profile reads against the snow.
        tool.quaternion.copy(this.tilt.setFromAxisAngle(up, .62))
      } else tool.visible = true
    }
  }
  /** Both hands follow the small jobs: unscrew, pour, drink, tune, peg down. */
  private work(aspect: number, time: number, task: TaskView, axe: boolean) {
    const narrow = 1 - Math.min(1, Math.max(0, (aspect - .42) / 1.1)), sway = Math.sin(time * 1.7) * .003
    const { left: l, right: r } = this
    const drinking = task.kind === 'drink', tuning = task.kind === 'relay'
    this.flask.visible = this.mug.visible = drinking
    this.device.visible = tuning
    this.snack.visible = this.safety.visible = this.pour.visible = false
    l.tool.visible = !drinking
    r.tool.visible = axe && task.kind === 'camp'
    const k = .82 - narrow * .16, spread = 1 - narrow * .42
    l.group.scale.setScalar(k); r.group.scale.setScalar(k)
    if (drinking) {
      this.opened = MathUtils.damp(this.opened, task.step ? 1 : task.value * .92, 12, 1 / 60)
      this.lean = MathUtils.damp(this.lean, task.step === 1 ? task.value : 0, 16, 1 / 60)
      const sip = task.step === 2 ? 1 : 0
      // Bottle sits high on the right and tips toward the cup held low on the left.
      r.group.position.set(.118 * spread, -.050 + sway - sip * .12, -.40 - narrow * .08)
      r.group.rotation.set(.06, -.10, .16 + this.lean * 1.62)
      l.group.position.set(-.128 * spread, -.128 - sway + sip * .058, -.37 - narrow * .08)
      l.group.rotation.set(-.04 + sip * .35, .10, .02)
      this.flask.position.set(0, .056, -.004); this.flask.rotation.set(0, -.2, 0)
      this.cap.rotation.y = -this.opened * 9; this.cap.position.y = this.opened * .034
      this.cap.visible = task.step === 0
      this.mug.position.set(.006, .058, -.012); this.mug.rotation.set(0, .6 + Math.PI, 0)
      const level = task.step === 1 ? task.fill : task.step === 2 ? 1 : 0
      this.tea.visible = level > .02
      this.tea.position.y = -.034 + level * .058
      if (task.step === 1 && this.lean > .44) {
        this.root.updateMatrixWorld()
        const from = this.flask.localToWorld(new Vector3(0, .122, 0)), to = this.mug.localToWorld(new Vector3(0, this.tea.position.y, 0))
        this.root.worldToLocal(from); this.root.worldToLocal(to)
        this.pour.visible = true
        this.pour.position.lerpVectors(from, to, .5)
        const run = to.sub(from)
        this.pour.scale.y = run.length()
        this.pour.quaternion.setFromUnitVectors(up, run.normalize())
      }
      return
    }
    if (tuning) {
      r.group.position.set(.085 * spread, -.115 + sway, -.36 - narrow * .06)
      r.group.rotation.set(.05, -.12, -.06 + .05 * (task.value - .5))
      this.device.position.set(0, .072, -.004); this.device.rotation.set(-.12, -.28, 0)
      l.group.position.set(-.24 * spread, -.18 - sway, -.42); l.group.rotation.set(-.1, .16, .13)
      return
    }
    // Pegs: the axe head comes down once per press.
    this.opened = MathUtils.damp(this.opened, task.value, 14, 1 / 60)
    const strike = Math.sin(Math.min(1, Math.max(0, (task.value - this.opened) * 6)) * Math.PI)
    const side = Math.round(task.value * 6) % 2 ? -1 : 1
    r.group.position.set((.16 - side * .05) * spread, -.13 + strike * .10 + sway, -.42 - strike * .04)
    r.group.rotation.set(-.5 + strike * .5, -.1, .1); r.tool.quaternion.copy(this.tilt.setFromAxisAngle(up, .3))
    l.group.position.set(-.21 * spread, -.21, -.40); l.group.rotation.set(-.2, .2, .1)
  }
}
const up = new Vector3(0, 1, 0)
