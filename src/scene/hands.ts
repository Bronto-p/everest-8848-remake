import { Group, Mesh, Vector3, type Texture } from 'three'
import { coal, glove, gold, iceAxe, quilt, silver, slate, suits, tape, trekkingPole, watch } from './alpine-kit.ts'
import { Model, paint, woven } from './model.ts'
import type { Action } from '../../shared/trek.ts'

function drink(){
  const k=new Model()
  k.loft([[-.176,.046,.046],[-.157,.052,.052],[.077,.052,.052],[.107,.035,.035]],'#0b6e84',24)
  k.rod([0,.093,0],[0,.145,0],.038,silver,.037,24)
  k.rod([0,.138,0],[0,.17,0],.042,coal,.042,22)
  k.rod([0,-.179,0],[0,-.158,0],.052,silver,.052,22)
  for(let i=0;i<7;i++)k.box([.015,.073-i*.012,.051],[i%2?.01:.02,.0018,.002],tape)
  return k.build()
}
function bar(){
  const k=new Model()
  k.box([0,.008,0],[.087,.149,.041],gold,.007)
  k.box([0,.091,0],[.083,.063,.038],'#623521',.005)
  k.box([0,.076,.001],[.091,.017,.046],silver)
  for(let i=0;i<3;i++)k.box([0,.046-i*.011,.022],[.049,.004,.003],coal)
  return k.build()
}
function radio(){
  const k=new Model()
  k.box([0,.011,0],[.11,.177,.062],coal,.015)
  k.box([0,.04,.032],[.082,.063,.007],'#819f87',.004)
  k.rod([.029,.092,0],[.029,.233,0],.007,slate,.004)
  k.box([-.012,.096,0],[.036,.025,.034],gold,.003)
  for(let i=0;i<4;i++)k.box([0,-.004-i*.013,.033],[.084,.007,.007],slate)
  k.box([0,.054,.038],[.063,.006,.004],coal)
  return k.build()
}
function firstArm(sign: number, color:string, texture: Texture) {
  const kit=glove(sign,color)
  quilt(kit,[[.115,.077,.079],[.21,.085,.088],[.31,.093,.099],[.42,.105,.111],
    [.517,.12,.129],[.609,.121,.137]],color)
  kit.loft([[.107,.082,.08],[.128,.082,.084],[.178,.09,.086]],coal,22)
  if(sign<0)kit.add(watch().build(),0xffffff,[0,.031,0],[0,Math.PI*.91,0])
  const wrist=kit.mesh(woven(texture,2.1))
  const group=new Group()
  const tool=(sign<0?trekkingPole():iceAxe()).mesh(paint(.39,.36))
  group.add(wrist,tool)
  return { group,wrist,tool }
}

/** Real perspective meshes attached to the camera. No screen-space cutouts. */
export class Hands {
  root = new Group()
  private right: ReturnType<typeof firstArm>
  private left: ReturnType<typeof firstArm>
  private flask = new Mesh(drink(),paint(.28,.46))
  private snack = new Mesh(bar(),paint())
  private device = new Mesh(radio(),paint())
  private until = 0
  private motion: Action | null = null

  constructor(texture: Texture, color=0){
    this.left=firstArm(-1,suits[color],texture)
    this.right=firstArm(1,suits[color],texture)
    this.root.add(this.left.group,this.right.group)
    this.right.group.add(this.flask,this.snack,this.device)
  }
  reset() { this.until=0;this.motion=null }
  animate(action: Action, time:number) {
    this.motion=action
    this.until=time+(action==='drink'?2.1:1.3)
  }
  pose(aspect:number, time:number, phase:number, effort:number, rope:number, axe:boolean) {
    const active=time<this.until?this.motion:null
    const move=active?Math.sin(Math.PI*(this.until-time)/(active==='drink'?2.1:1.3)):0
    for(const [i,part] of [this.left,this.right].entries()){
      const s=i?1:-1
      const {group,wrist,tool}=part
      const step=Math.sin(phase)*s*effort
      const sway=Math.sin(time*2.17)*.0044 + .013*step + .008*Math.cos(phase*2)*effort
      const lift=i?move:rope*.66
      const thin=Math.min(1,Math.max(.25,aspect*.74))
      const reach=(1-thin)*.22
      group.scale.setScalar(.70-(1-thin)*.39)
      group.position.set(s*(Math.min(.382,aspect*(.192+.078*(1-thin)))*(1-.53*lift)+.013*step),
        -.215+sway+lift*.136-(1-thin)*.126, -.52-.032*step-reach+lift*.026)
      group.rotation.set(-.05+.034*step+.13*lift, -s*.16, s*.084+.025*step)
      wrist.rotation.set(Math.PI*.681, s*.19,-s*.29)
      const grip = new Vector3(-s*.036,-.075,-.036).applyEuler(wrist.rotation)
      tool.position.copy(grip)
      tool.rotation.set(-.31+step*.11,i?-.43:.1,i?.27-step*.1:.22+step*.05)
      if(i){
        this.flask.visible=active==='drink'
        this.snack.visible=active==='eat'
        this.device.visible=active==='sample'||active==='thaw'
        for(const obj of [this.flask,this.snack,this.device]){
          obj.position.copy(grip)
          obj.position.z-=.028
          obj.position.y+=.047
          obj.rotation.z=.2+move*(obj===this.flask?.75:.16)
        }
        tool.visible=axe&&!this.flask.visible&&!this.snack.visible&&!this.device.visible&&rope<.5
      } else tool.visible=rope<.5
    }
  }
}
