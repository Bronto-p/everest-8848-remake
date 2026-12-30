import { Group, Mesh, MeshBasicMaterial, Quaternion, SphereGeometry, Vector3, type Material } from 'three'
import { ARCHIVES, CACHES, CAMPS, CROSSINGS, LENGTH, STATIONS, altitude, type Course } from '../../shared/route.ts'
import type { Climber } from '../../shared/trek.ts'
import { Ground } from './ground.ts'
import { Flags, instrument, line, signBoard, tent } from './camp.ts'
import { dress, type Models } from './assets.ts'
import { Model, type P } from './model.ts'
import { visibility } from './debris.ts'

const red = '#e73712', gold = '#ffac15', steel = '#a8bccb', rubber = '#18293c'
export function nextAnchor(g:Ground,c:Course,s:number,x:number,dir:number){
  const length=LENGTH[c.route], span=9.4*length/1920
  const spacing=c.route==='free'?37:13
  const idx=Math.min(Math.floor((length-28.01)/spacing),Math.max(0,Math.round((s+dir*7-18)/spacing)))
  const peg=18+idx*spacing
  if(c.route!=='free'){
    for(const t of CROSSINGS[c.route]){
      const mid=t*length
      if(Math.abs(s-mid)>span+5&&Math.abs(peg-mid)>=10)continue
      const i=Math.max(-2,Math.min(2,Math.round((s+dir*4-mid)/(span/2))))
      const offset=c.twoBridges?(x<0?-.99:.99):0
      return g.position(mid+i*span/2,offset+dir*.98,1.08)
    }
  }
  return g.position(peg,1.57,.982)
}
function pin(k: Model, at: P, size = 1) {
  const [x,y,z] = at
  const rod = (a:number,b:number,r:number,color:string) => k.rod([x,y+a*size,z],[x,y+b*size,z],r*size,color)
  rod(-.38,.24,.036,rubber);rod(.24,.88,.03,red);rod(.88,1.06,.032,'#ebe9cf')
  rod(1.06,1.35,.027,red);rod(1.35,1.5,.035,gold);rod(1.5,1.54,.036,rubber)
  k.ring([x,y+size*1.08,z],.047,.012,steel)
}

function bridge(g: Ground, at: number, material: Material, offset=0) {
  const k = new Model(), span = 9.4 * LENGTH[g.route] / 1920
  const section = (s: number, x: number, dy: number) => g.position(s, x+offset, dy).toArray()
  for (const side of [-1,1]) {
    const rail: P[] = [], cable: P[] = []
    for(let i=0; i<=20; i++) {
      const s = at + (i/10-1)*span
      rail.push(section(s,side*.88,.11))
      cable.push(section(s,side*.98,1.08-.05*Math.sin(i/5*Math.PI)))
      if(i%5===0) {
        const base=section(s,side*.98,.07)
        pin(k,base,.92)
        k.rod(section(s,side*.91,.095),base,.04,rubber)
      }
    }
    k.tube(rail,.055,steel,36,6)
    k.tube(rail.map(([x,y,z]):P=>[x,y-.15,z]),.036,rubber,36,6)
    k.tube(cable,.020,gold,40,6)
    k.tube(cable.map(([x,y,z]):P=>[x,y-.44,z]),.012,'#f76a22',40,5)
    for(let i=0;i<20;i++){
      const [x,y,z]=rail[i]
      k.rod([x,y-.15,z],rail[i+1],.019,steel)
      if(i%2===0)k.rod(rail[i],cable[i],.006,'#7d8287')
    }
    for (const direction of [-1,1]) {
      if (offset && side*offset<0)continue
      const s=at+span*direction
      const end = section(s+direction*1.4,side*1.84,-.02)
      k.rod(section(s,side*.98,1.16),end,.02,red)
      k.rod([end[0],end[1]-.38,end[2]],[end[0],end[1]+.17,end[2]],.057,rubber)
    }
  }
  for(let i=0;i<=36;i++){
    const s=at+span*(2*i/36-1)
    const a=section(s,-.9,.115),b=section(s,.9,.115)
    k.rod(a,b,.054,i%9===0?gold:steel,.054,4)
    for(const side of [-1,1]){
      k.rod(section(s,side*.828,.115),section(s,side*.924,.115),.073,rubber,.073,6)
      const bolt = section(s,side*.88,.115)
      k.box([bolt[0],bolt[1]+.06,bolt[2]],[.051,.021,.049],'#e2e2d3')
    }
  }
  const mesh = k.mesh(material)
  mesh.castShadow=mesh.receiveShadow=true
  mesh.userData.begin=at-span
  mesh.userData.end=at+span
  return mesh
}
function routeLines(g: Ground, material: Material, double:boolean, models: Models) {
  const items = new Group()
  let flags: Flags
  const length=LENGTH[g.route], spacing=g.route==='free' ? 37 : 13
  for(let low=18;low<length-10;low+=spacing*8){
    const k=new Model()
    let prev = 0
    for(let j=0;j<=8;j++){
      const s=low+spacing*j
      if(s>=length-9)break
      if(CROSSINGS[g.route].some(t=>Math.abs(s-length*t)<10)){prev=0;continue}
      const p=g.position(s,1.57,-.05)
      pin(k,p.toArray(),.96)
      if (j%3===0) {
        k.ribbon([[p.x,p.y+1.39,p.z],[p.x+.18,p.y+1.43,p.z+.03],[p.x+.4,p.y+1.36,p.z+.09]],[0,-.24,0],red)
      }
      if(prev&&g.route!=='free') {
        const line: P[]=[]
        for(let i=0;i<=8;i++) {
          const t=i/8
          line.push(g.position(prev+spacing*t,1.57,.96-.24*Math.sin(Math.PI*t)).toArray())
        }
        k.tube(line,.021,gold,14,4)
      }
      prev=s
    }
    const m=k.mesh(material)
    m.userData.begin=low
    m.userData.end=low+spacing*8
    m.castShadow=true
    items.add(m)
  }
  if(g.route!=='free') for(const t of CROSSINGS[g.route]){
    for(const offset of double?[-.99,.99]:[0])items.add(bridge(g,t*length,material,offset))
  }
  // High camps: a pair of tents, a stocked cache and a name board, thinning out with altitude.
  const supply=dress(models.camp.case.material,{tint:'#b5380f',snow:.8}), bottles=dress(models.camp.oxygen.material)
  CAMPS[g.route].forEach((camp,i)=>{
    const s=length*camp.at, group=new Group()
    group.userData.begin=group.userData.end=s
    const put=(o:Mesh|Group,x:number,ds:number,turn:number,scale:number,sink=.04)=>{
      o.position.copy(g.position(s+ds,x,-sink))
      const dx=g.position(s+ds,x+1).sub(g.position(s+ds,x-1)), dz=g.position(s+ds-1,x).sub(g.position(s+ds+1,x))
      const up=dz.cross(dx).normalize().lerp(new Vector3(0,1,0),.25).normalize()
      o.quaternion.setFromUnitVectors(new Vector3(0,1,0),up).multiply(new Quaternion().setFromAxisAngle(new Vector3(0,1,0),turn));o.scale.setScalar(scale)
      o.traverse(m=>{if(m instanceof Mesh)m.castShadow=m.receiveShadow=true})
      group.add(o)
    }
    const side=i%2?1:-1, pair=['#dc8a08','#c8280e']
    put(tent(models,pair[i%2],.75),side*5.6,3.2,side*-1.05,.92,.13)
    if(i<4)put(tent(models,pair[(i+1)%2],.75),side*6.4,-4.4,side*-1.5,.88,.13)
    if(i<3)put(tent(models,'#1f5f9c',.8),-side*7.4,6,side*1.1,.84,.13)
    put(new Mesh(models.camp.case.geometry,supply),side*3.1,.6,.5,.9)
    put(new Mesh(models.camp.case.geometry,supply),side*3.7,1.6,-.3,.86)
    put(new Mesh(models.camp.oxygen.geometry,bottles),side*3.2,-1,side*.4,.95)
    const board=signBoard(camp.name,Math.round(altitude({route:g.route,mission:'climb',seed:0},s))+' m'), post=new Model()
    const at=g.position(s+4.5,-side*2.7)
    post.rod([0,-.5,0],[0,1.95,0],.036,rubber,.032)
    const stand=post.mesh(material)
    board.position.set(0,1.62,.07);board.scale.setScalar(.72)
    const sign=new Group();sign.add(stand,board)
    sign.position.copy(at);sign.rotation.y=side*-.22
    stand.castShadow=true
    group.add(sign)
    items.add(group)
  })
  const peak = new Model(), p = g.position(length,1.72)
  peak.rod([p.x,p.y-.65,p.z],[p.x,p.y+3.1,p.z],.05,rubber,.031)
  const tip = new Vector3(p.x,p.y+3,p.z)
  const spans = [{from:tip,to:g.position(length-9,-6.5,.12),count:16,droop:.12,size:.36},{from:tip,to:g.position(length-1,4.3,.12),count:9,droop:.14,size:.36}]
  for(const s of spans)line(peak,s.from,s.to,s.droop)
  flags = new Flags(spans)
  const board = signBoard('珠 穆 朗 玛','8 848.86 m')
  board.position.set(p.x,p.y+1.78,p.z+.14)
  const marker=peak.mesh(material)
  marker.castShadow=true
  for (const obj of [marker,board,flags.mesh]) {
    obj.userData.begin=obj.userData.end=length
    items.add(obj)
  }
  return {items,flags}
}

function recorder() {
  const m = new Model()
  m.box([0,.31,0],[.66,.49,.54],gold,.057)
  m.box([0,.58,0],[.685,.096,.56],rubber,.02)
  for(const x of [-.23,.23]) m.box([x,.33,0],[.046,.59,.582],rubber,.008)
  m.rod([0,.592,0],[0,1.72,0],.019,steel)
  m.rod([0,1.46,0],[0,1.735,0],.047,red)
  return m.build()
}
/** A weathered find beside the trail: a small cairn with a brass plate, and a glint that dies once read. */
function relic(models:Models,plate:Mesh){
  const o=new Group(), pile=new Mesh(models.camp.cairn.geometry,dress(models.camp.cairn.material,{snow:.4}))
  pile.scale.setScalar(.82);pile.castShadow=pile.receiveShadow=true
  plate.position.set(0,.36,.40);plate.rotation.x=-.42;plate.scale.setScalar(.42)
  o.add(pile,plate)
  return o
}
export class Trail {
  root: Group
  private markers: { object: Group; lamp: MeshBasicMaterial; index: number }[] = []
  private recovery: boolean
  private relics: { object: Group; lamp: MeshBasicMaterial }[] = []
  private flags: Flags
  constructor(g: Ground, c: Course, material: Material, models: Models) {
    const {items,flags}=routeLines(g,material,!!c.twoBridges,models)
    this.root=items;this.flags=flags
    this.recovery=c.mission==='recovery'
    const stations=this.recovery ? CACHES : STATIONS.map(t=>t*LENGTH[c.route])
    const model = this.recovery ? recorder() : instrument()
    stations.forEach((s,index)=>{
      const object=new Group()
      object.position.copy(g.position(s, this.recovery ? -1.4 : -2))
      object.userData.begin=object.userData.end=s
      const device=new Mesh(model,material)
      device.castShadow=device.receiveShadow=true
      const lamp = new MeshBasicMaterial({ color:'#ff6720' })
      const beacon=new Mesh(new SphereGeometry(.09,8,6),lamp)
      beacon.position.y=this.recovery?1.83:4.02
      const board=signBoard((this.recovery?'记录仪 ':'中继站 ')+(index+1),Math.round(altitude(c,s))+' m')
      board.position.set(0,this.recovery?1.16:2.83,.12)
      board.scale.setScalar(.7)
      object.add(device,beacon,board)
      this.markers.push({object,lamp,index})
      this.root.add(object)
    })
    if(!this.recovery)ARCHIVES.forEach(([ratio,x],i)=>{
      const s=ratio*LENGTH[c.route], object=relic(models,signBoard('山史 '+'一二三四五六七八九'[i],''))
      object.position.copy(g.position(s,x,-.05));object.rotation.y=x>0?-.7:.7
      object.userData.begin=object.userData.end=s
      const lamp=new MeshBasicMaterial({color:'#ffcf6a'}), glint=new Mesh(new SphereGeometry(.045,10,8),lamp)
      glint.position.y=1.12
      object.add(glint)
      this.relics.push({object,lamp})
      this.root.add(object)
    })
  }
  update(body: Climber, time: number, gust = 1) {
    this.flags.update(time,gust+.5)
    visibility(this.root,body.s,190)
    this.relics.forEach(({object,lamp},i)=>{
      const read=Boolean(body.archives&(1<<i)), glint=object.children[2]
      glint.visible=!read
      glint.position.y=1.12+.05*Math.sin(time*2+i)
      lamp.color.setRGB(2.4,1.7,.7).multiplyScalar(.7+.5*Math.sin(time*3.4+i))
    })
    for(const {object,lamp,index} of this.markers) {
      const used = Boolean((this.recovery ? body.caches : body.samples) & (1<<index))
      if(used && this.recovery)object.visible=false
      lamp.color.setHex(used ? 0x26f7ac : Math.sin(time*5)>0 ? 0xff5004 : 0xffdc38)
    }
  }
}
