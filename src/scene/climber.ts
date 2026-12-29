import { Group, Mesh, type Material, type Texture, type Vector3 } from 'three'
import { clamp } from '../../shared/route.ts'
import { Model, paint, woven } from './model.ts'
import { coal, gold, silver, slate, tape, suits, boot, crampon, glove, iceAxe, quilt, trekkingPole, watch } from './alpine-kit.ts'
import { backpack, torso, head, visor, supplyLine } from './parka.ts'

function arm(sign:number,color:string,cloth:Material,hardware:Material){
  const upper = new Model()
  quilt(upper,[[-.279,.087,.088],[-.232,.094,.095],[-.182,.101,.099],[-.099,.108,.105],
    [-.02,.114,.118],[.049,.107,.109],[.093,.065,.075],[.108,.012,.022]],color)
  upper.loft([[-.36,.079,.089,0,.005],[-.31,.094,.099],[-.244,.101,.105]],coal,16)
  upper.box([sign*.106,-.128,.003],[.018,.137,.11],slate,.008,[0,0,.04*sign])
  upper.box([sign*.117,-.089,.004],[.009,.016,.082],tape)
  upper.box([sign*.117,-.119,.004],[.009,.011,.082],gold)
  upper.box([sign*.117,-.157,.004],[.009,.027,.048],coal)
  const sleeve = upper.mesh(cloth)
  const lower = new Model()
  quilt(lower,[[-.211,.075,.081],[-.153,.088,.094],[-.074,.097,.093],
    [.012,.093,.103],[.05,.066,.071],[.066,.028,.028]],color)
  lower.loft([[-.282,.086,.086],[-.225,.094,.097],[-.195,.091,.093]],coal,18)
  lower.loft([[-.208,.093,.095],[-.194,.094,.096]],tape,18)
  const fore = lower.mesh(cloth)
  fore.position.y=-.329
  const hand = glove(sign,color).mesh(cloth)
  hand.position.y=-.302
  if (sign<0)hand.add(watch().mesh(hardware))
  const grip = new Group()
  grip.position.set(-sign*.034,-.076,-.036)
  const tool = (sign>0 ? iceAxe() : trekkingPole()).mesh(hardware)
  if (sign>0) tool.rotation.y = 1.28
  grip.add(tool)
  hand.add(grip)
  fore.add(hand)
  sleeve.add(fore)
  sleeve.position.set(sign*.255,.491,-.038)
  return { sleeve, fore, hand, grip, tool }
}

function leg(sign:number,color:string,cloth:Material,hardware:Material) {
  const thigh = new Model()
  quilt(thigh,[[-.448,.078,.084],[-.369,.098,.111],[-.275,.11,.121],[-.22,.106,.13]],coal)
  quilt(thigh,[[-.228,.109,.137],[-.144,.111,.14],[-.057,.113,.139],[.018,.11,.13],[.071,.075,.084]],color)
  thigh.loft([[-.247,.121,.145],[-.208,.129,.156]],'#252630',20)
  thigh.box([sign*.108,-.274,-.02],[.058,.133,.147],slate,.016)
  thigh.box([sign*.138,-.242,-.02],[.016,.025,.134],coal,.004)
  thigh.oval([0,-.395,-.067],[.096,.112,.062],'#292e35')
  thigh.box([0,-.397,-.125],[.079,.03,.009],slate,.004)
  const upper = thigh.mesh(cloth)
  upper.position.set(.117*sign,0,0)
  const calf = new Model()
  quilt(calf,[[-.152,.088,.094,0,.011],[-.061,.09,.094],[.022,.078,.084]],coal,16)
  calf.loft([[-.38,.081,.089],[-.312,.09,.105],[-.248,.099,.104],[-.195,.099,.112,0,.014],[-.127,.102,.114,0,.011]],slate,18,.036)
  calf.loft([[-.167,.109,.12,0,.014],[-.151,.11,.121,0,.016]],'#d06a1b',18)
  calf.tube([[0,-.314,-.105],[0,-.255,-.114],[0,-.125,-.112]],.007,silver)
  const shin = calf.mesh(cloth)
  shin.position.y = -.409
  const foot = boot(sign).mesh(hardware)
  const spikes = crampon().mesh(hardware)
  foot.add(spikes)
  foot.position.y=-.412
  upper.add(shin)
  shin.add(foot)
  return { upper,shin,foot,spikes }
}

export interface Pose {
  phase: number
  stride: number
  lean: number
  incline: number
  low: number
  rope: number
  time: number
}

export class ClimberRig {
  root = new Group()
  private hips = new Group()
  private coat: Mesh
  private hood: Mesh
  private arms: ReturnType<typeof arm>[]
  private legs: ReturnType<typeof leg>[]
  private lens: Mesh
  private pack: Mesh
  private hose: Mesh

  constructor(fabric: Texture, colorIndex=0) {
    const suit=suits[colorIndex%suits.length]
    const cloth=woven(fabric,2.24), hardware=paint(.53,.26)
    this.coat=torso(suit).mesh(cloth)
    this.hood=head(suit).mesh(cloth)
    this.hood.position.set(0,.742,-.089)
    this.lens=visor()
    this.hood.add(this.lens)
    this.pack=backpack().mesh(cloth)
    this.pack.position.set(0,-.065,.015)
    this.pack.scale.set(.925,.889,.949)
    this.hose=supplyLine().mesh(hardware)
    this.coat.add(this.hood,this.pack,this.hose)
    this.arms=[-1,1].map(s=>arm(s,suit,cloth,hardware))
    this.legs=[-1,1].map(s=>leg(s,suit,cloth,hardware))
    this.coat.add(...this.arms.map(a=>a.sleeve))
    this.hips.add(this.coat,...this.legs.map(l=>l.upper))
    this.root.add(this.hips)
    this.root.traverse(o=>{if(o instanceof Mesh){o.castShadow=true;o.receiveShadow=true}})
    this.pose({phase:0,stride:0,lean:0,incline:0,low:0,rope:0,time:0})
  }
  outfit(gear:{goggles:boolean;air:boolean;pack:boolean;axe:boolean;spikes:boolean}){
    this.lens.visible=gear.goggles
    this.hose.visible=gear.air
    this.pack.visible=gear.pack
    this.arms[1].tool.visible=gear.axe
    for(const limb of this.legs)limb.spikes.visible=gear.spikes
  }
  ropeExit(point:Vector3){
    this.arms[1].grip.getWorldPosition(point)
  }
  pose({phase,stride,lean,incline,low,rope,time}:Pose) {
    const roll=Math.sin(phase)*stride
    const lift = Math.abs(Math.sin(phase))*stride
    const crouch = low*.235
    const hip=.959 - crouch - stride*.054 + lift*.032
    this.hips.position.set(.024*roll, hip, .085*low)
    this.hips.rotation.y=roll*.087
    const bend= .07+.11*stride+.37*low+Math.max(-.06,incline*.22)
    this.coat.rotation.set(-bend+Math.sin(time*2)*.009,-roll*.22,-lean*.14-roll*.024)
    this.hood.rotation.set(bend*.56+incline*.39,roll*.163+Math.sin(time*.41)*.022,lean*.11)
    this.pack.rotation.x=Math.cos(phase*2)*stride*.018
    this.arms.forEach(({sleeve,fore,hand,grip},i)=>{
      const sign=i?1:-1
      const swing=-.41*sign*roll
      sleeve.rotation.set(-.13+swing+bend*.55+rope*(i?.67:.18),0,.105*sign+lean*.06)
      fore.rotation.x=.77-swing*.3+rope*(i?.64:.23)+low*.26
      hand.rotation.x=.11+Math.cos(phase)*.038*stride
      grip.rotation.x=bend-sleeve.rotation.x-fore.rotation.x-hand.rotation.x - (i?.41:.11) + swing*.48
      grip.rotation.z=i?-.1:.056
      if(i===1&&rope>.5)this.arms[1].tool.visible=false
    })
    this.legs.forEach(({upper,shin,foot},i)=>{
      const a = phase + i*Math.PI
      const reach = Math.cos(a)*stride*.275 - .043 + low*.081
      const raised = Math.max(0,Math.sin(a))*stride*.167
      const ankle=.148+raised+reach*clamp(Math.tan(incline),-.6,.61)
      const dy=Math.max(.17,hip-ankle)
      const length=clamp(Math.hypot(reach,dy),.23,.8206)
      const flex=Math.acos(clamp((.409*.409+.412*.412-length*length)/(2*.409*.412),-1,1))-Math.PI
      upper.rotation.x=Math.atan2(reach,dy)-flex*.5
      upper.rotation.z=i?.047:-.047
      shin.rotation.x=flex
      foot.rotation.x=clamp(incline,-.48,.55)-upper.rotation.x-flex-.36*raised
      foot.rotation.y=(i?-.105:.105)-this.hips.rotation.y
    })
  }
}
