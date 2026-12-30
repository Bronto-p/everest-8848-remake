import {
  DepthTexture, HalfFloatType, LinearFilter, Matrix4, Mesh, NearestFilter, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial,
  UnsignedIntType, Vector2, Vector3, WebGLRenderTarget, type PerspectiveCamera, type WebGLRenderer,
} from 'three'

const vertexShader = 'varying vec2 uv0; void main(){ uv0=uv; gl_Position=vec4(position.xy,0.,1.); }'
const pass = (fragmentShader: string, uniforms: Record<string, { value: unknown }>) =>
  new ShaderMaterial({ vertexShader, fragmentShader: 'varying vec2 uv0;\n' + fragmentShader, uniforms, depthTest: false, depthWrite: false })
const target = (samples = 0) => new WebGLRenderTarget(4, 4, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: samples > 0, samples })
const LEVELS = 5

/** HDR resolve, depth-only ambient occlusion, wide bloom and a filmic grade in one composite. */
export class Post {
  private main = target(4)
  private occlusion = new WebGLRenderTarget(4, 4, { minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false })
  private chain = Array.from({ length: LEVELS }, () => target())
  private quad = new Mesh(new PlaneGeometry(2, 2))
  private scene = new Scene()
  private flat = new OrthographicCamera()
  private inverse = new Matrix4()
  private down = pass(`uniform sampler2D map; uniform vec2 px; uniform float first;
    vec3 get(vec2 o){ vec3 c=min(texture2D(map,uv0+o*px).rgb,vec3(24.)); return first>.5?c/(1.+max(c.r,max(c.g,c.b))*.18):c; }
    void main(){
      vec3 c=get(vec2(0.))*.25;
      c+=(get(vec2(-1.,-1.))+get(vec2(1.,-1.))+get(vec2(-1.,1.))+get(vec2(1.,1.)))*.125;
      c+=(get(vec2(-2.,0.))+get(vec2(2.,0.))+get(vec2(0.,2.))+get(vec2(0.,-2.)))*.0625;
      if(first>.5)c*=smoothstep(.62,1.9,max(c.r,max(c.g,c.b)));
      gl_FragColor=vec4(c,1.);
    }`, { map: { value: null }, px: { value: new Vector2() }, first: { value: 0 } })
  private up = pass(`uniform sampler2D map; uniform vec2 px;
    void main(){
      vec3 c=vec3(0.);
      for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)c+=texture2D(map,uv0+vec2(x,y)*px*1.4).rgb*(x==0?2.:1.)*(y==0?2.:1.);
      gl_FragColor=vec4(c/16.,1.);
    }`, { map: { value: null }, px: { value: new Vector2() } })
  private ao = pass(`uniform sampler2D depth; uniform mat4 inverseP; uniform vec2 px; uniform float aspect,focal;
    vec3 at(vec2 u){ vec4 p=inverseP*vec4(u*2.-1.,texture2D(depth,u).r*2.-1.,1.); return p.xyz/p.w; }
    void main(){
      // Half-size pixels fall exactly between full-size texels, so snap to one before differencing.
      vec2 uvs=(floor(uv0/px)+.5)*px;
      vec3 p=at(uvs);
      if(p.z<-70.){ gl_FragColor=vec4(1.); return; }
      vec3 l=at(uvs-vec2(px.x,0.)),r=at(uvs+vec2(px.x,0.)),b=at(uvs-vec2(0.,px.y)),t=at(uvs+vec2(0.,px.y));
      vec3 dx=abs(r.z-p.z)<abs(p.z-l.z)?r-p:p-l, dy=abs(t.z-p.z)<abs(p.z-b.z)?t-p:p-b;
      vec3 n=normalize(cross(dx,dy));
      float reach=mix(.16,1.15,smoothstep(1.,7.,-p.z));
      // Sixteen rotations in a 4x4 tile, exactly the footprint the composite blur removes.
      vec2 cell=floor(mod(gl_FragCoord.xy,4.)); float spin=6.2832*fract((cell.x*5.+cell.y*7.+mod(cell.x*cell.y,3.)*2.)/16.);
      float total=0.;
      for(int i=0;i<10;i++){
        float k=(float(i)+.5)/10.; float a=spin+float(i)*2.39996;
        vec2 o=vec2(cos(a),sin(a)*aspect)*sqrt(k)*reach*focal/-p.z*.5;
        vec3 d=at((floor((uvs+o)/px)+.5)*px)-p; float m=length(d);
        total+=max(0.,dot(n,d)/max(m,.001)-.10-.004*-p.z)*(1.-smoothstep(reach*.55,reach*1.7,m));
      }
      gl_FragColor=vec4(vec3(clamp(1.-total/10.*2.5,0.,1.)),1.);
    }`, { depth: { value: null }, inverseP: { value: this.inverse }, px: { value: new Vector2() }, aspect: { value: 1 }, focal: { value: 1 } })
  private final = pass(`uniform sampler2D map,bloom,shade,depth; uniform vec2 aoPx; uniform mat4 reproject; uniform float smear,keep,useAO,clock,storm,cold,pulse,near,far;
    float linear(float z){ return near*far/(far-z*(far-near)); }
    float occlusion(){
      float z=linear(texture2D(depth,uv0).r), sum=0., w=0.;
      for(int x=-1;x<=2;x++)for(int y=-1;y<=2;y++){
        vec2 u=uv0+(vec2(x,y)-.5)*aoPx; float k=1./(.02+abs(linear(texture2D(depth,u).r)-z)/z*9.); sum+=texture2D(shade,u).r*k; w+=k;
      }
      return sum/w;
    }
    // Stephen Hill's fitted ACES transform.
    vec3 aces(vec3 c){
      c=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*c;
      c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081);
      return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c,0.,1.);
    }
    void main(){
      vec3 c=texture2D(map,uv0).rgb;
      float z=texture2D(depth,uv0).r;
      if(smear>0.&&linear(z)>max(1.5,keep)){
        // Where was this point a frame ago? Average along that path. The climber's own hands stay sharp.
        vec4 was=reproject*vec4(vec3(uv0,z)*2.-1.,1.);
        vec2 path=(uv0-(was.xy/was.w*.5+.5))*smear; path*=min(1.,.028/max(length(path),1e-5));
        if(length(path)>.0006){
          float w=1.;
          for(int i=0;i<6;i++){ vec2 u=uv0+path*((float(i)+.5)/6.-.5); float k=linear(texture2D(depth,u).r)>max(1.5,keep)?1.:0.; c+=texture2D(map,u).rgb*k; w+=k; }
          c/=w;
        }
      }
      if(useAO>.5){ float o=occlusion(); c*=mix(vec3(o*o*.55+o*.45),vec3(1.),smoothstep(.9,3.,max(c.r,c.g))*.6); }
      c+=texture2D(bloom,uv0).rgb*mix(.105,.05,storm);
      vec2 e=uv0-.5; float r=dot(e,e);
      c*=1.-smoothstep(.16,.78,r)*.55;
      c=aces(c*1.42);
      // Split tone: teal in the shade, peach in the light.
      float l=dot(c,vec3(.2126,.7152,.0722));
      c+=mix(vec3(-.010,.002,.022),vec3(.016,.004,-.014),smoothstep(.12,.78,l))*(1.-storm*.6);
      c=mix(vec3(l),c,1.10-.16*storm);
      c=mix(c,vec3(.80,.89,.98)*(l*.55+.42),cold*smoothstep(.08,.5,r)*.75);
      c=mix(c,vec3(.16,.02,.02),pulse*smoothstep(.10,.5,r)*.7);
      c=pow(max(c,0.),vec3(1./2.2));
      c+=(fract(sin(dot(gl_FragCoord.xy+mod(clock,7.)*61.,vec2(12.9898,78.233)))*43758.5453)-.5)*.014;
      gl_FragColor=vec4(c,1.);
    }`, { map: { value: null }, bloom: { value: null }, shade: { value: null }, depth: { value: null }, aoPx: { value: new Vector2() }, useAO: { value: 1 },
      clock: { value: 0 }, storm: { value: 0 }, cold: { value: 0 }, pulse: { value: 0 }, near: { value: .1 }, far: { value: 100 }, reproject: { value: new Matrix4() }, smear: { value: 0 }, keep: { value: 0 } })
  private last = new Matrix4()
  private now = new Matrix4()
  private seen = new Vector3()

  constructor() {
    this.main.depthTexture = new DepthTexture(4, 4, UnsignedIntType)
    this.main.depthTexture.minFilter = this.main.depthTexture.magFilter = NearestFilter
    this.quad.frustumCulled = false
    this.scene.add(this.quad)
  }
  resize(w: number, h: number) {
    this.main.setSize(w, h)
    this.occlusion.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1))
    this.chain.forEach((t, i) => t.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))))
  }
  private run(r: WebGLRenderer, material: ShaderMaterial, to: WebGLRenderTarget | null, clear = true) {
    this.quad.material = material
    const auto = r.autoClear
    r.autoClear = clear
    r.setRenderTarget(to)
    r.render(this.scene, this.flat)
    r.autoClear = auto
  }
  render(r: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, look: { clock: number; storm: number; cold: number; pulse: number; ao: boolean; blur: boolean; keep?: number }) {
    const shadows = r.shadowMap.needsUpdate
    r.setRenderTarget(this.main)
    r.render(scene, camera)
    r.shadowMap.needsUpdate = false
    const triangles = r.info.render.triangles, calls = r.info.render.calls
    if (look.ao) {
      const u = this.ao.uniforms
      this.inverse.copy(camera.projectionMatrixInverse)
      u.depth.value = this.main.depthTexture
      u.px.value.set(1 / this.main.width, 1 / this.main.height)
      u.aspect.value = camera.aspect
      u.focal.value = camera.projectionMatrix.elements[0]
      this.run(r, this.ao, this.occlusion)
    }
    let from = this.main
    for (const [i, t] of this.chain.entries()) {
      this.down.uniforms.map.value = from.texture
      this.down.uniforms.px.value.set(1 / from.width, 1 / from.height)
      this.down.uniforms.first.value = i ? 0 : 1
      this.run(r, this.down, t)
      from = t
    }
    this.up.transparent = true
    this.up.blending = 2
    for (let i = LEVELS - 1; i > 0; i--) {
      this.up.uniforms.map.value = this.chain[i].texture
      this.up.uniforms.px.value.set(1 / this.chain[i].width, 1 / this.chain[i].height)
      this.run(r, this.up, this.chain[i - 1], false)
    }
    const u = this.final.uniforms
    u.map.value = this.main.texture
    u.bloom.value = this.chain[0].texture
    u.shade.value = this.occlusion.texture
    u.depth.value = this.main.depthTexture
    u.aoPx.value.set(1 / this.occlusion.width, 1 / this.occlusion.height)
    u.useAO.value = look.ao ? 1 : 0
    u.clock.value = look.clock; u.storm.value = look.storm; u.cold.value = look.cold; u.pulse.value = look.pulse
    // A cut or a teleport must not smear, so blur only continues from a nearby viewpoint.
    const at = camera.matrixWorld.elements
    const jump = Math.hypot(at[12] - this.seen.x, at[13] - this.seen.y, at[14] - this.seen.z)
    this.now.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    u.reproject.value.copy(this.now).invert().premultiply(this.last)
    u.keep.value = look.keep ?? 0
    u.smear.value = look.blur && jump < 1.5 ? .55 : 0
    this.last.copy(this.now); this.seen.set(at[12], at[13], at[14])
    u.near.value = camera.near; u.far.value = camera.far
    this.run(r, this.final, null)
    r.shadowMap.needsUpdate = shadows && false
    return { triangles, calls }
  }
  dispose() {
    for (const t of [this.main, this.occlusion, ...this.chain]) t.dispose()
    this.main.depthTexture?.dispose()
    for (const m of [this.down, this.up, this.ao, this.final]) m.dispose()
    this.quad.geometry.dispose()
  }
}
