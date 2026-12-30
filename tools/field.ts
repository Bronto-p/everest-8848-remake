import { newClimber, rest } from '../shared/trek.ts'
import { routes, type Course, type Route } from '../shared/route.ts'
import { World, type View } from '../src/scene/world.ts'

const canvas=document.querySelector('canvas')!
const output=document.querySelector('output')!
const params=new URLSearchParams(location.search)
const route=params.get('route') as Route
const course:Course={route:routes.includes(route)?route:'north',mission:'climb',seed:42424}
const state=newClimber(course)
const view:View={camera:'eyes',yaw:0,pitch:0,orbit:0,zoom:1,quality:'balanced',time:0,elapsed:0,dt:.016,
  controls:rest(),others:[],reduced:false}
const t=performance.now()
const scene=await World.create(canvas)
scene.prepare(course,0)
const load=performance.now()-t
let playing=false
function render(){
  scene.draw(state,view)
  if(params.has('stats'))output.textContent=JSON.stringify({loadMs:Math.round(load),...scene.stats})
  return scene.stats
}
function inspect(values:Partial<View>={},s=0,returning=false,seconds=0) {
  Object.assign(view,values)
  state.s=s;state.returning=returning;state.time=seconds
  scene.prepare(course,0)
  render()
  return render()
}
function loop(){
  if(!playing)return
  view.time+=1/60;state.time+=1/60
  render()
  requestAnimationFrame(loop)
}
window.addEventListener('resize',render)
window.addEventListener('keydown',e=>{
  if(e.code==='Space'){playing=!playing;if(playing)loop()}
  if(e.code==='KeyV')inspect({camera:view.camera==='eyes'?'follow':'eyes'},state.s,state.returning)
})
async function shot(name:string,...args:Parameters<typeof inspect>){
  inspect(...args)
  const blob=await new Promise<Blob|null>(done=>canvas.toBlob(done,'image/jpeg',.9))
  await fetch('/__shot/'+name,{method:'POST',body:blob})
  return scene.stats
}
/** Run several shots and return shader problems, if any. */
async function shots(list:[string,Partial<View>,number,boolean?,number?][]){
  const stats=[]
  for(const [name,...args] of list)stats.push([name,await shot(name,...args)])
  return {stats,errors:scene['renderer'].info.programs?.flatMap(p=>(p as unknown as {diagnostics?:{fragmentShader:{log:string};vertexShader:{log:string}}}).diagnostics??[]).map(d=>d.fragmentShader.log+d.vertexShader.log)}
}
Object.assign(window,{shots,inspectField:inspect,shot,scene,view,state})
inspect()
document.body.dataset.ready='yes'
