import { BufferAttribute, Color, Group, Mesh, MeshBasicMaterial, SphereGeometry, type Texture } from 'three'
import { Model, paint, rawGeometry, type P, woven } from './model.ts'
import { coal, gold, silver, slate } from './alpine-kit.ts'

/** Looking out from a freestanding expedition bivouac, facing local -Z. */
export function bivouac(fabric: Texture) {
  const tent = new Group()
  const shell = new Model(), interior = new Model(), fixings = new Model()
  const angle = (i:number) => -Math.PI/2 + Math.PI*i/48
  function skin(i:number,j:number): P {
    const a=angle(i)
    const r=(1.03-.19*j/12)*(1-.013*Math.sin(3.8*j+2.9*i))
    return [Math.sin(a)*r,-.565+Math.cos(a)*r*1.39,.38-j*.145]
  }
  const cloth=['#d6550a','#ed901b','#f4a52b','#ef8d19','#e58118','#d35a11']
  for(let panel=0;panel<6;panel++) {
    const points:number[]=[], faces:number[]=[]
    for(let j=0;j<=12;j++)for(let i=0;i<=8;i++){
      const n=j*9+i
      points.push(...skin(i+8*panel,j))
      if(i<8&&j<12)faces.push(n,n+1,n+9,n+9,n+1,n+10)
    }
    shell.add(rawGeometry(points,faces),cloth[panel])
    const seam:P[]=Array.from({length:13},(_,i)=>skin(panel*8,i))
    fixings.tube(seam,.012,coal,17,5)
  }
  for (let j of [4,8,12]){
    const arc:P[]=Array.from({length:17},(_,i)=>skin(i*3,j))
    fixings.tube(arc,.019,coal,38)
    for(const [i,n] of arc.entries()){
      if(i>=16||i%2)continue
      fixings.rod(n,arc[i+1],.024,'#ad4211')
    }
  }
  const rim:P[]=[],flap:P[]=[]
  const verts:number[]=[],faces:number[]=[]
  for(let i=0;i<=48;i++){
    const a=angle(i)
    const x=Math.sin(a)*.756,y=-.55+1.047*Math.cos(a),z=-1.29+.07*Math.cos(a*2)
    rim.push([x,y,z])
    flap.push([x*.951,y*.89-.057,z+.033])
    const n=i*2
    verts.push(...skin(i,12),x,y,z)
    if(i<48)faces.push(n,n+1,n+2,n+2,n+1,n+3)
  }
  shell.add(rawGeometry(verts,faces),'#ed7523')
  fixings.tube(rim,.051,'#a94110',54)
  fixings.tube(flap,.014,coal,55,7)
  fixings.tube(flap.map(([x,y,z]):P=>[x*1.02,y+.007,z+.02]),.0045,silver,50,5)
  for(let i=0;i<46;i+=3)fixings.rod(flap[i],flap[i+1],.0145,'#f7a730')
  fixings.box([0,-.577,-.64],[2.29,.074,1.87],'#212b34')
  fixings.rod([-.96,-.542,-1.277],[.96,-.542,-1.277],.058,coal)
  for(let i=0;i<9;i++){
    const x=-.65+i*.14
    fixings.rod([x,-.536,-.52],[x,-.536,-1.28],.072,'#344656')
  }
  for(const s of [-1,1]){
    fixings.tube([[.45*s,.28,-1.247],[.445*s,.19,-1.215],[.481*s,.149,-1.185],[.49*s,.22,-1.216]],.007,coal)
    fixings.ring([.462*s,.257,-1.226],.021,.004,silver)
    shell.rod([s*.779,-.588,-1.25],[s*.858,-.46,-.126],.113,'#b34b18',.115,16)
    for(const z of [-1.058,-.67,-.31]) fixings.ring([s*.797,-.521,z],.117,.016,slate,[.11,0,0],[1,1,1])
  }
  // Folded sleeping bag and buckled compression straps.
  for(let j=0;j<6;j++){
    const z=-1.08+.093*j
    shell.oval([-.553,-.434,z],[.248,.143,.096],'#ae3012',[0,.06,.07],18)
  }
  for(const z of [-.98,-.72])fixings.ring([-.554,-.425,z],.157,.019,coal,[0,0,0],[1.59,1,1])
  fixings.box([-.62,-.33,-.71],[.072,.04,.082],silver,.01)
  // Vacuum flask and cup.
  interior.rod([.521,-.481,-1.012],[.52,-.205,-1.012],.066,'#0c576f',.064,24)
  interior.rod([.521,-.23,-1.012],[.52,-.174,-1.012],.066,silver,.055,24)
  interior.rod([.52,-.175,-1.012],[.52,-.121,-1.012],.057,coal,.058,24)
  interior.rod([.327,-.466,-.97],[.327,-.352,-.97],.064,'#b78237',.069,22)
  interior.ring([.327,-.352,-.97],.067,.005,silver,[Math.PI/2,0,0])
  interior.rod([.327,-.352,-.97],[.327,-.351,-.97],.061,'#603113',.061,22)
  interior.ring([.396,-.402,-.969],.035,.008,'#c49353')
  // Lamp clipped to the tent hoop.
  const bulb = new Mesh(new SphereGeometry(.054,15,12),new MeshBasicMaterial({color:'#ffebac'}))
  bulb.position.set(.28,.323,-.83)
  bulb.scale.set(1,1.22,1)
  fixings.rod([.28,.37,-.83],[.28,.657,-.83],.005,coal)
  fixings.ring([.28,.43,-.83],.025,.005,silver)
  for(const y of [.248,.378])interior.rod([.28,y,-.83],[.28,y+.023,-.83],.057,gold,.059,17)
  const clothMat=woven(fabric,1.32)
  clothMat.emissive.set('#6b2406')
  clothMat.emissiveIntensity=.85
  const leaves=[-1,1].map(side=>{
    const mesh=doorLeaf(side)
    mesh.material=clothMat
    tent.add(mesh)
    return mesh
  })
  const pull=new Model()
  pull.box([0,0,0],[.030,.050,.016],silver,.004);pull.rod([0,-.02,.012],[0,-.085,.018],.009,'#ff8a2a',.007,10)
  const slider=pull.mesh(paint(.35,.5))
  tent.add(slider)
  tent.userData.door={leaves,slider}
  tent.add(shell.mesh(clothMat),interior.mesh(paint(.4,.32)),fixings.mesh(paint()),bulb)
  return tent
}

const ACROSS=14, UP=18, BASE=-.553, RISE=1.60
/** Half width of the doorway at a height fraction. */
const jamb=(t:number)=>.742*Math.sqrt(Math.max(0,1-Math.pow(Math.max(0,(BASE+t*RISE+.55)/1.047),2)))
function doorLeaf(side:number){
  const top=.985*1.047/RISE, points:number[]=[], faces:number[]=[], colors:number[]=[]
  const cloth=new Color('#e8791a'), tape=new Color('#20262e'), teeth=new Color('#c9cfd4'), c=new Color()
  for(let j=0;j<=UP;j++)for(let i=0;i<=ACROSS;i++){
    points.push(0,BASE+top*j/UP*RISE,-1.24)
    c.copy(i===ACROSS?teeth:i>=ACROSS-1?tape:cloth);colors.push(c.r,c.g,c.b)
    if(i<ACROSS&&j<UP){const n=j*(ACROSS+1)+i;faces.push(n,n+1,n+ACROSS+1,n+ACROSS+1,n+1,n+ACROSS+2)}
  }
  const g=rawGeometry(points,faces)
  g.setAttribute('color',new BufferAttribute(new Float32Array(colors),3))
  const mesh=new Mesh(g)
  mesh.userData={side,top}
  mesh.frustumCulled=false
  return mesh
}
/** 0 leaves both halves gathered at the jambs, 1 zips them shut from the sill to the peak. */
export function closeDoor(tent:Group,amount:number){
  const {leaves,slider}=tent.userData.door as {leaves:Mesh[];slider:Mesh}
  if(tent.userData.closed===amount)return
  tent.userData.closed=amount
  const ease=(v:number)=>{const k=Math.min(1,Math.max(0,v));return k*k*(3-2*k)}
  for(const leaf of leaves){
    const {side,top}=leaf.userData as {side:number;top:number}, at=leaf.geometry.getAttribute('position') as BufferAttribute
    for(let j=0;j<=UP;j++){
      const t=top*j/UP, w=jamb(t)*1.01, shut=ease((amount*1.55-j/UP)/.55), reach=w*(.17+.83*shut)
      for(let i=0;i<=ACROSS;i++){
        const u=i/ACROSS, narrow=i===ACROSS?0:i===ACROSS-1?.028:u*.94
        const x=i>=ACROSS-1?w-reach+narrow:w-reach*narrow
        const fold=Math.sin(u*21+j*.24)*(.044*(1-shut)+.007)*(1-u*.2)+.013*Math.sin(j*.9+u*5)
        at.setXYZ(j*(ACROSS+1)+i,side*x,BASE+t*RISE,-1.235+fold*(i>=ACROSS-1?.25:1))
      }
    }
    at.needsUpdate=true
    leaf.geometry.computeVertexNormals()
  }
  const h=Math.min(1,Math.max(0,(amount*1.55-.27)/1.28))
  slider.position.set(0,BASE+leaves[0].userData.top*RISE*h*.94+.02,-1.215)
}
