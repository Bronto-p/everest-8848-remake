import {
  Box3, BufferAttribute, BufferGeometry, Group, Mesh, RepeatWrapping, ShaderMaterial,
  Sphere, TextureLoader, Vector3,
} from 'three'
import { type Air, skyCommon } from './sky.ts'
import { Ground, DEPTH } from './ground.ts'
import { noise, smooth } from './noise.ts'
import { CROSSINGS, type Route } from '../../shared/route.ts'

const loader = new TextureLoader()
async function mat(name: string) {
  const texture = await loader.loadAsync('./art/' + name + '.webp')
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.anisotropy = 4
  return texture
}
export async function mountains() {
  const [data, rock, snow, ice, dirt, shell] = await Promise.all([
    fetch('./art/massif.bin').then(r => {
      if (!r.ok) throw Error('无法读取地形')
      return r.arrayBuffer()
    }),
    mat('gneiss'), mat('firn'), mat('ice'), mat('moraine'), mat('shell'),
  ])
  return { map: new Uint16Array(data), rock, snow, ice, dirt, shell }
}
export type Landscape = Awaited<ReturnType<typeof mountains>>

function surfaceShader(air: Air, textures: Pick<Landscape, 'rock' | 'snow' | 'ice' | 'dirt'>) {
  return new ShaderMaterial({
    uniforms: { ...air, rock: { value: textures.rock }, snow: { value: textures.snow },
      ice: { value: textures.ice }, dirt: { value: textures.dirt } },
    vertexShader: `
      attribute vec4 detail;
      varying vec3 world, slope;
      varying vec4 site;
      void main(){
        world = position; slope = normal; site = detail;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: skyCommon + `
      uniform sampler2D snow, rock, ice, dirt;
      varying vec3 world, slope;
      varying vec4 site;
      void main() {
        vec3 eye = world - cameraPosition;
        float dist = length(eye);
        vec3 v = eye / dist;
        vec3 N = normalize(slope);
        vec3 flatN = normalize(cross(dFdx(world),dFdy(world)));
        N = normalize(mix(N, flatN, mix(.06,.31,smoothstep(.7,.95,1.-N.y))));
        float farMix = smoothstep(28.,490.,dist);
        vec2 planar = world.xz;
        vec2 cliff = vec2(world.x + world.z*.54, world.y*.93 - world.z*.27 + world.x*.14);
        float grain = texture2D(cloud,planar*.0046).r;
        float small = texture2D(cloud,cliff*.030).r;
        float moraine = (1.-smoothstep(38.,46.,world.y+grain*31.+small*18.));
        float wall = 1.-smoothstep(.25,.82,N.y);
        vec3 stone = texture2D(rock,cliff*.052+grain*.055).rgb;
        vec3 grit = texture2D(dirt,planar*.22 + wall*.15*cliff).rgb;
        vec3 shelf = texture2D(ice,vec2(world.x*.8+world.z*.34,world.y-world.z*.18)*.095).rgb;
        vec3 crust = texture2D(snow,planar*.143).rgb;
        float rockStrata = texture2D(rock,cliff*.0085).r;
        float gritShade = dot(grit,vec3(.4,.45,.15));
        float tex = stone.r*.39 + rockStrata*.35 + small*.26;
        float grooves = .5+.5*sin((world.y+.28*world.x-.12*world.z)*.69+grain*3.);
        float shelfAmount = smoothstep(.34,.74,site.g)*smoothstep(.20,.65,1.-N.y+small*.2);
        float snowLine = .67 + .3*(.5-grain) + .32*(.48-tex) + .21*(.5-small) + .07*grooves;
        float cover = smoothstep(snowLine-.082,snowLine+.065,N.y+.1*site.b+.06*max(0.,N.x)-.19*moraine);
        cover *= (1.-moraine*.99);
        cover = mix(cover, .91, site.b*(1.-moraine)*.68);
        cover *= 1.-moraine*site.b;
        vec3 rockBase = mix(stone,vec3(.41,.375,.344)*(.2+1.8*rockStrata),.42);
        rockBase *= .59 + .75*tex + .065*grooves;
        rockBase = mix(rockBase,grit*vec3(.77,.72,.62),moraine*smoothstep(.34,.81,N.y));
        rockBase = mix(rockBase,shelf*vec3(.8,.92,1.),shelfAmount);
        vec3 snowBase = crust * (.80+.21*grain+.07*small);
        float trace = site.b*(.24+gritShade);
        snowBase *= 1.-.125*trace*(1.-farMix);
        vec3 albedo = mix(rockBase,snowBase,cover);
        float incidence = dot(N,sun);
        float direct = smoothstep(-.06,.7,incidence) * site.r;
        float occlusion = clamp(site.a,.37,1.);
        vec3 shade = mix(vec3(.14,.19,.33),vec3(.46,.61,.81),.4+.6*N.y);
        shade *= mix(.79,1.,occlusion);
        vec3 rim = mix(vec3(.61,.54,.45),vec3(.83,.49,.245),warmth);
        vec3 lit = shade + rim*direct*(1.-storm*.85);
        float alpine = smoothstep(312.,520.,world.y);
        lit *= mix(vec3(.96,.99,1.02),vec3(1.17,.97,.84),warmth*alpine*direct);
        lit *= mix(.42,1.,lightLevel);
        vec3 color = albedo*lit;
        float rimIce = pow(1.-max(0.,dot(N,-v)),3.) * shelfAmount;
        color += vec3(.085,.145,.2)*rimIce;
        color += vec3(.02,.032,.064)*(1.-cover);
        float dust = texture2D(cloud,world.xz*.00115+vec2(clock*.00074,0.)).r;
        float cloudBand = smoothstep(.38,.66,dust)*(1.-smoothstep(20.,96.,abs(world.y-147.-dust*41.)))*smoothstep(94.,600.,dist);
        float fog = 1.-exp(-haze*dist);
        fog = mix(fog,1.,smoothstep(1520.,2220.,dist));
        color = mix(color,horizon(v)*vec3(.86,.93,1.),clamp(fog + .25*cloudBand,0.,1.));
        color = (color-.38)*1.095+.38;
        gl_FragColor = vec4(color,1.);
      }
    `,
  })
}

function samples(route: Route) {
  const columns: number[] = [0]
  for (let x = 0.8; x < 2050;) {
    columns.push(x)
    x += x < 7 ? 0.85 : x < 32 ? 1.85 : x < 94 ? 3.9 : x < 368 ? 6.3 : Math.min(30, x * 0.027)
  }
  columns.unshift(...columns.slice(1).reverse().map(v => -v))
  const rows: number[] = []
  for (let q = -1280; q < 2240;) {
    rows.push(q)
    const far = Math.max(0, -q, q - DEPTH)
    const stride = far > 135 ? Math.min(24, 4.2 + far * .023) : far > 40 ? 3.1 : 1.85
    q += stride
  }
  // Dense edges keep each crevasse lip sharp even at a shallow angle.
  if (route !== 'free') {
    for (const t of CROSSINGS[route]) {
      for (let z = -9; z <= 9; z += 0.7) rows.push(t * DEPTH + z)
    }
    rows.sort((a, b) => a - b)
  }
  return { columns, rows }
}

export function buildMountain(g: Ground, air: Air, terrain: Landscape) {
  const { columns, rows } = samples(g.route)
  const w = columns.length, h = rows.length
  const positions = new Float32Array(w * h * 3)
  const details = new Float32Array(w * h * 4)
  const sun = air.sun.value
  const stack = [8, 20, 42, 76, 122, 197, 310]
  const group = new Group()
  group.name = '冰川与山脊'
  for (let j = 0; j < h; j++) {
    const q = rows[j]
    const center = g.axis(q)
    const gap = g.gap(q)
    const glacier = smooth(36, 120, q) * (1 - smooth(320, 520, q))
    for (let i = 0; i < w; i++) {
      const index = j * w + i, k = index * 3, l = index * 4
      const dx = columns[i], x = center + dx, y = g.terrain(x, q)
      positions[k] = x; positions[k + 1] = y; positions[k + 2] = -q
      let horizon = -1
      for (const range of stack) {
        const u = x + sun.x * range
        const v = q - sun.z * range
        const sample = Math.abs(dx) < 110 && range < 122 ? g.terrain(u, v) : g.relief(u, v)
        horizon = Math.max(horizon, (sample - y) / range)
      }
      const exposed = 1 - smooth(sun.y - .11, sun.y + .035, horizon)
      const cliff = Math.max(gap * (1 - smooth(14, 40, Math.abs(dx))), glacier * (0.65 + noise(x / 26, q / 19) * 0.55))
      details[l] = exposed
      details[l + 1] = cliff
      details[l + 2] = (1 - smooth(0.68, 2.1, Math.abs(dx))) * smooth(-8, 6, q)
      details[l + 3] = 1 - smooth(0, 1.7, horizon) * .56
    }
  }
  const pos = new BufferAttribute(positions, 3)
  const info = new BufferAttribute(details, 4)
  const shared = new BufferGeometry()
  shared.setAttribute('position', pos)
  const faces = new Uint32Array((w - 1) * (h - 1) * 6)
  let p = 0
  for (let j = 0; j < h - 1; ++j) {
    for (let i = 0; i < w - 1; ++i) {
      const a = i + j * w
      faces[p++] = a; faces[p++] = a + 1; faces[p++] = a + w
      faces[p++] = a + w; faces[p++] = a + 1; faces[p++] = a + w + 1
    }
  }
  shared.setIndex(new BufferAttribute(faces, 1))
  shared.computeVertexNormals()
  const normals = shared.getAttribute('normal')
  const material = surfaceShader(air, terrain)
  const chunks = [0, columns.findIndex(x => x >= -153), columns.findIndex(x => x >= -28), columns.findIndex(x => x >= 28), columns.findIndex(x => x >= 153), w - 1]
  for (let j = 0; j < h - 1; j += 84) {
    const last = Math.min(h - 1, j + 84)
    for (let c = 1; c < chunks.length; c++) {
      const begin = chunks[c - 1], end = chunks[c]
      const geometry = new BufferGeometry()
      const box = new Box3(), point = new Vector3()
      const indices = new Uint32Array((last - j) * (end - begin) * 6)
      for (let r = j; r <= last; ++r) {
        for (let x = begin; x <= end; ++x) box.expandByPoint(point.fromBufferAttribute(pos, r * w + x))
        if (r < last) indices.set(faces.subarray((r * (w - 1) + begin) * 6, (r * (w - 1) + end) * 6), (r - j) * (end - begin) * 6)
      }
      geometry.setAttribute('position', pos)
      geometry.setAttribute('normal', normals)
      geometry.setAttribute('detail', info)
      geometry.setIndex(new BufferAttribute(indices, 1))
      geometry.boundingBox = box
      geometry.boundingSphere = box.getBoundingSphere(new Sphere())
      const patch = new Mesh(geometry, material)
      group.add(patch)
    }
  }
  return group
}
