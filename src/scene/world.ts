import {
  ACESFilmicToneMapping, Box3, Color, CylinderGeometry, DirectionalLight, Euler, FogExp2, Group, HemisphereLight, Material, Mesh, MeshBasicMaterial,
  Object3D, PCFShadowMap, PerspectiveCamera, PMREMGenerator, Points, Quaternion, Scene, SphereGeometry, Texture, Vector3,
  WebGLRenderer, type BufferGeometry, type WebGLRenderTarget,
} from 'three'
import { CAMPS, clamp, conditions, inCrossing, lean, LENGTH, RESCUE_TIME, tentLane, type Course } from '../../shared/route.ts'
import { has, hot, type Action, type Climber, type Controls } from '../../shared/trek.ts'
import type { Member } from '../../shared/wire.ts'
import { Ground } from './ground.ts'
import { atmosphere, skyDome } from './sky.ts'
import { buildMountain, mountains, type Landscape } from './terrain.ts'
import { baseCamp, tent } from './camp.ts'
import { disposeModels, loadModels, type Models } from './assets.ts'
import { Post } from './post.ts'
import { debris, tracks, visibility } from './debris.ts'
import { nextAnchor, Trail } from './trail.ts'
import { ClimberRig } from './climber.ts'
import { Hands } from './hands.ts'
import { Arrival } from './arrival.ts'
import { Model, paint } from './model.ts'
import { Weather } from './weather.ts'
import { bivouac, closeDoor } from './shelter.ts'
import { mix, smooth } from './noise.ts'
import { CUTS } from './cuts.ts'
import type { TaskView } from '../ui/task.ts'

export type CameraMode = 'eyes' | 'follow' | 'air' | 'map' | 'fit'
export type Quality = 'auto' | 'economy' | 'balanced' | 'cinematic'
export type View = {
  camera: CameraMode; yaw: number; pitch: number; orbit: number; zoom: number; quality: Quality
  time: number; elapsed: number; dt: number; controls: Controls; others: Member[]
  reduced: boolean; slot?:number
  /** Fraction of the route the map looks at. Unset shows the whole climb. */
  focus?:number; satellite?:boolean; blur?:boolean; /** The climber stands beside the result card instead of behind it. */ portrait?:boolean; task?:TaskView
}
const cameraHeights = { eyes: 1.69, follow: 1.78 }
/** The flight sets off in the blue hour. Daylight reaches camp by the time the climber walks in. */
const early=(t:number)=>.62-.22*smooth(CUTS[2],CUTS[3],t)-.40*smooth(CUTS[3]+.5,CUTS[5]-.6,t)

/** Baked models and their maps are shared between scenes, so only what a scene made for itself is freed. */
function disposeTree(root: Object3D) {
  const geometry = new Set<BufferGeometry>(), mats = new Set<Material>()
  root.traverse(m => {
    if (m instanceof Mesh || m instanceof Points) {
      geometry.add(m.geometry)
      if (Array.isArray(m.material)) for(const mat of m.material) mats.add(mat)
      else mats.add(m.material)
    }
  })
  geometry.forEach(g=>{if(!g.userData.shared)g.dispose()})
  mats.forEach(m=>{
    const tex=(m as Material & {map?:Texture}).map
    if(tex&&!tex.userData.shared)tex.dispose()
    m.dispose()
  })
  root.removeFromParent()
}

function threeDRoute(g:Ground) {
  const k=new Model(),n=LENGTH[g.route]
  const points=new Array(241).fill(0).map((_,i)=>g.position(n*i/240,0,14).toArray())
  k.tube(points,6.5,'#ff9a30',320,8)
  for(const t of [0,...CAMPS[g.route].map(c=>c.at),1]) k.oval(g.position(n*t,0,12).toArray(),[13,13,13],'#fff1d6')
  const line=k.mesh(new MeshBasicMaterial({vertexColors:true,depthTest:false,fog:false,color:new Color().setScalar(1.9)}))
  line.renderOrder=18
  const here=new Mesh(new SphereGeometry(20,15,12),new MeshBasicMaterial({color:'#3eeaba',depthTest:false,fog:false}))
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
  patches:{m:Mesh;bounds:Box3}[]=[]
  sky:Mesh
  air=atmosphere()
  weather=new Weather()
  arrival:Arrival
  skyOnly=new Scene()
  constructor(assets:Landscape,models:Models,course:Course) {
    const ground=this.ground=new Ground(assets.map,course.route)
    this.sky=skyDome(this.air)
    const terrain=buildMountain(ground,this.air,assets)
    this.skyOnly.add(new Mesh(this.sky.geometry,this.sky.material))
    this.camp=baseCamp(ground,models,paint())
    this.rocks=debris(ground,models,assets.rock,assets.ice)
    this.trail=new Trail(ground,course,paint(),models)
    this.map=threeDRoute(ground)
    this.arrival=new Arrival(ground,models,this.air)
    this.root.add(this.sky,terrain,this.camp,this.rocks,this.trail.root,this.map.map,
      tracks(ground),this.weather.root,this.arrival.root)
    for (const obj of terrain.children)
      if(obj instanceof Mesh&&obj.geometry.boundingBox)this.patches.push({m:obj,bounds:obj.geometry.boundingBox})
  }
  dispose(){
    this.air.cloud.value.dispose()
    disposeTree(this.root)
  }
}

type Actor = { rig:ClimberRig; tent?:Mesh; s:number; x:number; phase:number }
export class World {
  private renderer:WebGLRenderer
  private camera=new PerspectiveCamera(62,1,.06,9800)
  private scene=new Scene()
  private fog=new FogExp2(0x9db8d7,.002)
  private sun=new DirectionalLight('#ffd098',5)
  private fill = new HemisphereLight(0xa9c4e6,0x8d9bb5,.25)
  private pmrem:PMREMGenerator
  private env:WebGLRenderTarget|null=null
  private envStorm=-1
  private post:Post|null=null
  private exposed=1
  private sized=''
  private totals={triangles:0,calls:0}
  private models:Models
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
  private peer=0
  private roll=0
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
  private mapAim=new Vector3()
  private mapFrom=new Vector3()
  private mapped=false
  private door=0
  private gust=0
  private begin={position:new Vector3(),quaternion:new Quaternion()}
  private frameCount=0

  static async create(canvas:HTMLCanvasElement,progress?:(part:number)=>void){
    const [data,models]=await Promise.all([mountains(),loadModels(progress)])
    const world=new World(canvas,data,models)
    // Hand the pictures to the GPU one at a time, while nobody is waiting on them.
    const pictures=new Set<Texture>()
    for(const item of Object.values(data))if(item instanceof Texture)pictures.add(item)
    for(const kit of Object.values(models))for(const {material:m} of Object.values(kit))for(const t of [m.map,m.normalMap,m.roughnessMap])if(t)pictures.add(t)
    for(const t of pictures){
      if(t.image instanceof HTMLImageElement)await t.image.decode().catch(()=>{ /* uploaded on first use instead */ })
      world.renderer.initTexture(t)
      await new Promise(done=>setTimeout(done,0))
    }
    return world
  }
  private constructor(canvas:HTMLCanvasElement, assets:Landscape, models:Models){
    this.assets=assets
    this.models=models
    this.shelter=bivouac(assets.shell)
    this.camera.add(this.shelter)
    this.renderer=new WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',alpha:false})
    this.renderer.setClearColor(0x243b52)
    this.renderer.debug.checkShaderErrors=import.meta.env.DEV
    this.renderer.toneMapping=ACESFilmicToneMapping
    this.renderer.toneMappingExposure=.85
    this.pmrem=new PMREMGenerator(this.renderer)
    this.renderer.shadowMap.enabled=true
    this.renderer.shadowMap.type=PCFShadowMap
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
      this.route=new RouteScene(this.assets,this.models,course)
      this.envStorm=-1
      this.scene.add(this.route.root)
    }
    this.course=course
    if(color!==this.outfit){
      this.outfit=color
      if(this.own) disposeTree(this.own.root)
      if(this.hands) disposeTree(this.hands.root)
      this.own=new ClimberRig(this.models,color)
      this.scene.add(this.own.root)
      this.hands=new Hands(this.models,color)
      this.camera.add(this.hands.root)
    }
    this.hands.reset()
    this.initial=true
    this.walk=this.speed=this.rope=this.low=this.peer=this.roll=0
    this.updateShadow=true
    this.budget=[]
  }
  animate(action:Action,time:number,done=false){if(!done)this.hands.animate(action,time)}
  /** Screen position of a point on the route, as fractions of the canvas. */
  project(at:number,x:number){
    const v=this.route.ground.position(LENGTH[this.route.ground.route]*at,x,14).project(this.camera)
    return {x:v.x*.5+.5,y:.5-v.y*.5,visible:v.z<1&&Math.abs(v.x)<1.05&&Math.abs(v.y)<1.05}
  }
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
    const fov=view==='air'?(this.camera.aspect<1?68:46):view==='fit'?38:view==='map'?46:this.camera.aspect<.75?76:64
    if(this.camera.fov!==fov)this.camera.fov=fov
    // The map leaves room for its caption along the bottom edge.
    if(view==='map')this.camera.setViewOffset(w,h,0,h*.082,w,h)
    else if(this.camera.view)this.camera.clearViewOffset()
    this.camera.updateProjectionMatrix()
  }
  get stats() {
    return { scale:this.lastScale, triangles:this.totals.triangles,
      draws:this.totals.calls, width:this.renderer.domElement.width, height:this.renderer.domElement.height }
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
    const {air,ground,weather,patches}=this.route
    const c=conditions(this.course,p.s,p.time)
    const overcast=v.camera==='fit'||v.camera==='map'?0:Math.max(c.squall*smooth(13,63,p.s),this.course.mission==='recovery'&&this.course.fog===undefined?.12+.88*smooth(0,RESCUE_TIME*.94,p.time):0)
    const day=.5+.5*Math.cos(p.time*.011)
    const storm=overcast*.91
    air.storm.value=storm
    air.warmth.value=.30+day*.62
    air.lightLevel.value=1-.18*storm
    air.dusk.value=v.camera==='map'?1:v.camera==='air'?early(v.elapsed):0
    if(v.camera==='map')air.warmth.value=.92
    air.haze.value=v.camera==='map'?.00002:.00011+.0035*storm*storm
    air.clock.value=v.time
    this.camera.getWorldDirection(air.head.value)
    air.lamp.value=hot(p,'light')&&(v.camera==='eyes'||v.camera==='follow')?1:0
    air.cloudsBelow.value=v.camera==='map'||this.lastScale<.8?0:smooth(640,850,this.camera.position.y)*(v.camera==='air'?1.9:1)
    this.fog.density=air.haze.value*2.2
    this.fog.color.setRGB(.46,.50,.60).lerp(new Color().setRGB(.36,.42,.50),storm)
    const q=ground.q(p.s), open=v.camera==='map'||v.camera==='air'?1:Math.max(.16,ground.exposure(ground.axis(q)+p.x,q,air.sun.value))
    this.exposed=this.initial||v.dt<=0?open:mix(this.exposed,open,1-Math.exp(-v.dt*1.6))
    const warm=air.warmth.value
    this.sun.color.setRGB(1,mix(.86,.60,warm),mix(.70,.33,warm))
    this.sun.intensity=5.3*(1-.86*storm)*this.exposed
    this.fill.intensity=.18+.25*storm
    this.scene.environmentIntensity=v.camera==='air'?1-.62*air.dusk.value:1
    if(!this.env||Math.abs(storm-this.envStorm)>.16){
      this.env?.dispose()
      this.env=this.pmrem.fromScene(this.route.skyOnly,0,.1,9800)
      this.scene.environment=this.env.texture
      this.envStorm=storm
    }
    const point=v.camera==='air'?this.route.arrival.focus:ground.position(p.s)
    this.sun.position.copy(air.sun.value).multiplyScalar(54).add(point)
    this.sun.target.position.copy(point)
    const shadows=v.quality!=='economy' && v.camera!=='map' && this.lastScale>.82
    if(this.sun.castShadow!==shadows){this.sun.castShadow=shadows;this.updateShadow=true}
    this.renderer.shadowMap.needsUpdate=shadows&&(this.updateShadow||v.quality==='cinematic'||this.frameCount%3===0)
    this.updateShadow=false
    const lodScale=v.quality==='cinematic'?1.8:v.quality==='economy'?.63:1
    for(const {m,bounds} of patches) {
      const distance=bounds.distanceToPoint(point)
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
    if (person) this.hands.pose(this.camera.aspect,v.time,this.walk,v.reduced?0:this.speed,this.rope,has(body,'axe'),v.task)
    if(!(follow||person))return
    const yaw=this.heading+v.yaw
    // On a ladder the eyes go to the next rung, and the body rocks with it.
    const tilt=lean(this.course,body)
    this.peer=mix(this.peer,g.route==='free'||!(inCrossing(this.course,s)||inCrossing(this.course,s+dir*3))?0:1,damping(2.6))
    this.roll=mix(this.roll,(tilt??0)*dir*(1-.6*this.rope),damping(9))
    const pitch=clamp(v.pitch+this.incline*.86+(follow?-.13:.068)-this.peer*(follow?.12:.36),-1.34,1.34)
    this.camera.rotation.set(pitch,yaw,v.reduced?0:-this.roll*.055*this.peer,'YXZ')
    const step=v.reduced?0:this.speed*Math.sin(this.walk*2)*.026+Math.sin(v.time*2.1)*.008
    const camY=cameraHeights[follow?'follow':'eyes']-.37*this.low
    this.camera.position.copy(base)
    this.camera.position.y+=camY+step
    if(follow){
      const dist=(this.camera.aspect<.76?3.98:4.25)+(v.others.length>1?.72:0)
      const forward=this.mouse.set(-Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch))
      this.camera.position.addScaledVector(forward,-dist)
      const aside=v.portrait?(this.camera.aspect>1.2?-1.35:0):.43
      this.camera.position.x+=Math.cos(yaw)*aside
      this.camera.position.z-=Math.sin(yaw)*aside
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
        actor={rig:new ClimberRig(this.models,(other.slot+1)%8),s:p.s,x:p.x,phase:0}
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
        actor.tent=tent(this.models,'#dc8a08',.3)
        actor.tent.scale.setScalar(.72)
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
    const {ground:g,arrival,map} = this.route
    const camera=this.camera
    map.map.visible=v.camera==='map'
    if(v.camera!=='map')this.mapped=false
    arrival.root.visible=v.camera==='air'
    if(v.camera==='fit'){
      const focus=g.position(2.4)
      this.own.root.position.copy(focus)
      this.own.root.rotation.y=Math.PI+v.orbit
      const distance=3.28*Math.max(1,.49/camera.aspect)
      camera.position.copy(focus).add(this.mouse.set(0,1.18,distance))
      camera.lookAt(this.aim.copy(focus).add(this.mouse.set(0,.969,0)))
    } else if(v.camera==='map') {
      const near=v.focus!==undefined
      const target=near?g.position(LENGTH[g.route]*v.focus!):g.position(LENGTH[g.route]*.489)
      if(!near)target.y=v.satellite?492:385
      // From the east the low sun rakes across every rib, and the summit stands against the sky.
      const turn=v.orbit+(v.satellite?0:near?.5:.42)
      const radius=(near?1180:3090)*clamp(v.zoom,.36,1.55)*Math.max(1,.72/camera.aspect)
      const from=this.mouse.set(Math.sin(turn),0,Math.cos(turn)).multiplyScalar(radius*(v.satellite?.05:.86))
      from.y=radius*(v.satellite?1.12:near?.56:.54);from.add(target)
      const ease=this.mapped?1-Math.exp(-v.dt*5):1
      this.mapped=true
      this.mapAim.lerp(target,ease);this.mapFrom.lerp(from,ease)
      camera.position.copy(this.mapFrom)
      camera.lookAt(this.mapAim)
      map.here.position.copy(g.position(p.s,p.x,26))
      map.here.scale.setScalar(clamp(camera.position.distanceTo(map.here.position)/2900,.2,1))
    } else if (v.camera==='air') {
      // The film ends exactly where play begins: the climber's own eyes at the trailhead.
      const {position,quaternion}=this.begin
      position.copy(g.position(p.s,p.x,cameraHeights.eyes))
      quaternion.setFromEuler(new Euler(clamp(v.pitch+this.incline*.86+.068,-1.34,1.34),this.heading+v.yaw,0,'YXZ'))
      this.gust=arrival.play(v.elapsed,v.dt,v.time,camera,this.own,this.begin).gust-1
      this.initial=true
    }
  }

  draw(p:Climber,v:View){
    this.frameCount++
    this.layout(v.quality,v.camera)
    const {camp,trail,rocks}=this.route
    camp.visible=p.s<138||v.camera==='fit'||v.camera==='air'
    camp.userData.crew.visible=v.others.length===0&&p.s<60&&v.camera!=='fit'
    if(camp.visible)camp.userData.wind(v.time,.6+.5*conditions(this.course,p.s,p.time).squall+(v.camera==='air'?this.gust:0))
    visibility(rocks,p.s,v.quality==='economy'?105:220)
    trail.update(p,v.time,.7)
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
    const zipping=v.task?.kind==='camp'&&v.task.step===1, left=(p.shelterUntil??0)-p.time
    const resting=zipping||left>0&&(v.camera==='eyes'||v.camera==='follow')
    this.door=zipping?v.task!.value:mix(this.door,left>1.1?1:0,1-Math.exp(-v.dt*3.4))
    if(resting)closeDoor(this.shelter,this.door)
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
    if(v.quality==='economy'||this.lastScale<.8){
      this.renderer.render(this.scene,this.camera)
      const {triangles,calls}=this.renderer.info.render
      this.totals={triangles,calls}
    }else{
      if(!this.post){this.post=new Post();this.sized=''}
      const {width,height}=this.renderer.domElement, size=width+'x'+height
      if(this.sized!==size){this.post.resize(width,height);this.sized=size}
      const near=v.camera==='eyes'||v.camera==='follow'
      this.totals=this.post.render(this.renderer,this.scene,this.camera,{clock:v.time%60,storm:this.route.air.storm.value,
        cold:near?clamp((36.2-p.temperature)/3.2,0,1):0,pulse:near?clamp((32-p.health)/32,0,1)*(.75+.25*Math.sin(v.time*5)):0,
        ao:v.camera!=='map'&&this.lastScale>=.9,blur:!!v.blur&&(near||v.camera==='air')&&this.lastScale>=.9,keep:v.camera==='air'?this.route.arrival.keep:0})
    }
  }

  dispose(){
    this.route?.dispose()
    disposeTree(this.scene)
    for(const tex of Object.values(this.assets)) if('dispose' in tex)tex.dispose()
    disposeModels(this.models)
    this.post?.dispose()
    this.env?.dispose()
    this.pmrem.dispose()
    this.sun.shadow.dispose()
    this.renderer.dispose()
  }
}
