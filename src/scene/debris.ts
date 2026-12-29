import {
  Color, DodecahedronGeometry, Group, InstancedMesh, Matrix4, MeshStandardMaterial, BufferAttribute,
  Quaternion, Euler, SRGBColorSpace, Vector3, Mesh, MeshBasicMaterial, DoubleSide,
} from 'three'
import { noise, randomSource, smooth } from './noise.ts'
import { Ground } from './ground.ts'
import { LENGTH } from '../../shared/route.ts'
import { rawGeometry } from './model.ts'
import type { Landscape } from './terrain.ts'

function stone(id: number, detail: number, blue: boolean) {
  const geo = new DodecahedronGeometry(1, detail)
  const p = geo.getAttribute('position'), uv = geo.getAttribute('uv')
  const colors: number[] = []
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const shape = 1 + noise(x * 1.73 + y * .6, z * 1.87 + id * 100) * .26
    const fracture = noise(x*7+id+y*.41,z*6-y*.3)
    const crest = .61 + x*.22 - z*.14 + .22*noise(x*3+id,z*4.5) + fracture*.092
    const r = blue ? (1-.28*Math.max(0,y))*Math.min(1.24, (shape+.08*fracture)/Math.max(.68,Math.abs(x),Math.abs(z),Math.abs(y))) : shape
    const yy = blue ? Math.min(y*1.16, crest) : Math.min(y * r, .77 + x * .16 - z * .11)
    p.setXYZ(i, x * r + y * .17, yy, z * r - y * .21)
    const shade= .72+.28*smooth(-.36,.48,y)
    colors.push(shade,shade,shade)
  }
  geo.computeVertexNormals()
  const normals = geo.getAttribute('normal')
  for(let i=0;i<p.count;i+=3) {
    const nx=Math.abs(normals.getX(i)),ny=Math.abs(normals.getY(i)),nz=Math.abs(normals.getZ(i))
    for(let n=i;n<i+3;n++){
      const x=p.getX(n), y=p.getY(n), z=p.getZ(n)
      uv.setXY(n,nx>nz && nx>ny ? z : x, ny>nx && ny>nz ? z : y*(blue?1.7:1))
      if(blue){
        const cap = smooth(.22,.78,y) * (.45+.55*smooth(.28,.89,normals.getY(n)))
        colors[n*3] = .48 + cap*1.97
        colors[n*3+1] = .75 + cap*.89
        colors[n*3+2] = .9 + cap*.61
      }
    }
  }
  geo.setAttribute('color',new BufferAttribute(new Float32Array(colors),3))
  return geo
}
export function debris(g: Ground, textures: Landscape) {
  const rng = randomSource(1447)
  const rock = textures.rock.clone(), ice = textures.ice.clone()
  rock.colorSpace = ice.colorSpace = SRGBColorSpace
  rock.needsUpdate = ice.needsUpdate = true
  const moraine = new MeshStandardMaterial({ map: rock, roughness: .93, vertexColors:true })
  const glacier = new MeshStandardMaterial({ map: ice, roughness: .47, vertexColors:true })
  glacier.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float cap = smoothstep(.64,1.55,vColor.r);
      diffuseColor.rgb = mix(diffuseColor.rgb * vec3(.68,.85,1.),vec3(.86,.93,1.) *(.65+.35*diffuseColor.b),cap);
      totalEmissiveRadiance += vec3(.025,.067,.10)*(.28+cap);`)
  }
  const root = new Group()
  const stones = [stone(42,0,false),stone(81,1,false)]
  const warm = [0xac9380,0x746e63,0xd3c8bb,0xdab393,0xe2ceab]
  const cold = [0x8296af,0xacb4bc,0xe4eeed,0x8e919b,0xb7aba2]
  for (let block = 0; block < 9; ++block) {
    const group = new Group()
    const start = block === 0 ? -18 : (block - .86) * 120
    for (let level = 0; level < 3; ++level) {
      const blue = level === 2
      if (blue && (block < 2 || block > 5)) continue
      const count = level === 0 ? (block === 0 ? 435 : 117) : (blue ? 22 : 32)
      const batch = new InstancedMesh(blue ? stone(15+block, 4, true) : stones[level], blue ? glacier : moraine, count)
      const matrix = new Matrix4()
      for (let i = 0; i < count; ++i) {
        const s = Math.min(LENGTH[g.route] + 38,start + rng() * (block === 0 ? 34 : 120))
        const q = g.q(s), big = level > 0
        const side = rng() < .5 ? -1 : 1
        const span = blue ? 12 + rng()*31 : big ? (block===0 ? 11 + rng()*25 : 8 + rng()**1.5 * 40) : rng()**2 * (block===0 ? 9 : 19) + .24
        let r = blue ? 2.8+rng()*5.4 : big ? .6 + rng()**2*3.6 : .032 + rng()**3*(.06+span*.10)
        if (g.route === 'free' && span < 30) r = Math.min(r,.18)
        if (block===0 && !big && span < 2.1) r *= .5
        if (g.gap(q) > .001 && span < 29) r = .00001
        const x = g.axis(q) + side*span
        const y = g.terrain(x,q)
        const stretch = blue ? .87+rng()*1.09 : .36+rng()*.66
        const rot = new Euler(rng()*.48,rng()*Math.PI*2,(rng()-.5)*.46)
        matrix.compose(new Vector3(x,y-r*.28,-q),new Quaternion().setFromEuler(rot),new Vector3(r*(.6+rng()*.8),r*stretch,r))
        batch.setMatrixAt(i,matrix)
        const palette = s < 180 ? warm : cold
        const color = blue ? new Color(0x9fbfde).lerp(new Color(0xf0ffff),rng()) : new Color(palette[Math.floor(rng()*palette.length)])
        if(!blue) color.multiplyScalar(1.28 + rng()*.62)
        batch.setColorAt(i,color)
      }
      batch.castShadow = level === 1
      batch.receiveShadow = true
      group.add(batch)
    }
    group.userData.begin = start
    group.userData.end = start + (block === 0 ? 34 : 120)
    root.add(group)
  }
  return root
}

// Individual heel and toe impressions follow the actual surface, including the trail bend.
export function tracks(g: Ground) {
  const rng = randomSource(737)
  const vertices: number[] = [], indices: number[] = []
  const length = LENGTH[g.route]
  for (let s = 17, count = 0; s < length; s += .79 + rng()*.11, count++) {
    const t = g.q(s)
    if (g.gap(t) > .01 || (rng() < .09)) continue
    const side = (count % 2 ? .118 : -.118) + Math.sin(s*.17)*.26 + Math.sin(s*.39)*.07
    const width = .079 + rng()*.019
    for (const [offset, depth] of [[.062,.10],[-.112,.052]]) {
      const first=vertices.length/3
      for(let i=0;i<8;i++) {
        const a=i*Math.PI*.25
        const u=Math.sin(a)*width, v=Math.cos(a)*depth+offset
        const p=g.position(s+v,side+u,.025)
        vertices.push(...p.toArray())
      }
      for(let j=1;j<7;j++)indices.push(first,first+j,first+j+1)
    }
  }
  return new Mesh(rawGeometry(vertices,indices),new MeshBasicMaterial({
    color:'#28486d',transparent:true,opacity:.32,side:DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,
  }))
}

export function visibility(root: Group, s: number, maxRange: number) {
  for(const m of root.children){
    const {begin,end} = m.userData
    m.visible = !Number.isFinite(begin) || (s >= begin-maxRange && s <= end+maxRange)
  }
}
