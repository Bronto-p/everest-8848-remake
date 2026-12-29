import {
  Box3, Color, CylinderGeometry, DirectionalLight, FogExp2, Group, HemisphereLight, Material, Mesh, MeshBasicMaterial,
  Object3D, PerspectiveCamera, Points, Scene, ShadowMaterial, SphereGeometry, Vector3,
  WebGLRenderer, type BufferGeometry, type Texture,
} from 'three'
import { clamp, conditions, LENGTH, tentLane, type Course } from '../../shared/route.ts'
import { has, hot, type Action, type Climber, type Controls } from '../../shared/trek.ts'
import type { Member } from '../../shared/wire.ts'
import { Ground } from './ground.ts'
import { atmosphere, skyDome } from './sky.ts'
import { buildMountain, mountains, type Landscape } from './terrain.ts'
import { baseCamp, tentModel } from './camp.ts'
import { debris, tracks, visibility } from './debris.ts'
import { nextAnchor, Trail } from './trail.ts'
import { ClimberRig } from './climber.ts'
import { Hands } from './hands.ts'
import { Aircraft } from './rescue.ts'
import { Model, paint, woven } from './model.ts'
import { Weather } from './weather.ts'
import { bivouac } from './shelter.ts'
import { mix, smooth } from './noise.ts'

export type CameraMode = 'eyes' | 'follow' | 'air' | 'map' | 'fit'
export type Quality = 'auto' | 'economy' | 'balanced' | 'cinematic'
export type View = {
  camera: CameraMode; yaw: number; pitch: number; orbit: number; zoom: number; quality: Quality
  time: number; elapsed: number; dt: number; controls: Controls; others: Member[]
  reduced: boolean; slot?:number
}
const cameraHeights = { eyes: 1.69, follow: 1.78 }
function disposeTree(root: Object3D, keep: Set<Texture> = new Set()) {
  const geometry = new Set<BufferGeometry>(), mats = new Set<Material>()
  root.traverse(m => {
    if (m instanceof Mesh || m instanceof Points) {
      geometry.add(m.geometry)
      if (Array.isArray(m.material)) for(const mat of m.material) mats.add(mat)
      else mats.add(m.material)
    }
  })
  geometry.forEach(g=>g.dispose())
  mats.forEach(m=>{
    const tex=(m as Material & {map?:Texture}).map
    if(tex&&!keep.has(tex))tex.dispose()
    m.dispose()
  })
  root.removeFromParent()
}

function threeDRoute(g:Ground) {
  const k=new Model(),n=LENGTH[g.route]
  const points=new Array(161).fill(0).map((_,i)=>g.position(n*i/160,0,5).toArray())
  k.tube(points,2.5,'#ff7427',320,6)
  for(let i=0;i<=4;i++) k.oval(g.position(n*i/4,0,6).toArray(),[7,7,7],'#ffcf58')
  const line=k.mesh(new MeshBasicMaterial({vertexColors:true,depthTest:false,fog:false}))
  line.renderOrder=18
  const here=new Mesh(new SphereGeometry(11,15,12),new MeshBasicMaterial({color:'#3eeaba',depthTest:false,fog:false}))
  here.renderOrder=19
  const map=new Group()
  map.add(line,here)
  return {map,here}
}

class RouteScene {
  root=new Group()
  ground:Ground
  camp:Group
  rocks:Group
  trail:Trail
  map:ReturnType<typeof threeDRoute>
  shades:{m:Mesh;bounds:Box3}[]=[]
  sky:Mesh
  air=atmosphere()
  weather=new Weather()
  helicopter=new Aircraft()
  constructor(assets:Landscape,course:Course) {
    const ground=this.ground=new Ground(assets.map,course.route)
    this.sky=skyDome(this.air)
    const terrain=buildMountain(ground,this.air,assets)
    this.camp=baseCamp(ground,woven(assets.shell,.72))
    this.rocks=debris(ground,assets)
    this.trail=new Trail(ground,course,paint())
    this.map=threeDRoute(ground)
    this.root.add(this.sky,terrain,this.camp,this.rocks,this.trail.root,this.map.map,
      tracks(ground),this.weather.root,this.helicopter.root)
    const shadow = new ShadowMaterial({color:'#0b203b',opacity:.63,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2})
    for (const obj of terrain.children) {
      if (!(obj instanceof Mesh))continue
      const shade=new Mesh(obj.geometry,shadow)
      shade.receiveShadow=true
      this.root.add(shade)
      this.shades.push({m:shade,bounds:obj.geometry.boundingBox})
    }
  }
  dispose(){
    this.air.cloud.value.dispose()
    disposeTree(this.root)
  }
}

type Actor = { rig:ClimberRig; tent?:Mesh; s:number; x:number; phase:number }
export class World {
  private renderer:WebGLRenderer
  private camera=new PerspectiveCamera(62,1,.048,4500)
  private scene=new Scene()
  private fog=new FogExp2(0x9db8d7,.002)
  private sun=new DirectionalLight('#ffd098',2.65)
  private fill = new HemisphereLight(0xddecff,0xb0b0c5,1.82)
  private assets:Landscape
  private route!:RouteScene
  private course!:Course
  private own!:ClimberRig
  private hands!:Hands
  private shelter:Group
  private actors=new Map<string,Actor>()
  private outfit=-1
  private adaptive=1.18
  private budget:number[]=[]
  private lastScale=0
  private lastWidth=0
  private lastHeight=0
  private smoothS=0
  private smoothX=0
  private walk=0
  private speed=0
  private low=0
  private rope=0
  private heading=0
  private incline=0
  private initial=true
  private aim=new Vector3()
  private mouse=new Vector3()
  private tether=new Mesh(new CylinderGeometry(.009,.009,1,7),new MeshBasicMaterial({color:'#ed9829'}))
  private exitPoint=new Vector3()
  private vertical=new Vector3(0,1,0)
  private updateShadow=false
  private frameCount=0

  static async create(canvas:HTMLCanvasElement){
    const data=await mountains()
    return new World(canvas,data)
  }
  private constructor(canvas:HTMLCanvasElement, assets:Landscape){
    this.assets=assets
    this.shelter=bivouac(assets.shell)
    this.camera.add(this.shelter)
    this.renderer=new WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',alpha:false})
    this.renderer.setClearColor(0x243b52)
    this.renderer.shadowMap.enabled=true
    this.renderer.shadowMap.autoUpdate=false
    this.scene.add(this.camera,this.sun,this.sun.target,this.fill)
    this.scene.add(this.tether)
    this.scene.fog=this.fog
    this.sun.shadow.mapSize.set(1024,1024)
    Object.assign(this.sun.shadow.camera,{left:-20,right:20,bottom:-20,top:20,near:.1,far:105})
    this.sun.shadow.camera.updateProjectionMatrix()
    this.sun.shadow.normalBias=.025
    this.sun.shadow.bias=-.00028
    this.sun.castShadow=true
  }
  prepare(course:Course, color:number) {
    if(!this.route||course.route!==this.course.route||course.mission!==this.course.mission||!!course.twoBridges!==!!this.course.twoBridges){
      this.route?.dispose()
      this.route=new RouteScene(this.assets,course)
      this.scene.add(this.route.root)
    }
    this.course=course
    if(color!==this.outfit){
      this.outfit=color
      if(this.own) disposeTree(this.own.root)
      if(this.hands) disposeTree(this.hands.root)
      this.own=new ClimberRig(this.assets.shell,color)
      this.scene.add(this.own.root)
      this.hands=new Hands(this.assets.shell,color)
      this.camera.add(this.hands.root)
    }
    this.hands.reset()
    this.initial=true
    this.walk=this.speed=this.rope=this.low=0
    this.updateShadow=true
    this.budget=[]
  }
  animate(action:Action,time:number){this.hands.animate(action,time)}
  private layout(quality:Quality,view:CameraMode) {
    const {clientWidth:w,clientHeight:h}=this.renderer.domElement
    if(!w||!h)return
    const limit={auto:this.adaptive,economy:.78,balanced:1.14,cinematic:1.65}[quality]
    const scale=Math.min(limit,devicePixelRatio,Math.sqrt((quality==='cinematic'?2400000:1450000)/(w*h)))
    if(this.lastWidth!==w||this.lastHeight!==h||this.lastScale!==scale){
      this.renderer.setPixelRatio(scale)
      this.renderer.setSize(w,h,false)
      this.camera.aspect=w/h
      this.lastWidth=w;this.lastHeight=h;this.lastScale=scale
      this.updateShadow=true
    }
    const fov=view==='air'?50:view==='fit'?38:view==='map'?46:this.camera.aspect<.75?76:64
    if(this.camera.fov!==fov)this.camera.fov=fov
    this.camera.updateProjectionMatrix()
  }
  get stats() {
    return { scale:this.lastScale, triangles:this.renderer.info.render.triangles,
      draws:this.renderer.info.render.calls, width:this.renderer.domElement.width, height:this.renderer.domElement.height }
  }
  measure(interval:number) {
    if(!(interval>0&&interval<.5))return
    this.budget.push(interval)
    if(this.budget.length<50)return
    const mean=this.budget.reduce((a,b)=>a+b)/this.budget.length
    if(mean>1/49)this.adaptive=Math.max(.68,this.adaptive-.13)
    else if(mean<1/57)this.adaptive=Math.min(1.35,this.adaptive+.04)
    this.budget=[]
  }
  private lighting(p:Climber,v:View) {
    const {air,ground,weather,shades}=this.route
    const c=conditions(this.course,p.s,p.time)
    const overcast=v.camera==='fit'||v.camera==='map'?0:c.squall*smooth(13,63,p.s)
    const day=.5+.5*Math.cos(p.time*.011)
    const storm=overcast*.91
    air.storm.value=storm
    air.warmth.value=.32+day*.65
    air.lightLevel.value=.895+.09*day-.075*storm
    air.haze.value=v.camera==='map'?.00006:.00028+.0033*storm*storm
    air.clock.value=v.time
    this.camera.getWorldDirection(air.head.value)
    air.lamp.value=hot(p,'light')&&(v.camera==='eyes'||v.camera==='follow')?1:0
    air.cloudsBelow.value=v.camera==='map'||this.lastScale<.8?0:smooth(310,425,this.camera.position.y)
    this.fog.density=v.camera==='map'?.00076:.00135+storm*.0037
    this.fog.color.set('#98b6d2').lerp(new Color('#8aa5c0'),storm)
    this.sun.intensity=(2.81-.64*(1-day))*(1-.73*storm)
    this.fill.intensity=1.61+.26*storm
    const point=ground.position(p.s)
    this.sun.position.copy(air.sun.value).multiplyScalar(54).add(point)
    this.sun.target.position.copy(point)
    const shadows=v.quality!=='economy' && v.camera!=='map' && this.lastScale>.82
    if(this.sun.castShadow!==shadows){this.sun.castShadow=shadows;this.updateShadow=true}
    this.renderer.shadowMap.needsUpdate=shadows&&(this.updateShadow||v.quality==='cinematic'||this.frameCount%3===0)
    this.updateShadow=false
    const lodScale=v.quality==='cinematic'?1.8:v.quality==='economy'?.63:1
    for(const {m,bounds} of shades) {
      const distance=bounds.distanceToPoint(point)
      m.visible=shadows&&distance<21
      const lod=v.camera==='map'?1:distance<54*lodScale?0:distance<245*lodScale?1:2
      const [start,count]=m.geometry.userData.ranges[lod]
      m.geometry.setDrawRange(start,count)
    }
    weather.root.visible=v.camera==='eyes'||v.camera==='follow'
    if(weather.root.visible) weather.update(ground,p,v.time,overcast,c.wind,this.lastScale)
  }

  private player(body:Climber,v:View){
    const dt=v.dt
    const g=this.route.ground, c=v.controls
    const dir=body.returning?-1:1
    const follow=v.camera==='follow', person=v.camera==='eyes'
    const character=this.own
    const damping=(speed:number)=>this.initial?1:1-Math.exp(-speed*dt)
    this.smoothS=mix(this.smoothS,body.s,damping(21))
    this.smoothX=mix(this.smoothX,body.x,damping(22))
    const s=this.smoothS
    this.speed=mix(this.speed,body.time<body.heldUntil?0:Math.min(1,Math.hypot(c.forward,c.side)),damping(11))
    this.walk+=dt*this.speed*(c.fast?10.3:7.65)
    this.rope=mix(this.rope,c.rope?1:0,damping(14))
    this.low=mix(this.low,c.crouch?1:0,damping(12))
    const tangent=g.tangent(s,11)
    const desired=Math.atan2(-tangent.x*dir,-tangent.z*dir)
    const delta=Math.atan2(Math.sin(desired-this.heading),Math.cos(desired-this.heading))
    this.heading+=delta*damping(8)
    this.incline=mix(this.incline,Math.asin(tangent.y)*dir,damping(7))
    const base=g.position(s,this.smoothX,g.gap(g.q(s))*.17)
    character.root.position.copy(base)
    const spin=this.speed>.15?Math.atan2(-c.side*dir,Math.max(.13,Math.abs(c.forward)))*.46:0
    character.root.rotation.y=this.heading+spin
    character.root.visible=follow||v.camera==='fit'
    if(character.root.visible) {
      character.outfit({goggles:hot(body,'goggles'),air:body.stock.air>0||body.oxygen>0,pack:true,
        axe:has(body,'axe'),spikes:hot(body,'crampons')})
      character.pose({phase:this.walk,stride:this.speed,lean:c.side,low:this.low,rope:this.rope,time:v.time,incline:this.incline})
    }
    this.hands.root.visible=person
    if (person) this.hands.pose(this.camera.aspect,v.time,this.walk,v.reduced?0:this.speed,this.rope,has(body,'axe'))
    if(!(follow||person))return
    const yaw=this.heading+v.yaw
    const pitch=clamp(v.pitch+this.incline*.86+(follow?-.13:.068),-1.34,1.34)
    this.camera.rotation.set(pitch,yaw,0,'YXZ')
    const step=v.reduced?0:this.speed*Math.sin(this.walk*2)*.026+Math.sin(v.time*2.1)*.008
    const camY=cameraHeights[follow?'follow':'eyes']-.37*this.low
    this.camera.position.copy(base)
    this.camera.position.y+=camY+step
    if(follow){
      const dist=(this.camera.aspect<.76?3.98:4.25)+(v.others.length>1?.72:0)
      const forward=this.mouse.set(-Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch))
      this.camera.position.addScaledVector(forward,-dist)
      this.camera.position.x+=Math.cos(yaw)*.43
      this.camera.position.z-=Math.sin(yaw)*.43
      const cp=this.camera.position
      cp.y=Math.max(cp.y,g.terrain(cp.x,-cp.z)+.48)
    }
    this.initial=false
  }

  private team(v:View) {
    for(const [key,a] of this.actors) {
      if(!v.others.some(o=>key===o.id)){
        disposeTree(a.rig.root)
        if(a.tent)disposeTree(a.tent)
        this.actors.delete(key)
      }
    }
    const g=this.route.ground
    for(const other of v.others){
      const p=other.body
      let actor=this.actors.get(other.id)
      if(!actor) {
        actor={rig:new ClimberRig(this.assets.shell,(other.slot+1)%8),s:p.s,x:p.x,phase:0}
        this.scene.add(actor.rig.root)
        this.actors.set(other.id,actor)
      }
      const root=actor.rig.root
      const visible=Math.abs(actor.s-this.smoothS)<145&&v.camera!=='map'&&v.camera!=='fit'
      const camping=Boolean(p.shelterUntil && p.time<p.shelterUntil)
      root.visible=visible&&!camping
      const t=1-Math.exp(-v.dt*12)
      const deltaS=p.s-actor.s
      actor.s=mix(actor.s,p.s,t);actor.x=mix(actor.x,p.x,t)
      if(visible&&camping&&!actor.tent) {
        actor.tent=new Mesh(tentModel('#e98326','#ce3919'),woven(this.assets.shell,.85))
        actor.tent.scale.setScalar(.65)
        actor.tent.castShadow=actor.tent.receiveShadow=true
        this.scene.add(actor.tent)
      }
      if(actor.tent){
        actor.tent.visible=visible&&camping
        if(actor.tent.visible)actor.tent.position.copy(g.position(actor.s,tentLane(actor.x,other.slot)))
      }
      if(!root.visible)continue
      const dir=p.returning?-1:1
      const tangent=g.tangent(actor.s)
      const speed=Math.min(1,Math.abs(deltaS)*1.7)
      actor.phase+=v.dt*speed*7.65
      root.position.copy(g.position(actor.s,actor.x,g.gap(g.q(actor.s))*.17))
      root.rotation.y=Math.atan2(-tangent.x*dir,-tangent.z*dir)
      actor.rig.pose({phase:actor.phase,stride:speed,lean:0,incline:Math.asin(tangent.y)*dir,low:other.online?0:1,rope:0,time:v.time})
    }
  }
  private special(p:Climber,v:View) {
    const {ground:g,helicopter:heli,map} = this.route
    const camera=this.camera
    map.map.visible=v.camera==='map'
    heli.root.visible=v.camera==='air'
    if(v.camera==='fit'){
      const focus=g.position(2.4)
      this.own.root.position.copy(focus)
      this.own.root.rotation.y=Math.PI+v.orbit
      const distance=3.28*Math.max(1,.49/camera.aspect)
      camera.position.copy(focus).add(this.mouse.set(0,1.18,distance))
      camera.lookAt(this.aim.copy(focus).add(this.mouse.set(0,.969,0)))
    } else if(v.camera==='map') {
      const target=g.position(LENGTH[g.route]*.489)
      target.y=246
      const radius=1400*clamp(v.zoom,.48,1.55)*Math.max(1,.72/camera.aspect)
      camera.position.copy(target).add(this.mouse.set(Math.sin(v.orbit)*radius*.69,radius*.94,Math.cos(v.orbit)*radius*.69))
      camera.lookAt(target)
      map.here.position.copy(g.position(p.s,p.x,13))
    } else if (v.camera==='air') {
      const t=clamp(v.elapsed/5.9,0,1)
      const q=136+74*t
      const x=g.axis(0)-102+t*182
      const pos=heli.root.position.set(x,156-31*t+2*Math.sin(t*3.4),-q)
      heli.root.rotation.y=-1.19
      heli.fly(v.elapsed)
      if(v.elapsed<5.9){
        const distance=Math.max(1,1.11/camera.aspect)
        this.aim.copy(pos).add(this.mouse.set(-.8,-.9,1.05))
        camera.position.copy(pos).add(this.mouse.set(9-13*t,2.35-3.2*t,16.6+2.1*Math.cos(t*5)).multiplyScalar(distance))
        camera.lookAt(this.aim)
        camera.rotateZ(.045*Math.sin(t*Math.PI*2))
      } else {
        const landing=smooth(5.9,8.8,v.elapsed)
        heli.root.visible=false
        camera.position.copy(g.position(0,0,1.69)).add(this.mouse.set(-1.9,11,11).multiplyScalar(1-landing))
        camera.lookAt(g.position(20,0,2.92))
      }
      this.initial=true
    }
  }

  draw(p:Climber,v:View){
    this.frameCount++
    this.layout(v.quality,v.camera)
    const {camp,trail,rocks}=this.route
    camp.visible=p.s<138||v.camera==='fit'||v.camera==='air'
    if(camp.visible)camp.userData.wind(v.time)
    visibility(rocks,p.s,v.quality==='economy'?105:220)
    trail.update(p,v.time)
    this.player(p,v)
    this.team(v)
    this.special(p,v)
    this.tether.visible=false
    if(this.rope>.5&&(v.camera==='eyes'||v.camera==='follow')){
      if(v.camera==='follow')this.own.ropeExit(this.exitPoint)
      if(v.camera==='follow'||this.hands.ropeExit(this.exitPoint)){
        const anchor=nextAnchor(this.route.ground,this.course,p.s,p.x,p.returning?-1:1)
        this.tether.position.lerpVectors(this.exitPoint,anchor,.5)
        anchor.sub(this.exitPoint)
        this.tether.scale.y=anchor.length()
        this.tether.quaternion.setFromUnitVectors(this.vertical,anchor.normalize())
        this.tether.visible=true
      }
    }
    const resting=Boolean(p.shelterUntil && p.time<p.shelterUntil && (v.camera==='eyes'||v.camera==='follow'))
    this.shelter.visible=resting
    if(resting){
      this.own.root.visible=this.hands.root.visible=this.tether.visible=false
      this.camera.rotation.set(this.incline*.67+.023*Math.sin(v.time*1.7),this.heading+v.yaw,0,'YXZ')
      this.camera.position.copy(this.route.ground.position(p.s,tentLane(p.x,v.slot),1.21))
      for(const other of this.actors.values()){
        if(other.rig.root.position.distanceTo(this.camera.position)<2.4)other.rig.root.visible=false
        if(other.tent&&other.tent.position.distanceTo(this.camera.position)<2.4)other.tent.visible=false
      }
      const ratio=Math.min(1,Math.max(.47,this.camera.aspect/1.49))
      this.shelter.scale.set(ratio,1,1)
    }
    this.lighting(p,v)
    if(resting)this.route.weather.root.visible=false
    this.renderer.render(this.scene,this.camera)
  }

  dispose(){
    this.route?.dispose()
    disposeTree(this.scene)
    for(const tex of Object.values(this.assets)) if('dispose' in tex)tex.dispose()
    this.sun.shadow.dispose()
    this.renderer.dispose()
  }
}
