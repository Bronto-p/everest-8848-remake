// Development-only turntable. look('rocks',{yaw,pitch,zoom,only:['boulder_a'],to:'capture-name'})
import { ACESFilmicToneMapping, Box3, Color, DirectionalLight, Group, PerspectiveCamera, PMREMGenerator, Scene, Vector3, WebGLRenderer } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
const canvas=document.querySelector('canvas')!
const r=new WebGLRenderer({canvas,antialias:true})
r.toneMapping=ACESFilmicToneMapping
const scene=new Scene();scene.background=new Color('#56657a')
scene.environment=new PMREMGenerator(r).fromScene(new RoomEnvironment(),.04).texture
scene.environmentIntensity=.45
const sun=new DirectionalLight('#ffd2a0',3.4);sun.position.set(-3,3,2.4);scene.add(sun)
const cam=new PerspectiveCamera(28,1,.005,300)
type Look={yaw?:number;pitch?:number;zoom?:number;only?:string[];to?:string;size?:[number,number]}
async function look(model:string,{yaw=.35,pitch=.22,zoom=1,only,to=model,size=[1280,720]}:Look={}){
  const gltf=await new GLTFLoader().loadAsync('./models/'+model+'.glb?'+Date.now())
  const all=new Group()
  let x=0
  for(const o of [...gltf.scene.children]){
    if(only&&!only.includes(o.name))continue
    o.position.set(0,0,0)
    const b=new Box3().setFromObject(o),s=b.getSize(new Vector3()),c=b.getCenter(new Vector3()),wide=Math.hypot(s.x*Math.cos(yaw),s.z*Math.sin(yaw))
    const g=new Group();g.add(o);o.position.sub(c);g.rotation.y=yaw
    x+=wide/2;g.position.x=x;x+=wide*.58;all.add(g)
  }
  scene.add(all)
  const b=new Box3().setFromObject(all),c=b.getCenter(new Vector3()),s=b.getSize(new Vector3())
  r.setPixelRatio(1);r.setSize(...size,false);cam.aspect=size[0]/size[1];cam.updateProjectionMatrix()
  const d=Math.max(s.x/cam.aspect,s.y)/(2*Math.tan(.244))*1.1/zoom+s.z*.5
  cam.position.set(c.x,c.y+Math.sin(pitch)*d,c.z+Math.cos(pitch)*d);cam.lookAt(c)
  r.render(scene,cam)
  const blob=await new Promise<Blob|null>(done=>canvas.toBlob(done,'image/jpeg',.9))
  await fetch('/__shot/'+to,{method:'POST',body:blob})
  scene.remove(all)
}
Object.assign(window,{look});document.body.dataset.ready='yes'
