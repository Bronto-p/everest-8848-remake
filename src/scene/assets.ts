import {
  BufferGeometry, Color, Material, Mesh, MeshStandardMaterial, type Object3D, type Texture, type WebGLProgramParametersWithUniforms,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

export const kits = ['rocks', 'ice', 'camp', 'glove', 'sleeve', 'tools', 'climber', 'helicopter'] as const
export type Kit = (typeof kits)[number]
export type Part = { geometry: BufferGeometry; material: MeshStandardMaterial }
export type Models = Record<Kit, Record<string, Part>>

export async function loadModels(progress?: (part: number) => void): Promise<Models> {
  const loader = new GLTFLoader()
  let done = 0
  const loaded = await Promise.all(kits.map(async kit => {
    const { scene } = await loader.loadAsync('./models/' + kit + '.glb')
    const parts: Record<string, Part> = {}
    scene.traverse((o: Object3D) => {
      if (!(o instanceof Mesh)) return
      o.updateWorldMatrix(true, false)
      o.geometry.applyMatrix4(o.matrixWorld)
      o.geometry.userData.shared = true
      for (const t of [o.material.map, o.material.normalMap, o.material.roughnessMap]) if (t) t.userData.shared = true
      parts[o.name] = { geometry: o.geometry, material: o.material as MeshStandardMaterial }
    })
    progress?.(++done / kits.length)
    return [kit, parts] as const
  }))
  return Object.fromEntries(loaded) as Models
}
export function disposeModels(models: Models) {
  const textures = new Set<Texture>(), materials = new Set<Material>()
  for (const kit of Object.values(models)) for (const { geometry, material } of Object.values(kit)) {
    geometry.dispose(); materials.add(material)
    for (const t of [material.map, material.normalMap, material.roughnessMap]) if (t) textures.add(t)
  }
  textures.forEach(t => t.dispose()); materials.forEach(m => m.dispose())
}

type Dress = {
  /** Dye for the areas flagged in the red channel of the packed map. */
  tint?: string | Color
  /** Fresh snow settling on upward faces, 0 to 1. */
  snow?: number
  /** Glacial ice: light scattered through thin edges. */
  ice?: boolean
  /** Crevasse walls: needs a `sunk` attribute, 0 at the lip and 1 at the bottom. */
  deep?: boolean
  anisotropy?: number
  /** Raw stone photograph-scale detail, laid on in world metres so large blocks stay sharp. */
  grain?: Texture
}
const linear = (c: string | Color) => c instanceof Color ? c : new Color(c)

/** Same baked maps, different finish. Every variant shares textures, so extra suits cost no memory. */
export function dress(base: MeshStandardMaterial, { tint, snow = 0, ice = false, deep = false, anisotropy = 4, grain }: Dress = {}) {
  const m = base.clone()
  m.envMapIntensity = 1
  for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.anisotropy = anisotropy
  const dye = { value: linear(tint ?? '#ffffff') }, depth = { value: snow }, stone = { value: grain }
  m.customProgramCacheKey = () => ['dress', !!tint, snow > 0, ice, deep, !!grain].join()
  m.onBeforeCompile = (s: WebGLProgramParametersWithUniforms) => {
    s.uniforms.dye = dye; if (grain) s.uniforms.stoneGrain = stone; s.uniforms.snowDepth = depth
    s.vertexShader = (deep ? 'attribute float sunk; varying float vSunk;\n' : '') + 'varying vec3 groundPos;\n' + s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec4 gp=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        gp=instanceMatrix*gp;
      #endif
      groundPos=(modelMatrix*gp).xyz;${deep ? 'vSunk=sunk;' : ''}`)
    let f = s.fragmentShader
    if (tint) f = f.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      diffuseColor.rgb*=mix(vec3(1.),dye*1.18,texture2D(roughnessMap,vRoughnessMapUv).r);`)
    f = f.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      vec3 facing=inverseTransformDirection(normal,viewMatrix);
      ${grain ? `
      vec3 face=pow(abs(facing),vec3(4.)); face/=face.x+face.y+face.z;
      vec3 vein=texture2D(stoneGrain,groundPos.zy*.21).rgb*face.x+texture2D(stoneGrain,groundPos.xy*.21).rgb*face.z+texture2D(stoneGrain,groundPos.xz*.21).rgb*face.y;
      vec3 fleck=texture2D(stoneGrain,groundPos.zy*.83+.3).rgb*face.x+texture2D(stoneGrain,groundPos.xy*.83+.3).rgb*face.z+texture2D(stoneGrain,groundPos.xz*.83+.3).rgb*face.y;
      float rough=dot(vein,vec3(.33))*.62+dot(fleck,vec3(.33))*.38;
      ${ice ? 'diffuseColor.rgb*=clamp(.42+rough*1.05,.55,1.3);' : `float value=dot(diffuseColor.rgb,vec3(.3,.55,.15));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(value)*vec3(.93,.98,1.08),.66)*clamp(.30+rough*2.7,.45,1.75);`}
      vec3 gx=dFdx(-vViewPosition), gy=dFdy(-vViewPosition), rx=cross(gy,normal), ry=cross(normal,gx);
      float area=dot(gx,rx);
      normal=normalize(abs(area)*normal-sign(area)*(clamp(dFdx(rough),-.2,.2)*rx+clamp(dFdy(rough),-.2,.2)*ry)*${ice ? '.11' : '.34'});` : ''}
      ${snow > 0 ? `
      float speck=fract(sin(dot(floor(groundPos.xz*7.),vec2(12.98,78.23)))*43758.5)*.05;
      float drift=sin(groundPos.x*2.3+groundPos.z*1.1)*.5+sin(groundPos.z*3.7-groundPos.x*.9+groundPos.y*2.)*.5;
      float dark=dot(diffuseColor.rgb,vec3(.33));
      float settled=smoothstep(1.02-.62*snowDepth,1.22-.62*snowDepth,facing.y+.10*drift+.55*(dark-.16)+speck);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.80,.85,.91),settled);
      roughnessFactor=mix(roughnessFactor,.88,settled);
      normal=normalize(mix(normal,normalize(vNormal)*faceDirection,settled*.72));` : ''}`)
    // Old ice drinks the red out of daylight, so a crevasse turns from white to cyan to blue-black as it drops.
    if (deep) f = f.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      float bare=texture2D(roughnessMap,vRoughnessMapUv).r;
      float seam=.5+.5*sin(groundPos.y*2.3+sin(groundPos.x*.55)*1.4+sin(groundPos.x*.17)*2.);
      float fall=vSunk+.035*(seam-.5);
      vec3 drink=mix(vec3(1.),vec3(.40,.68,.82),smoothstep(.01,.12,fall)*(.3+.7*bare))*mix(vec3(1.),vec3(.26,.46,.64),smoothstep(.10,.40,fall))*mix(1.,.05,smoothstep(.26,.80,fall))*mix(1.,.80+.32*seam,smoothstep(.02,.1,fall));
      reflectedLight.directDiffuse*=drink; reflectedLight.indirectDiffuse*=drink; reflectedLight.directSpecular*=mix(1.,.2,smoothstep(.1,.5,fall)); reflectedLight.indirectSpecular*=drink;
      reflectedLight.indirectDiffuse+=vec3(.010,.062,.100)*bare*(.5+seam)*dot(diffuseColor.rgb,vec3(.6))*smoothstep(.0,.10,fall)*(1.-smoothstep(.14,.62,fall))*1.5;`)
    if (ice) f = f.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      vec3 body=vec3(.13,.29,.38)*texture2D(roughnessMap,vRoughnessMapUv).r;
      #if NUM_DIR_LIGHTS > 0
        vec3 through=directionalLights[0].direction;
        float back=pow(clamp(dot(normalize(vViewPosition),-normalize(through+normal*.42)),0.,1.),2.2);
        float wrap=clamp((dot(normal,through)+.55)/1.55,0.,1.);
        reflectedLight.directDiffuse+=directionalLights[0].color*body*(back*.85+wrap*.10);
      #endif
      reflectedLight.indirectDiffuse+=body*pow(1.-abs(dot(normal,normalize(vViewPosition))),2.)*.22;`)
    s.fragmentShader = (deep ? 'varying float vSunk;' : '') + 'varying vec3 groundPos; uniform vec3 dye; uniform float snowDepth;' + (grain ? 'uniform sampler2D stoneGrain;' : '') + '\n' + f
  }
  return m
}
