import {
  BackSide, DataTexture, LinearFilter, LinearMipmapLinearFilter, Mesh,
  RedFormat, RepeatWrapping, ShaderMaterial, SphereGeometry, Vector3,
} from 'three'
import { mix, noise, smooth } from './noise.ts'

function weatherNoise() {
  const n = 256
  const data = new Uint8Array(n * n)
  for (let j = 0; j < n; ++j) {
    for (let i = 0; i < n; ++i) {
      let total = 0
      for (let f = 4, a = 0.55; f <= 128; f *= 2, a *= 0.53) {
        const x = i * f / n, z = j * f / n
        const tx = smooth(0, 1, i / n), tz = smooth(0, 1, j / n)
        const top = mix(noise(x, z), noise(x - f, z), tx)
        const bottom = mix(noise(x, z - f), noise(x - f, z - f), tx)
        total += a * mix(top, bottom, tz)
      }
      data[j * n + i] = Math.min(255, Math.max(0, 127 + 200 * total))
    }
  }
  const texture = new DataTexture(data, n, n, RedFormat)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.generateMipmaps = true
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.needsUpdate = true
  return texture
}
export const atmosphere = () => ({
  // Low sun behind the climber's left shoulder: the summit catches gold before the valley does.
  sun: { value: new Vector3(-0.80, 0.36, 0.48).normalize() },
  haze: { value: 0.00011 },
  cloud: { value: weatherNoise() },
  clock: { value: 0 },
  storm: { value: 0 },
  lightLevel: { value: 1 },
  /** 1 at first light, 0 in full morning. */
  warmth: { value: 1 },
  /** 1 on the route chart, which is lit like the last hour before night. */
  dusk: { value: 0 },
  head: { value: new Vector3(0, 0, -1) },
  lamp: { value: 0 },
  cloudsBelow: { value: 0 },
})
export type Air = ReturnType<typeof atmosphere>

/** Linear-light radiance shared by sky, terrain and image-based lighting. */
export const skyCommon = `
  uniform vec3 sun;
  uniform sampler2D cloud;
  uniform float clock, storm, haze, lightLevel, warmth, dusk;
  vec3 sunTint(){ return mix(vec3(1.,.86,.70),vec3(1.,.60,.33),warmth); }
  vec3 horizon(vec3 dir){
    float side = dot(normalize(dir.xz+1e-4), normalize(sun.xz))*.5+.5;
    // Opposite the sun the earth's shadow sits under a rose belt.
    vec3 belt = mix(vec3(.74,.55,.47),vec3(1.10,.64,.34),smoothstep(.25,1.,side));
    vec3 day = mix(vec3(.42,.57,.74),vec3(.78,.74,.66),side*side);
    vec3 line = mix(day,belt,warmth);
    line = mix(line,vec3(.40,.45,.52),storm*.92);
    // Blue hour in the opening film: an ember band under a darkening sky.
    if(dusk>.01&&dusk<.99)line = mix(line,mix(vec3(.62,.30,.27),vec3(1.05,.46,.20),side),dusk*.95);
    return line*lightLevel;
  }
  vec3 skyColor(vec3 ray){
    float y = max(0.,ray.y);
    vec3 line = horizon(ray);
    vec3 zenith = mix(vec3(.052,.142,.36),vec3(.055,.135,.330),warmth);
    zenith = mix(zenith,vec3(.20,.245,.31),storm*.88)*lightLevel;
    vec3 mid = mix(line,zenith,.55)*vec3(.92,1.0,1.08);
    float a = 1.-exp(-6.2*y), b = 1.-exp(-2.5*y);
    return mix(mix(line,mid,a),zenith,b*b*(3.-2.*b));
  }
`
export function skyDome(air: Air) {
  const material = new ShaderMaterial({
    uniforms: air, side: BackSide, depthWrite: false, depthTest: false,
    vertexShader: `
      varying vec3 local;
      void main() {
        local = position;
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
        gl_Position = p.xyww;
      }
    `,
    fragmentShader: skyCommon + `
      varying vec3 local;
      float layer(vec2 uv){
        return texture2D(cloud,uv).r*.58+texture2D(cloud,uv*2.71+.17).r*.27+texture2D(cloud,uv*6.3-.09).r*.15;
      }
      void main(){
        vec3 ray = normalize(local);
        float y = max(0.,ray.y);
        vec3 base = skyColor(ray);
        float hot = max(0., dot(ray, sun));
        vec3 tint = sunTint();
        base += tint*lightLevel*(1.-storm)*(.22*pow(hot,5.)+.55*pow(hot,38.)+2.6*pow(hot,420.)+42.*smoothstep(.99979,.99992,hot));
        // Two decks: fine cirrus combed by the jet stream, and broken altocumulus lit from beneath.
        vec2 uv = ray.xz / (.13 + y);
        vec2 warp = vec2(texture2D(cloud,uv*.031).r,texture2D(cloud,uv*.027+.4).r)-.5;
        vec2 comb = vec2(dot(uv,vec2(.86,.51)),dot(uv,vec2(-.51,.86)));
        float cirrus = layer(comb*vec2(.021,.105)+warp*.09+vec2(clock*.00022,0.));
        float puffs = layer(uv*.062+warp*.10+vec2(clock*.0004,.31));
        float thin = smoothstep(.47-.2*storm,.74,cirrus)*smoothstep(.02,.20,y);
        float body = smoothstep(.60-.38*storm,.84-.14*storm,puffs)*smoothstep(.03,.24,y);
        float under = layer(uv*.062+warp*.10+vec2(clock*.0004,.31)-normalize(sun.xz)*.016);
        float lit = clamp(.58+(puffs-under)*4.2,0.,1.);
        float glow = pow(max(0.,dot(normalize(ray.xz+1e-4),normalize(sun.xz))*.5+.5),1.6);
        vec3 bright = mix(vec3(1.02,.98,.95),mix(vec3(1.06,.70,.52),vec3(1.36,.80,.42),glow),warmth);
        vec3 dim = mix(vec3(.50,.58,.70),vec3(.35,.38,.50),warmth);
        bright = mix(bright,vec3(.50,.55,.61),storm*.9); dim = mix(dim,vec3(.26,.30,.36),storm*.9);
        base = mix(base,mix(dim,bright,.55+.45*lit)*lightLevel,thin*(.52+.2*storm));
        base = mix(base,mix(dim,bright,lit)*lightLevel,body*(.72+.2*storm));
        base = mix(base,horizon(ray),1.-smoothstep(-.02,.05,ray.y));
        // Snow bounce below the horizon, seen only by image-based lighting.
        base = mix(base,mix(vec3(.25,.31,.43),vec3(.46,.43,.44),.35+.3*warmth)*lightLevel,smoothstep(-.03,-.30,ray.y));
        base = mix(base,mix(vec3(.022,.045,.085),vec3(.010,.022,.045),smoothstep(0.,.35,ray.y))+sunTint()*.10*pow(hot,3.),dusk>.99?1.:min(1.,dusk*1.25)*smoothstep(.0,.42,ray.y));
        gl_FragColor = vec4(base,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  const mesh = new Mesh(new SphereGeometry(10, 40, 20), material)
  mesh.frustumCulled = false
  mesh.renderOrder = -200
  return mesh
}
