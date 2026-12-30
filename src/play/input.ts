import { clamp } from '../../shared/route.ts'
import { rest, type Controls } from '../../shared/trek.ts'

const bindings:Record<string,string>={
  KeyF:'interact', KeyV:'view', KeyT:'camp', KeyM:'guide', KeyN:'watch', KeyB:'bag', KeyG:'map',
  KeyP:'pace', KeyQ:'oxygen-', KeyE:'oxygen+', KeyH:'hide', KeyR:'center', KeyZ:'walk', KeyK:'photo',
  Digit1:'shell',Digit2:'goggles',Digit3:'lamp',Digit4:'spikes',Digit5:'bag',Escape:'back',
}
const held:Record<string,string>={
  KeyW:'forward',KeyS:'reverse',KeyA:'left',KeyD:'right',
  ArrowUp:'forward',ArrowDown:'reverse',ArrowLeft:'left',ArrowRight:'right',
  Space:'rope',KeyC:'crouch',ShiftLeft:'fast',ShiftRight:'fast',
}
type Touch = { key:string; node:HTMLElement; x:number; y:number; dx:number; dy:number }
export class Input {
  private keys = new Set<string>()
  private pointers = new Map<number,Touch>()
  private taps = new Map<number,{node:HTMLButtonElement;x:number;y:number}>()
  private lastTap?:{node:HTMLButtonElement;at:number}
  private yaw = 0
  private pitch = 0
  private run = false
  private active = false
  private canLook = false
  private pointerLock = false
  private auto=false
  private pressed = new Set<string>()
  /** Walking keys still under a finger, tracked through menus so closing one does not strand the climber. */
  private legs = new Set<string>()
  private onCommand:(cmd:string)=>void
  private changeView:(dx:number,dy:number)=>void
  private tilt?:{alpha:number;beta:number}
  private sensor=false
  sensitivity=.0032

  constructor(command:(cmd:string)=>void,view:(dx:number,dy:number)=>void){
    this.onCommand=command
    this.changeView=view
    window.addEventListener('keydown',this.onKey)
    window.addEventListener('keyup',this.onKey)
    window.addEventListener('pointerdown',this.down,{passive:false})
    window.addEventListener('pointermove',this.move,{passive:false})
    for(const event of ['pointercancel','pointerup','lostpointercapture'] as const){
      window.addEventListener(event,this.up)
    }
    window.addEventListener('blur',()=>{this.legs.clear();this.clear()})
    window.addEventListener('contextmenu',e=>{if(this.active)e.preventDefault()})
    window.addEventListener('touchmove',e=>{
      if(this.active&&e.cancelable)e.preventDefault()
    },{passive:false})
    document.addEventListener('pointerlockchange',()=>{this.pointerLock=Boolean(document.pointerLockElement)})
    document.addEventListener('mousemove',e=>{
      if(this.pointerLock&&this.canLook)this.rotate(e.movementX,e.movementY)
    })
    window.addEventListener('deviceorientation',e=>{
      if(!this.sensor||!this.active||e.alpha===null||e.beta===null)return
      if(this.tilt) {
        const dx=(e.alpha-this.tilt.alpha+540)%360-180
        const dy=e.beta-this.tilt.beta
        if(Math.abs(dx)<20&&Math.abs(dy)<20)this.rotate(-dx*3.2,-dy*2.3)
      }
      this.tilt={alpha:e.alpha,beta:e.beta}
    })
  }
  setMode(active:boolean,look=active){
    const resumed=active&&!this.active
    if(!active||resumed)this.clear()
    this.active=active
    if(resumed)for(const code of this.legs)this.keys.add(code)
    this.canLook=look
  }
  center(){this.yaw=this.pitch=0;this.tilt=undefined}
  get angles(){return {yaw:this.yaw,pitch:this.pitch}}
  get walking(){return this.auto}
  get fast(){return this.run}
  setPace(fast:boolean){this.run=fast}
  toggleWalk(){this.auto=!this.auto}
  async motion(enable:boolean) {
    const api=window.DeviceOrientationEvent as typeof DeviceOrientationEvent & {requestPermission?:()=>Promise<string>}
    if(!api)return false
    if(enable&&api.requestPermission&&await api.requestPermission()!=='granted')return false
    this.tilt=undefined
    this.sensor=enable
    return true
  }
  private rotate(dx:number,dy:number){
    if(!this.active){this.changeView(dx,dy);return}
    this.yaw-=dx*this.sensitivity
    this.pitch=clamp(this.pitch-dy*this.sensitivity,-1.32,1.21)
  }
  private onKey=(e:KeyboardEvent)=>{
    const code=e.code
    if(e.type==='keyup'){this.keys.delete(code);this.pressed.delete(code);this.legs.delete(code);if(e.key==='Meta')this.legs.clear();return}
    if(e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement||e.metaKey||e.altKey||e.ctrlKey)return
    if(['forward','reverse'].includes(held[code]))this.legs.add(code)
    if(code==='Escape'){
      if(!e.repeat&&!this.pointerLock)this.onCommand('back')
      return
    }
    if(!this.active)return
    if(held[code]){
      e.preventDefault()
      if(['forward','reverse'].includes(held[code]))this.auto=false
      this.keys.add(code)
    }else if(bindings[code]){
      e.preventDefault()
      if(!e.repeat&&!this.pressed.has(code)){
        this.pressed.add(code)
        this.onCommand(bindings[code])
      }
    }
  }
  private down=(e:PointerEvent)=>{
    const target=e.target
    if(!(target instanceof HTMLElement || target instanceof SVGElement)||e.button!==0||!this.canLook)return
    const button=target.closest<HTMLButtonElement>('.hud button[data-cmd]')
    if(this.active&&e.pointerType==='touch'&&!e.isPrimary&&button&&!button.disabled){
      this.taps.set(e.pointerId,{node:button,x:e.clientX,y:e.clientY})
      return
    }
    const node=target.closest<HTMLElement>('[data-hold],[data-look]')
    if(!node||target.closest('[data-cmd]'))return
    const key=node.dataset.hold??'look'
    if(!this.active&&key!=='look')return
    if(e.cancelable)e.preventDefault()
    const item:Touch={key,node,x:e.clientX,y:e.clientY,dx:0,dy:0}
    if(key==='stick'){
      if(Array.from(this.pointers.values()).some(x=>x.key==='stick'))return
      const rect=node.getBoundingClientRect()
      item.x=rect.x+rect.width*.5;item.y=rect.y+rect.height*.5
      this.auto=false
    }
    if(key==='forward'||key==='reverse')this.auto=false
    try{node.setPointerCapture(e.pointerId)}catch{ /* browser already released this pointer */ }
    this.pointers.set(e.pointerId,item)
    if(key!=='look')node.classList.add('is-held')
    if(key==='stick')this.move(e)
  }
  private move=(e:PointerEvent)=>{
    const item=this.pointers.get(e.pointerId)
    if(!item)return
    if(e.cancelable)e.preventDefault()
    const dx=e.clientX-item.x,dy=e.clientY-item.y
    if(item.key==='look'){
      if(!this.pointerLock)this.rotate(dx,dy)
      item.x=e.clientX;item.y=e.clientY
    }else if(item.key==='stick'){
      const span=Math.max(20,item.node.clientWidth*.34)
      const dist=Math.max(span,Math.hypot(dx,dy))
      item.dx=dx/dist;item.dy=dy/dist
      item.node.style.setProperty('--dx',(item.dx*span)+'px')
      item.node.style.setProperty('--dy',(item.dy*span)+'px')
    }
  }
  private up=(e:PointerEvent)=>{
    const tap=this.taps.get(e.pointerId)
    if(tap){
      this.taps.delete(e.pointerId)
      if(e.type==='pointerup' && this.active && !tap.node.disabled &&
        Math.hypot(tap.x-e.clientX,tap.y-e.clientY)<16 &&
        tap.node.contains(document.elementFromPoint(e.clientX,e.clientY))){
        if(e.cancelable)e.preventDefault()
        this.lastTap={node:tap.node,at:performance.now()}
        this.onCommand(tap.node.dataset.cmd!)
      }
      return
    }
    const item=this.pointers.get(e.pointerId)
    if(!item)return
    this.pointers.delete(e.pointerId)
    item.node.classList.remove('is-held')
    item.node.style.removeProperty('--dx');item.node.style.removeProperty('--dy')
    if(e.type==='pointercancel')this.auto=false
  }
  clear(){
    this.auto=false
    for(const item of this.pointers.values()){
      item.node.classList.remove('is-held')
      item.node.style.removeProperty('--dx');item.node.style.removeProperty('--dy')
    }
    this.pointers.clear()
    this.taps.clear()
    this.keys.clear();this.pressed.clear();this.tilt=undefined
    if(document.pointerLockElement)document.exitPointerLock()
  }
  duplicate(button:HTMLButtonElement,e:MouseEvent) {
    if(!this.lastTap||button!==this.lastTap.node||performance.now()-this.lastTap.at>450)return false
    if(e.detail===0 && !('pointerType' in e && e.pointerType==='touch'))return false
    this.lastTap=undefined
    return true
  }
  async lock(){
    const el=document.querySelector<HTMLElement>('[data-look]')
    if(!el?.requestPointerLock)return false
    try{await el.requestPointerLock();return true}catch{return false}
  }
  read(back:boolean):Controls {
    if(!this.active)return rest()
    const down=new Set([...this.keys].map(k=>held[k]))
    let x=0,z=0
    for (const item of this.pointers.values()){
      down.add(item.key)
      if(item.key==='stick'){
        x+=Math.abs(item.dx)>.1?item.dx:0
        z-=Math.abs(item.dy)>.12?item.dy:0
      }
    }
    x+=Number(down.has('right'))-Number(down.has('left'))
    z+=Number(down.has('forward')||this.auto)-Number(down.has('reverse'))
    const dir=back?-1:1
    const angle=this.yaw
    const c=Math.cos(angle)*dir,s=Math.sin(angle)*dir
    return {
      forward:clamp(z*c+x*s,-1,1),side:clamp(x*c-z*s,-1,1),
      rope:down.has('rope'),crouch:down.has('crouch'),fast:this.run||down.has('fast'),
    }
  }
}
