import {
  Box3, BufferAttribute, BufferGeometry, ClampToEdgeWrapping, Group, Mesh, RepeatWrapping, ShaderMaterial,
  Sphere, TextureLoader, Vector3,
  SRGBColorSpace, UniformsLib, UniformsUtils,
} from 'three'
import { type Air, skyCommon } from './sky.ts'
import { Ground, DEPTH } from './ground.ts'
import { BEHIND, CELL, GRID, WEST, noise, smooth } from './noise.ts'
import { CROSSINGS, type Route } from '../../shared/route.ts'

const loader = new TextureLoader()
async function mat(name: string) {
  const texture = await loader.loadAsync('./art/' + name + '.webp')
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.anisotropy = 8
  if (name.startsWith('massif')) { texture.wrapS = texture.wrapT = ClampToEdgeWrapping; texture.flipY = false }
  else if (name !== 'shell') texture.colorSpace = SRGBColorSpace
  return texture
}
export async function mountains() {
  const [data, rock, snow, ice, dirt, shell, relief, open] = await Promise.all([
    fetch('./art/massif.bin').then(r => {
      if (!r.ok) throw Error('无法读取地形')
      return r.arrayBuffer()
    }),
    mat('gneiss'), mat('firn'), mat('ice'), mat('moraine'), mat('shell'), mat('massif'), mat('massif-open'),
  ])
  const map=new Uint16Array(data)
  return { map, rock, snow, ice, dirt, shell, relief, open }
}
export type Landscape = Awaited<ReturnType<typeof mountains>>

function surfaceShader(air: Air, textures: Landscape) {
  return new ShaderMaterial({
    lights: true,
    uniforms: { ...UniformsUtils.clone(UniformsLib.lights), ...air, rock: { value: textures.rock }, snow: { value: textures.snow },
      ice: { value: textures.ice }, dirt: { value: textures.dirt }, relief: { value: textures.relief }, open: { value: textures.open } },
    vertexShader: `
      #include <common>
      #include <shadowmap_pars_vertex>
      attribute vec4 detail;
      varying vec3 world, slope;
      attribute float wild;
      varying float natural;
      varying vec4 site;
      void main(){
        world = position; slope = normal; site = detail;
        natural = wild;
        vec3 transformedNormal = normalMatrix * normal;
        vec4 worldPosition = vec4(position, 1.);
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
        #include <shadowmap_vertex>
      }
    `,
    fragmentShader: `
      #include <common>
      #include <packing>
      #include <lights_pars_begin>
      #include <shadowmap_pars_fragment>
      #include <shadowmask_pars_fragment>
    ` + skyCommon + `
      uniform sampler2D snow, rock, ice, dirt, relief, open;
      varying float natural;
      varying vec3 world, slope;
      varying vec4 site;
      uniform vec3 head;
      uniform float lamp, cloudsBelow;
      vec3 valleyCloud(vec3 rgb, vec3 v, float distanceToSurface){
        if(cloudsBelow<.01 || v.y>-.052 || world.y>650.)return rgb;
        float a=(cameraPosition.y-606.)/-v.y;
        float b=min(distanceToSurface,(cameraPosition.y-332.)/-v.y);
        if(b<=a)return rgb;
        vec3 vapor=vec3(0.);
        float transmission=1.;
        for(int i=0; i<6; i++){
          vec3 p=cameraPosition+v*mix(a,b,(float(i)+.5)/6.);
          vec2 uv=(p.xz+vec2(clock*1.72,0.))*.00085;
          float broad=texture2D(cloud,uv+vec2(.00015*p.y,.0)).r;
          float cotton=texture2D(cloud,uv*3.79+vec2(0.,.0011*p.y)).r;
          float wisp=texture2D(cloud,uv*8.8+vec2(.12,.0006*p.y)).r;
          float field=.68*broad+.21*cotton+.11*wisp;
          float height=smoothstep(328.,436.,p.y)*(1.-smoothstep(420.,608.,p.y));
          float alpha=smoothstep(.29,.72,field*height+.048*storm+.30*height*max(0.,cloudsBelow-1.))*.65;
          float shine=smoothstep(368.,534.,p.y);
          vec3 tint=mix(vec3(.20,.29,.46),mix(vec3(.86,.84,.82),vec3(1.,.66,.46),warmth),shine);
          vapor+=tint*transmission*alpha*(.8+.31*field);
          transmission*=1.-alpha;
        }
        return mix(rgb,rgb*transmission+vapor*lightLevel,min(1.,cloudsBelow));
      }
      float lum(vec3 c){ return dot(c,vec3(.3,.55,.15)); }
      // Surface height read from the material itself gives every pebble and wind crust a lit side.
      vec3 bump(sampler2D map, vec2 uv, float strength, vec3 n, float base){
        float e=.0024;
        float hx=lum(texture2D(map,uv+vec2(e,0.)).rgb)-base, hz=lum(texture2D(map,uv+vec2(0.,e)).rgb)-base;
        return normalize(n-strength*vec3(hx,0.,hz));
      }
      void main() {
        vec3 eye = world - cameraPosition;
        float dist = length(eye);
        vec3 v = eye / dist;
        vec3 smoothN = normalize(slope), N = smoothN;
        vec2 mountainUV=(vec2(world.x,-world.z)-vec2(${WEST}.0,${BEHIND}.0))/${((GRID-1)*CELL).toFixed(1)};
        vec3 baked=texture2D(relief,mountainUV).rgb;
        vec2 lean=baked.rg*2.-1.;
        vec3 ridgeN=vec3(lean.x,sqrt(max(.02,1.-dot(lean,lean))),lean.y);
        float sky=mix(1.,texture2D(open,mountainUV).r,natural);
        N=normalize(mix(N,ridgeN,.96*natural));
        float near = 1.-smoothstep(16.,75.,dist);
        float farMix = smoothstep(40.,800.,dist);
        vec2 planar = world.xz;
        vec2 cliff = vec2(world.x + world.z*.54, world.y*.93 - world.z*.27 + world.x*.14);
        float grain = texture2D(cloud,planar*.0046).r;
        float small = texture2D(cloud,cliff*.030).r;
        float patches = texture2D(cloud,planar*.021+.13).r*.62+texture2D(cloud,planar*.083).r*.38;
        float moraine = (1.-smoothstep(56.,72.,world.y+grain*31.+small*18.))*(1.-natural);
        vec3 axisW = pow(abs(smoothN),vec3(3.)); axisW /= axisW.x+axisW.y+axisW.z;
        vec3 stone = texture2D(rock,world.zy*.052+grain*.055).rgb*axisW.x+texture2D(rock,world.xy*.052+.4).rgb*axisW.z+texture2D(rock,planar*.052).rgb*axisW.y;
        stone = mix(stone,texture2D(rock,cliff*.0134+.31).rgb,.30+.45*farMix);
        // From far off, repeating detail melts into its average instead of reading as tiles.
        float blurry = 8.*smoothstep(140.,900.,dist);
        vec2 dirtUV = planar*.29;
        vec3 grit = texture2D(dirt,dirtUV,blurry).rgb;
        grit = mix(grit,texture2D(dirt,planar*.071+.37,blurry).rgb,.38);
        vec2 crustUV = planar*.143+vec2(grain*.09,0.);
        vec3 crust = texture2D(snow,crustUV,blurry).rgb;
        // Close up, a second octave of the same rock carries the grain.
        if(near>.01){ vec3 fine=texture2D(rock,world.zy*.37).rgb*axisW.x+texture2D(rock,world.xy*.37).rgb*axisW.z+texture2D(rock,planar*.37).rgb*axisW.y; stone*=mix(vec3(1.),fine/.30,near*.62); }
        float rockStrata = lum(texture2D(rock,cliff*.0085).rgb)*1.9;
        float gritShade = lum(grit);
        float tex = lum(stone)*1.1 + rockStrata*.30 + small*.24;
        // Rock shows on steep, wind-scoured faces. Snow holds in the gullies and on benches.
        float strata = sin((world.y+.28*world.x-.12*world.z)*.33+grain*7.+small*2.);
        float snowLine = .69 - .13*smoothstep(560.,900.,world.y) + .28*(.5-grain) + .30*(.46-tex) + .24*(.5-small) + .055*strata;
        float hollow = (1.-site.a)*.12 + near*(lum(stone)-.30)*-.55;
        float cover = smoothstep(snowLine-.055,snowLine+.045,N.y+.1*site.b+hollow-.10*moraine);
        float grainy = .30*(.46-tex)+.16*(.5-small)+.10*(.5-grain);
        cover = mix(cover, smoothstep(mix(.40,.26,dusk),mix(.62,.66,dusk),baked.b+grainy*(1.-.5*farMix)*(1.-.7*dusk)), natural);
        // Wind packs the summit ridge into one continuous crest.
        cover = max(cover, smoothstep(990.,1030.,world.y+9.*(patches-.5)+7.*(small-.5))*.97);
        cover = mix(cover, .91, site.b*(1.-moraine)*.68);
        float thaw = smoothstep(.545,.625,patches+.16*(.5-gritShade*2.)-.05*site.b);
        cover = mix(cover,thaw*.94,moraine);
        vec3 iceWall = texture2D(ice,vec2(world.x*.8+world.z*.34,world.y-world.z*.18)*.095).rgb;
        float shelfAmount = smoothstep(.55,.9,site.g)*smoothstep(.24,.62,1.-N.y+small*.12)*(1.-.82*natural*smoothstep(250.,1100.,dist));
        vec3 rockBase = stone*mix(vec3(.80,.70,.62),vec3(1.12,.98,.88),clamp(rockStrata*1.25,0.,1.));
        // Far faces read as cool slate with paler limestone beds, not sand.
        float bedding = smoothstep(.2,.9,sin((world.y+.16*world.x+.10*world.z)*.045+grain*3.));
        rockBase = mix(rockBase,vec3(lum(stone))*mix(vec3(.60,.64,.74),vec3(.98,.86,.70),bedding*.75),max(natural,smoothstep(150.,330.,world.y))*.82);
        // The Yellow Band: one pale ochre belt around the upper mountain.
        float band = smoothstep(770.,800.,world.y+34.*(grain-.5)+.05*world.x)*(1.-smoothstep(860.,884.,world.y+34.*(grain-.5)+.05*world.x));
        rockBase = mix(rockBase,vec3(lum(rockBase))*vec3(1.62,1.24,.74),band*.72);
        rockBase *= .62+.95*tex;
        // Gentle ground up high is frost-shattered scree, not bare slab.
        rockBase = mix(rockBase,(vec3(gritShade)*.8+grit*.35)*vec3(1.02,1.02,1.06),(1.-natural)*(1.-moraine)*smoothstep(.70,.84,smoothN.y)*.85);
        rockBase = mix(rockBase,grit*vec3(.92,.80,.70),moraine*smoothstep(.34,.81,N.y));
        rockBase = mix(rockBase,mix(vec3(lum(iceWall)),iceWall,.45)*vec3(.80,.95,1.05),shelfAmount);
        // Wind-polished glacier: old blue ice shows through the snow around seracs and crevasses.
        float glaze = smoothstep(.24,.62,site.g)*smoothstep(.40,.56,mix(patches+.30*(small-.5),grain,smoothstep(120.,700.,dist)))*(1.-.45*smoothstep(400.,1800.,dist))*(1.-site.b*.55)*(1.-moraine)*smoothstep(.62,.8,smoothN.y);
        float powder = .84+.10*grain+.05*small;
        vec3 snowBase = mix(vec3(.80,.84,.89),crust*1.22,.42)*powder;
        snowBase *= 1.-.16*site.b*(.3+gritShade*2.)*(1.-farMix);
        // Dirt and stones stay wet and dark where snow is melting around them.
        float rim = cover*(1.-cover)*4.*moraine;
        vec3 albedo = mix(rockBase*(1.-.34*rim),snowBase,cover);
        vec3 polished = texture2D(ice,planar*.085+vec2(grain*.2,0.),blurry).rgb;
        albedo = mix(albedo,mix(polished,vec3(lum(polished))*vec3(.62,.92,1.18),.35)*1.05,glaze*.86);
        albedo = mix(albedo,vec3(.03,.10,.17),smoothstep(.40,.16,site.a));
        if(near>.01){
          vec3 bumpy = cover>.5 ? bump(snow,crustUV,3.4*near,N,lum(crust)) : bump(dirt,dirtUV,5.2*near*max(moraine,smoothstep(.70,.84,smoothN.y)),N,lum(texture2D(dirt,dirtUV).rgb));
          float ripple = sin(planar.x*2.1+planar.y*3.4+grain*26.+small*9.)*.045*cover*(1.-moraine);
          N = normalize(bumpy+vec3(ripple,0.,ripple*.6)*near);
        }
        if(farMix>.0) N = normalize(mix(N,N+(vec3(stone.r,stone.g,small)-vec3(.22,.20,.5))*vec3(.7,.2,.35),(1.-cover)*farMix*.6));
        // Broken beds and joints: the rock's own relief, taken in world metres so it never stretches.
        if(cover<.98){
          float bed = world.y*.44+world.x*.10-world.z*.07+grain*9.+small*4.5+patches*3.;
          float ledge = smoothstep(.0,.24,fract(bed))-smoothstep(.80,1.,fract(bed));
          float bed2 = bed*3.7+small*4.;
          float crag = lum(stone)*1.15+ledge*.42*(1.-smoothstep(60.,420.,dist))+.13*smoothstep(.0,.3,fract(bed2))*near;
          vec3 px=dFdx(world), py=dFdy(world), r1=cross(py,N), r2=cross(N,px);
          float det=dot(px,r1), lift=(1.-cover)*(1.-moraine*.8)*(.55+dist*.006);
          vec3 grad=sign(det)*(clamp(dFdx(crag),-.35,.35)*r1+clamp(dFdy(crag),-.35,.35)*r2)*lift;
          N=normalize(abs(det)*N-grad);
          albedo*=mix(1.,.92+.30*ledge,(1.-cover)*(1.-moraine)*(1.-smoothstep(60.,420.,dist)));
        }
        float shaded = mix(1.,getShadowMask(),1.-smoothstep(16.,20.,dist*.62));
        float ndl = dot(N,sun);
        float direct = max(0.,ndl)*site.r*shaded*mix(1.,smoothstep(.12,.62,sky),natural);
        // Light bleeds a little way into snow past the terminator.
        direct += cover*.075*smoothstep(-.32,.22,ndl)*(1.-smoothstep(.22,.6,ndl))*site.r*shaded;
        float high = smoothstep(260.,860.,world.y)*natural;
        vec3 sunLight = sunTint()*mix(vec3(1.),vec3(1.75,1.02,.40),high*warmth)*mix(1.62,1.72,warmth)*lightLevel*(1.-storm*.94);
        float occlusion = clamp(site.a,.04,1.)*mix(.80,1.,shaded)*sky;
        vec3 skyLight = mix(vec3(.215,.315,.50),vec3(.235,.255,.425),warmth);
        skyLight = mix(skyLight,vec3(.17,.25,.50),natural*warmth*(1.-storm)*.8);
        skyLight = mix(skyLight,vec3(.36,.41,.48),storm*.9);
        vec3 sideGlow = horizon(normalize(vec3(N.x,.08,N.z)+1e-4))*.30;
        vec3 ambient = (skyLight*(.52+.48*N.y)+sideGlow*(1.-.55*N.y)+vec3(.05,.052,.066)*(1.-N.y))*occlusion*lightLevel;
        // The chart is lit like the hour before nightfall: raking gold on the ridges, blue in the valleys.
        float deep = smoothstep(-60.,560.,world.y);
        ambient *= mix(vec3(1.),vec3(.30,.44,.70)*(.30+.85*deep),dusk);
        sunLight *= mix(vec3(1.),vec3(1.30,.98,.72)*(.22+.90*deep),dusk);
        direct = mix(direct,smoothstep(.10,.80,direct)*1.05,dusk);
        vec3 color = albedo*(sunLight*direct+ambient);
        float level = world.y/52., contour = (1.-smoothstep(.0,1.3,abs(fract(level-.5)-.5)/max(fwidth(level),1e-4)))*(1.-smoothstep(.10,.34,fwidth(level)));
        color += step(.99,dusk)*contour*vec3(.10,.16,.24)*(.25+.75*deep);
        // Grazing snow sparkle, only where crystals are resolvable.
        if(near>.01&&cover>.5){
          vec2 cell=floor(planar*95.); float h=fract(sin(dot(cell,vec2(12.9898,78.233)))*43758.5453);
          vec3 facet=normalize(N+(vec3(h,fract(h*57.3),fract(h*131.7))-.5)*1.5);
          color += sunTint()*pow(max(0.,dot(reflect(v,facet),sun)),60.)*2.4*direct*near;
          color += sunTint()*pow(max(0.,dot(reflect(v,N),sun)),14.)*.10*direct;
        }
        color += glaze*sunTint()*pow(max(0.,dot(reflect(v,N),sun)),90.)*1.6*direct+glaze*.10*pow(1.-max(0.,dot(N,-v)),4.)*horizon(reflect(v,N));
        color += vec3(.03,.06,.08)*shelfAmount*(.4+pow(1.-max(0.,dot(N,-v)),2.));
        color += vec3(.95,.90,.74)*1.5*lamp*smoothstep(.905,.992,dot(v,head))*(1.-smoothstep(2.,26.,dist))*albedo;
        // Aerial perspective: blue scatter first, then the lit horizon.
        float fog = 1.-exp(-haze*dist);
        fog = mix(fog,1.,smoothstep(3040.,4440.,dist*(haze<.00005?.62:1.)));
        // Beyond the surveyed square there is only air.
        vec2 border = min(mountainUV,1.-mountainUV); fog = max(fog,1.-smoothstep(.004,.03,min(border.x,border.y)));
        vec3 air = mix(horizon(v),skyColor(vec3(v.x,.24,v.z)),.42*(1.-storm)*(1.-fog));
        float dust = texture2D(cloud,world.xz*.0006+vec2(clock*.00074,0.)).r;
        float cloudBand = smoothstep(.42,.68,dust)*(1.-smoothstep(14.,72.,abs(world.y-264.-dust*82.)*.5))*smoothstep(360.,1500.,dist)*.20;
        color = mix(color,air,clamp(fog + cloudBand,0.,1.));
        color = valleyCloud(color,v,dist);
        color = mix(color,vec3(.012,.026,.052),dusk*max(smoothstep(3000.,4600.,dist)*.9,fog*.92));
        gl_FragColor = vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
}

function samples(route: Route) {
  const columns: number[] = [0]
  for (let x = 0.8; x < 4100;) {
    columns.push(x)
    x += x < 7 ? 0.85 : x < 32 ? 1.85 : x < 94 ? 3.9 : x < 260 ? 6.3 : Math.min(58, x * 0.0265)
  }
  columns.unshift(...columns.slice(1).reverse().map(v => -v))
  const rows: number[] = []
  for (let q = -2560; q < 4480;) {
    rows.push(q)
    const far = Math.max(0, -q, q - DEPTH)
    const stride = far > 135 ? Math.min(46, 4.2 + far * .023) : far > 40 ? 3.1 : 2.35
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
  const wild = new Float32Array(w*h)
  const sun = air.sun.value
  const flatSun = Math.hypot(sun.x, sun.z), tilt = sun.y / flatSun
  const stack = [8, 20, 44, 90, 170, 310, 560, 960, 1500]
  const group = new Group()
  group.name = '冰川与山脊'
  for (let j = 0; j < h; j++) {
    const q = rows[j]
    const center = g.axis(q)
    const gap = g.gap(q)
    const glacier = smooth(150, 280, q) * (1 - smooth(640, 1000, q))
    let broken = 0
    if (g.route !== 'free') for (const t of CROSSINGS[g.route]) broken = Math.max(broken, 1 - smooth(16, 58, Math.abs(q - t * DEPTH)))
    for (let i = 0; i < w; i++) {
      const index = j * w + i, k = index * 3, l = index * 4
      const dx = columns[i], x = center + dx, y = g.terrain(x, q)
      wild[index]=smooth(40,165,Math.hypot(dx,Math.max(-q-18,0,q-DEPTH)))
      positions[k] = x; positions[k + 1] = y; positions[k + 2] = -q
      let horizon = -1
      for (const range of stack) {
        const u = x + sun.x / flatSun * range
        const v = q - sun.z / flatSun * range
        const sample = Math.abs(dx) < 190 && range < 180 ? g.terrain(u, v) : g.relief(u, v)
        horizon = Math.max(horizon, (sample - y) / range)
      }
      const exposed = 1 - smooth(tilt - .07, tilt + .03, horizon)
      const cliff = Math.max(gap * (1 - smooth(14, 40, Math.abs(dx))), glacier * (0.65 + noise(x / 26, q / 19) * 0.55), broken * .53 * (1 - smooth(50, 110, Math.abs(dx))))
      const chasm = gap * (1 - smooth(13, 33, Math.abs(dx)))
      details[l] = exposed * (1 - chasm)
      details[l + 1] = cliff
      details[l + 2] = (1 - smooth(0.68, 2.1, Math.abs(dx))) * smooth(-8, 6, q)
      details[l + 3] = (1 - smooth(0, 1.7, horizon) * .56) * (1 - .92 * chasm)
    }
  }
  const pos = new BufferAttribute(positions, 3)
  const info = new BufferAttribute(details, 4)
  const natural = new BufferAttribute(wild,1)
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
      geometry.setAttribute('wild',natural)
      const low=coarseFaces(w,begin,end,j,last,2)
      const far=coarseFaces(w,begin,end,j,last,4)
      const all=new Uint32Array(indices.length+low.length+far.length)
      all.set(indices)
      all.set(low,indices.length)
      all.set(far,indices.length+low.length)
      geometry.setIndex(new BufferAttribute(all, 1))
      geometry.setDrawRange(0,indices.length)
      geometry.userData.ranges=[[0,indices.length],[indices.length,low.length],[indices.length+low.length,far.length]]
      geometry.boundingBox = box
      geometry.boundingSphere = box.getBoundingSphere(new Sphere())
      const patch = new Mesh(geometry, material)
      patch.receiveShadow = true
      group.add(patch)
    }
  }
  return group
}
// Preserve every border vertex. Interior cells shrink with distance without T-junctions.
export function coarseFaces(width:number, left:number, right:number, bottom:number, top:number, stride:number) {
  const faces:number[]=[]
  const nx=Math.max(1,Math.floor((right-left)/stride))
  const ny=Math.max(1,Math.floor((top-bottom)/stride))
  const ix=(i:number)=>left+Math.round((right-left)*i/nx)
  const iy=(i:number)=>bottom+Math.round((top-bottom)*i/ny)
  const index=(x:number,z:number)=>z*width+x
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
    const a=ix(i), b=ix(i+1), c=iy(j), d=iy(j+1)
    const tl=index(a,c), tr=index(b,c), bl=index(a,d), br=index(b,d)
    if(a>left&&b<right&&c>bottom&&d<top){
      faces.push(tl,tr,bl,bl,tr,br)
      continue
    }
    const middle=index(Math.floor((a+b)/2),Math.floor((c+d)/2))
    const edge=(from:number,to:number,step:number)=>{
      for(let n=from;n!==to;n+=step)faces.push(middle,n,n+step)
    }
    edge(tl,tr,c===bottom?1:b-a)
    edge(tr,br,b===right?width:width*(d-c))
    edge(br,bl,d===top?-1:a-b)
    edge(bl,tl,a===left?-width:width*(c-d))
  }
  return new Uint32Array(faces)
}
