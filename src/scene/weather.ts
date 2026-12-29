import {
  BufferGeometry, BufferAttribute, Color, Group, IcosahedronGeometry, Mesh, MeshStandardMaterial, Points,
  ShaderMaterial, Vector3,
} from 'three'
import { randomSource } from './noise.ts'
import type { Ground } from './ground.ts'
import type { Climber } from '../../shared/trek.ts'
import { LENGTH } from '../../shared/route.ts'

const snowMaterial = () => new ShaderMaterial({
  uniforms: { clock:{value:0}, wind:{value:0}, dpr:{value:1}, amount:{value:0} },
  transparent:true,depthWrite:false,
  vertexShader:`
  uniform float clock,wind,dpr,amount;
  attribute float size;
  varying float alpha;
  void main(){
    vec3 p=position;
    p.x+=clock*(.32+wind)*size + .44*sin(clock*1.4+position.z+size);
    p.y-=clock*(.85+.34*wind+size*.54);
    p.z+=sin(position.x+clock*.43)*.75;
    vec3 offset=mod(p-cameraPosition+12.,24.)-12.;
    vec4 mv=viewMatrix*vec4(cameraPosition+offset,1.);
    gl_Position=projectionMatrix*mv;
    gl_PointSize=clamp(13.*size*dpr/max(.45,-mv.z),1.,9.);
    alpha=(1.-smoothstep(6.,12.,length(offset)))*amount*(.5+size*.31);
  }`,
  fragmentShader:`
    varying float alpha;
    void main(){
      float x=distance(gl_PointCoord,vec2(.5));
      gl_FragColor=vec4(.94,.97,1.,alpha*(1.-smoothstep(.08,.5,x)));
    }`,
})

export class Weather {
  root=new Group()
  private flakes:Points<BufferGeometry,ShaderMaterial>
  private chunks=new Group()
  private hit=new Vector3()
  private lastIce=-1

  constructor(){
    const rng=randomSource(7930)
    const vertices=[],sizes=[]
    for(let i=0;i<3100;i++){
      vertices.push(rng()*24,rng()*24,rng()*24)
      sizes.push(.38+rng()*.99)
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position',new BufferAttribute(new Float32Array(vertices),3))
    geometry.setAttribute('size',new BufferAttribute(new Float32Array(sizes),1))
    this.flakes=new Points(geometry,snowMaterial())
    this.flakes.frustumCulled=false
    this.flakes.renderOrder=8
    this.root.add(this.flakes,this.chunks)
    const ice=new MeshStandardMaterial({color:new Color('#a9d6f1'),flatShading:true,roughness:.31})
    for (let i=0;i<16;i++) {
      const chunk=new Mesh(new IcosahedronGeometry(i===0?.53:.055+rng()*.21),ice)
      chunk.scale.set(1,.76+rng()*.9,.5+rng())
      this.chunks.add(chunk)
    }
    this.chunks.visible=false
  }
  update(g:Ground,p:Climber,time:number,squall:number,wind:number,scale:number){
    const storm=.084 + .87*squall + .095*p.s/LENGTH[g.route]
    const u=this.flakes.material.uniforms
    u.clock.value=time
    u.wind.value=wind*.061
    u.amount.value=Math.min(1,storm*1.34)
    u.dpr.value=scale
    this.flakes.geometry.setDrawRange(0,Math.round(3100*storm))
    const left=p.nextIce-p.time
    if(left<3.3 && p.s>35 && p.nextIce!==this.lastIce){
      this.lastIce=p.nextIce
      const ahead=Math.min(LENGTH[g.route],Math.max(0,p.s+(p.returning?-1:1)*Math.min(left*3,8)))
      this.hit.copy(g.position(ahead,p.iceLane))
    }
    this.chunks.visible=left<=3.3&&p.s>35
    if(this.chunks.visible) {
      this.chunks.children.forEach((fragment,i)=>{
        const f=(i%3)*.12
        const z=Math.sin(i*27)*.64*i
        const fall=left+f
        fragment.position.set(this.hit.x+Math.sin(i*1.62)*i*.24+fall*1.9,
          this.hit.y+.24+fall*(8.9-fall*1.06),this.hit.z+z)
        fragment.rotation.set(time*2+i*3, i*2+time, .45*time+i)
      })
    }
  }
}
