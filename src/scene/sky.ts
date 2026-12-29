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
  sun: { value: new Vector3(-0.86, 0.51, 0.25).normalize() },
  haze: { value: 0.000295 },
  cloud: { value: weatherNoise() },
  clock: { value: 0 },
  storm: { value: 0 },
  lightLevel: { value: 0.98 },
  warmth: { value: 0.82 },
  head: { value: new Vector3(0,0,-1) },
  lamp: { value: 0 },
  cloudsBelow: { value: 0 },
})
export type Air = ReturnType<typeof atmosphere>
export const skyCommon = `
  uniform vec3 sun;
  uniform sampler2D cloud;
  uniform float clock, storm, haze, lightLevel, warmth;
  vec3 horizon(vec3 dir){
    float aureole = pow(max(0.0, dot(dir, sun)), 3.);
    vec3 cool = vec3(.59,.754,.896);
    vec3 warm = vec3(1.,.772,.521);
    vec3 line = mix(cool, warm, (.13+.87*aureole)*warmth);
    line = mix(line,vec3(.73,.772,.817),storm*.87);
    return mix(vec3(.155,.219,.313),line,lightLevel);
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
      void main(){
        vec3 ray = normalize(local);
        float y = max(0.,ray.y);
        float hot = max(0., dot(ray, sun));
        vec3 line = horizon(ray);
        vec3 zenith = mix(vec3(.022,.046,.098),vec3(.025,.176,.405),lightLevel);
        zenith = mix(zenith,vec3(.40,.47,.535),storm*.8);
        vec3 base = mix(line,zenith,1.-exp(-3.85*y));
        base += vec3(.25,.17,.11)*pow(hot,9.)*lightLevel;
        vec2 uv = ray.xz / (.16 + y);
        uv.x += clock * .002;
        vec2 cirrus = uv * vec2(.12,.23) + .20*texture2D(cloud,uv*.053).rg;
        float wisps = texture2D(cloud,cirrus).r *.61 + texture2D(cloud,cirrus * 3.82 + .06).r*.25 + texture2D(cloud,uv*.94).r*.14;
        float cover = smoothstep(.50-.27*storm,.78,wisps) * (.4+.45*storm) * smoothstep(.015,.17,y);
        vec3 cotton = mix(vec3(.89,.915,.966),vec3(1.,.787,.61),warmth * (1.-y)*.72);
        base = mix(base,cotton*lightLevel,cover);
        base += (1.-storm)*lightLevel*vec3(1.,.753,.45)*(.7*pow(hot,180.)+.25*pow(hot,40.)+smoothstep(.99974,.99989,hot));
        base = mix(base,line,1.-smoothstep(-.08,.015,ray.y));
        gl_FragColor = vec4(base,1.);
      }
    `,
  })
  const mesh = new Mesh(new SphereGeometry(10, 40, 20), material)
  mesh.frustumCulled = false
  mesh.renderOrder = -200
  return mesh
}
