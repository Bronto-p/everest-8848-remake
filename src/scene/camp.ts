import { Group, Mesh, MeshBasicMaterial, PlaneGeometry, CanvasTexture, SRGBColorSpace, type Material } from 'three'
import { Model, rawGeometry, type P } from './model.ts'
import { Ground } from './ground.ts'
import { randomSource } from './noise.ts'

const accent = '#f47925', black = '#232c37', alloy = '#9ba8ac'
const flagColors = ['#b32622', '#097f86', '#e8ac1b', '#f6f0dd', '#26518d']
const tau = Math.PI * 2
const rad = Math.PI / 180

export function tentModel(primary = '#ffaf20', trim = '#ed511a') {
  const k = new Model(), h = 1.92
  function fabric(u: number, v: number): P {
    const a = u * tau, b = v * Math.PI * .5
    const seam = Math.abs(Math.sin(4 * a))
    const r = Math.cos(b) * (1 - .085 * seam * Math.sin(Math.PI * v) - .047 * Math.sin(v * 5.8))
    const ripple = Math.sin(a * 38 + b * 2) * .012 * (1 - v)
    const y = Math.sin(b) * h + .015 * Math.sin(a * 8) * (1 - v)
    return [Math.sin(a) * (r + ripple) * 1.95, y, Math.cos(a) * (r + ripple) * 1.77]
  }
  for (let section = 0; section < 8; section++) {
    const v: number[] = [], f: number[] = [], colors: number[] = []
    for (let j = 0; j <= 14; j++) for (let i = 0; i <= 8; i++) {
      const p = fabric((section + i / 8) / 8, j / 14)
      v.push(...p)
      const n = j * 9 + i
      if (j < 14 && i < 8) f.push(n, n + 1, n + 9, n + 9, n + 1, n + 10)
      const tint = (i === 0 || i === 8 ? .79 : 1) * (.61 + .39 * Math.min(1, j * .17))
      colors.push(tint, tint, tint)
    }
    const g = rawGeometry(v, f)
    const attr = g.getAttribute('normal').clone()
    for (let i = 0; i < colors.length; i += 3) attr.setXYZ(i / 3, colors[i], colors[i+1], colors[i+2])
    g.setAttribute('color', attr)
    k.add(g, [2, 5].includes(section) ? trim : primary)
    const rib = Array.from({ length: 11 }, (_, i) => fabric(section / 8, i / 10))
    k.tube(rib, .025, black, 15)
    const outer = rib.map(([x, y, z]): P => [x * 1.013, y * 1.008, z * 1.013])
    k.tube(outer, .012, '#d8d4bd', 15)
    for (const i of [2, 4, 6, 8]) k.rod(outer[i], outer[i + 1], .029, trim, .026)
    const [x,,z] = rib[0]
    const stake: P = [x * 1.38, -.03, z * 1.38]
    k.tube([rib[4], [x * 1.13, .476, z * 1.13], stake], .006, '#fab958', 6, 4)
    k.rod([stake[0],-.29,stake[2]], [stake[0],.18,stake[2]], .022, black)
  }
  k.loft([[-.48,2.09,1.91],[0,2.015,1.845],[.12,1.976,1.84],[.19,1.97,1.814]], black, 32, .015)
  k.loft([[1.875,.44,.38],[1.972,.27,.22],[2.01,.05,.05]], trim, 18)
  // Weather hood, recessed mesh door and piping.
  const arch: P[] = [[-.68,.06,1.73],[-.64,.77,1.56],[-.48,1.2,1.34],[0,1.43,1.24],[.48,1.2,1.34],[.64,.77,1.56],[.68,.06,1.73]]
  const edge: P[] = arch.map(([x,y,z]) => [x*.92, y*.89+.005, z+.49])
  for (let i=0;i<arch.length-1;i++) {
    const a = arch[i], b=arch[i+1], c=edge[i+1], d=edge[i]
    k.add(rawGeometry([...a,...b,...c,...d],[0,1,2,0,2,3]), trim)
    k.add(rawGeometry([...d,...c,0,.04,2.25],[0,1,2]), '#202836')
  }
  k.tube(arch,.034,black,19)
  k.tube(edge,.029,'#382426',19)
  k.tube([[0,.05,2.27],[0,.68,2.05],[0,1.28,1.75]],.012,'#abab9a')
  k.rod([-.72,.032,2.22],[.72,.032,2.22],.053,trim)
  k.rod([0,1.19,1.813],[0,1.03,1.92],.019,'#fcc548')
  for (const sign of [-1,1]) {
    k.box([.31*sign,.79,2.005],[.35,.21,.019],'#eec573',.013,[-.42,0,0])
    k.box([.31*sign,.786,2.02],[.012,.217,.022],black,0,[-.42,0,0])
  }
  return k.build()
}

function cargo(color: string) {
  const k = new Model()
  k.box([0,.205,0],[.86,.41,.49],color,.047)
  k.box([0,.437,0],[.9,.095,.525],black,.032)
  k.box([0,.487,0],[.82,.032,.45],color,.018)
  for (const sign of [-1,1]) {
    const x = sign * .32
    k.box([x,.254,0],[.048,.514,.536],black,.012)
    k.box([x,.374,.27],[.083,.122,.026],alloy,.008)
    k.box([x,.383,.29],[.047,.052,.013],black)
    k.box([x,.194,-.255],[.1,.11,.025],alloy)
    k.box([sign*.441,.242,0],[.05,.11,.18],black,.014)
  }
  k.box([0,.247,.253],[.24,.104,.012],'#ddd8bd')
  for(let i=0;i<5;i++) k.box([i*.027-.054,.24,.263],[.012,.055,.008],black)
  return k.build()
}
export function instrument() {
  const k = new Model()
  for(let i=0;i<3;i++) {
    const a=tau*i/3
    k.rod([.87*Math.sin(a),-.27,.87*Math.cos(a)],[0,1.3,0],.035,alloy)
    k.rod([Math.sin(a)*.47,.42,Math.cos(a)*.47],[0,.79,0],.016,black)
  }
  k.rod([0,0,0],[0,3.9,0],.046,alloy,.023)
  k.box([0,1.18,0],[.39,.43,.29],accent,.034)
  k.box([0,1.2,.156],[.29,.18,.02],black,.006)
  k.box([0,1.26,.174],[.22,.028,.015],'#b3eadf')
  for(let j=0;j<5;j++) k.rod([0,1.52+.044*j,0],[0,1.549+.044*j,0],.135,'#faf8ea')
  k.box([0,2.08,.28],[.91,.54,.05],alloy,0,[-.68,0,0])
  for(let x=0;x<6;x++)for(let y=0;y<4;y++) {
    const d = (y-1.5)*.128
    k.box([(x-2.5)*.144,2.102+d*.78,.307-d*.63],[.138,.12,.02],'#23376c',0,[-.68,0,0])
  }
  k.tube([[-.35,2,.28],[-.36,1.75,.21],[-.21,1.55,.05],[0,1.30,.08]],.016,black)
  k.rod([-.36,3,0],[.36,3,0],.019,black)
  k.rod([0,3.6,0],[0,3.9,0],.033,accent)
  for(let i=0;i<3;i++) {
    const a=tau*i/3, x=Math.sin(a)*.31, z=Math.cos(a)*.31
    k.rod([0,3.8,0],[x,3.8,z],.014,black)
    k.oval([x,3.8,z],[.077,.071,.074],black)
  }
  return k.build()
}
export function pennants(k: Model, a: P, b: P, count: number, droop = .45, size = .43) {
  function point(t: number): P {
    return [a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t - droop * Math.sin(Math.PI*t),a[2]+(b[2]-a[2])*t]
  }
  k.tube([a,point(.4),point(.72),b],.008,'#574842',14,4)
  for (let i=0;i<count;i++) {
    const start=(i+.1)/count
    const end=(i+.84)/count
    const u=point(start),v=point(end)
    const verts:number[]=[],faces:number[]=[]
    for (let row=0;row<=4;row++) for(let col=0;col<=4;col++) {
      const s=row/4,t=col/4, wobble=.065*Math.sin(5*s+6*t+i*9)*s
      verts.push(u[0]+(v[0]-u[0])*t+.07*s+wobble,u[1]+(v[1]-u[1])*t-s*size+wobble*.55,u[2]+(v[2]-u[2])*t+.26*s+wobble)
      const p=row*5+col
      if (row<4&&col<4)faces.push(p,p+1,p+5,p+1,p+6,p+5)
    }
    k.add(rawGeometry(verts,faces),flagColors[i%5])
  }
}

export function signBoard(text: string, sub: string) {
  const c = document.createElement('canvas')
  c.width = 640; c.height = 206
  const ctx=c.getContext('2d')!
  ctx.fillStyle='#1e303e';ctx.fillRect(0,0,640,206)
  ctx.fillStyle='#f19743';ctx.fillRect(0,0,14,206)
  ctx.fillStyle='#f5f2e4';ctx.textAlign='center'
  ctx.font='bold 70px "PingFang SC", sans-serif';ctx.fillText(text,325,91)
  ctx.fillStyle='#f4bd72';ctx.font='bold 49px "DIN Alternate", sans-serif';ctx.fillText(sub,325,170)
  const texture=new CanvasTexture(c)
  texture.colorSpace=SRGBColorSpace
  texture.anisotropy=4
  const sign=new Mesh(new PlaneGeometry(1.62,.52),new MeshBasicMaterial({map:texture}))
  const reverse=new Mesh(sign.geometry,sign.material)
  reverse.rotation.y=Math.PI
  reverse.position.z=-.014
  sign.add(reverse)
  return sign
}
export function baseCamp(g: Ground, material: Material) {
  const group = new Group()
  const random = randomSource(482101)
  const gold = tentModel(), red = tentModel('#e94f23','#bb3017')
  const blue = tentModel('#2872a6','#153150')
  const cases = [cargo('#ac4622'),cargo('#74795e'),cargo('#efae32')]
  const tent: [number,number,number,number,number][]=[
    [-5.1,6.6,1,0,43],[5.6,7.1,1.11,1,-58],[-8.8,13.1,.89,1,24],[8.5,15,1,0,-31],
    [-5.3,18.5,.78,2,14],[13,8.7,.78,2,-11],[-13.7,8,.9,0,43],[-14,18,.96,0,30],
    [9,24,.8,1,33],[-7,-4.5,1,0,120],[6.4,-6,1.04,2,-170],[-.7,-12,1.19,1,-179],
  ]
  const kit = new Model()
  for (const [x,s,scale,id,spin] of tent) {
    const p = g.position(s,x,-.05)
    kit.add([gold,red,blue][id].clone(),0xffffff,p.toArray(),[0,spin*rad,0],[scale,scale,scale])
  }
  for (let i=0;i<14;i++) {
    const s = i<6 ? 3.2+(i%3)*.35 : 13+random()*8
    const x = (i%2===0?-1:1)*(i<6?2.45+Math.floor(i/2)*1.35:2.8+random()*2.7)
    const p = g.position(s,x,-.013)
    const angle = (random()-.5)*.73
    kit.add(cases[i%3].clone(),0xffffff,p.toArray(),[0,angle,0])
    if(i%4===0)kit.add(cases[(i+1)%3].clone(),0xffffff,[p.x,p.y+.49,p.z],[0,angle+.05,0],[.88,.88,.88])
  }
  const mast = g.position(10.2,3.32)
  kit.add(instrument(),0xffffff,mast.toArray(),[0,-.51,0])
  const post = g.position(12.5,-3.4)
  kit.rod([post.x,post.y-.35,post.z],[post.x,post.y+4.65,post.z],.053,black,.035)
  const back = g.position(20.8,4.5)
  kit.rod([back.x,back.y-.22,back.z],[back.x,back.y+4.3,back.z],.045,black)
  const side = g.position(6,-8.6)
  kit.rod([side.x,side.y-.22,side.z],[side.x,side.y+3.5,side.z],.055,black)
  const top: P = [post.x,post.y+4.52,post.z]
  const silk = new Model()
  pennants(silk,top,[side.x,side.y+3.35,side.z],15,.75,.51)
  pennants(silk,top,[back.x,back.y+4.27,back.z],17,.6,.45)
  const flags = silk.mesh(material)
  flags.castShadow = true
  const pos = flags.geometry.getAttribute('position')
  const original = pos.array.slice()
  group.userData.wind = (time:number) => {
    for(let i=0;i<pos.count;i++){
      const k = i*3
      const phase = time*2.6 + original[k]*1.5 + original[k+2]*.35
      pos.setXYZ(i,original[k]+.032*Math.sin(phase),original[k+1]+.041*Math.cos(phase*1.4),original[k+2]+.094*Math.sin(phase*2.1+original[k+1]*4))
    }
    pos.needsUpdate=true
  }
  const sign = signBoard('珠峰大本营','5 200 m   /   BASE CAMP')
  sign.position.copy(post)
  sign.position.y += 1.67; sign.position.z += .09
  sign.rotation.y = .07
  kit.box([post.x,post.y+1.67,post.z],[1.71,.62,.134],'#69563b',.03,[0,.07,0])
  const gear = kit.mesh(material)
  gear.castShadow = gear.receiveShadow = true
  group.add(gear,sign,flags)
  return group
}
