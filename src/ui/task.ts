import { icon } from './icons.ts'

export type TaskKind='relay'|'drink'|'camp'
/** What the 3D scene needs to show while hands are busy. */
export interface TaskView { kind:TaskKind; step:number; value:number; fill:number }
type Step={title:string;hint:string;mode:'tap'|'hold'|'sweep'|'pair'|'slide'}
const plans:Record<TaskKind,{name:string;steps:Step[]}>={
  relay:{name:'调频接力',steps:[1,2,3].map(n=>({title:'锁定第'+'一二三'[n-1]+'频段',hint:'指针进入亮区时按下。',mode:'sweep' as const}))},
  drink:{name:'保温壶',steps:[
    {title:'拧开壶盖',hint:'连续按四下。',mode:'tap'},
    {title:'向杯中倒水',hint:'按住倾斜，松开回正。停在亮区，水才会进杯子。',mode:'hold'},
    {title:'喝下热水',hint:'趁热喝。',mode:'tap'}]},
  camp:{name:'紧急避风',steps:[
    {title:'固定帐角',hint:'左右交替按，把六根地钉踩进雪里。',mode:'pair'},
    {title:'合上帐门',hint:'把拉链拉到最右，或连续按。',mode:'slide'}]},
}
const taps:Partial<Record<TaskKind,number[]>>={drink:[4,0,1]}

/** Small physical jobs. Every one works by touch, mouse or the space bar alone. */
export class Task {
  kind:TaskKind
  step=0
  misses=0
  finished=false
  private value=0
  private fill=0
  private held=false
  private clock=0
  private zone=.5
  private side=0
  private drag=false
  private pulse=0
  private done:(clean:boolean)=>void

  constructor(kind:TaskKind,done:(clean:boolean)=>void){
    this.kind=kind;this.done=done
    this.enter()
  }
  private get plan(){return plans[this.kind]}
  private get now(){return this.plan.steps[this.step]}
  get view():TaskView {
    return {kind:this.kind,step:this.step,value:this.now.mode==='slide'||this.now.mode==='hold'?this.value:this.fill,fill:this.fill}
  }
  private enter(){
    this.value=this.fill=0;this.held=this.drag=false;this.side=0
    this.zone=this.now.mode==='sweep'?.24+Math.random()*.52:.6
  }
  private next(){
    if(this.step<this.plan.steps.length-1){this.step++;this.enter();this.paint(true)}
    else if(!this.finished){this.finished=true;this.done(this.misses===0)}
  }
  private get width(){return this.now.mode==='sweep'?.24-.045*this.step:.24}
  press(side=0){
    if(this.finished)return
    this.pulse=1
    const m=this.now.mode
    if(m==='hold'){this.held=true;return}
    if(m==='sweep'){
      if(Math.abs(this.value-this.zone)<this.width/2+.012)this.next()
      else{this.misses++;document.querySelector('.task .gauge')?.animate([{transform:'translateX(-5px)'},{transform:'translateX(5px)'},{transform:'none'}],{duration:190})}
      return
    }
    if(m==='pair'){
      if(side&&side!==(this.side||side))return
      this.side=side?-side:0
      this.fill+=1/6
    }
    if(m==='tap')this.fill+=1/(taps[this.kind]?.[this.step]||1)
    if(m==='slide')this.value=Math.min(1,this.value+.17)
    if(this.fill>.99||(m==='slide'&&this.value>.985))this.next()
    else this.paint()
  }
  release(){this.held=false;this.drag=false}
  slide(x:number){
    if(this.now.mode!=='slide')return
    this.value=Math.max(this.value,Math.min(1,x))
    if(this.value>.97)this.next();else this.paint()
  }
  key(code:string,down:boolean){
    if(code==='Space'||code==='Enter'||code==='KeyF'){if(down)this.press();else this.release();return true}
    if(['KeyA','ArrowLeft','KeyD','ArrowRight'].includes(code)){
      if(down)this.press(code==='KeyA'||code==='ArrowLeft'?-1:1)
      return true
    }
    return false
  }
  update(dt:number){
    if(this.finished)return
    this.clock+=dt;this.pulse=Math.max(0,this.pulse-dt*5)
    if(this.now.mode==='sweep')this.value=.5+.5*Math.sin(this.clock*(1.9+this.step*.55))
    if(this.now.mode==='hold'){
      this.value=Math.max(0,Math.min(1,this.value+dt*(this.held?.58:-.42)))
      if(Math.abs(this.value-this.zone)<this.width/2)this.fill+=dt*.95
      if(this.fill>=1){this.next();return}
    }
    this.paint()
  }
  bind(root:HTMLElement){
    const pads=root.querySelectorAll<HTMLElement>('[data-pad]'), rail=root.querySelector<HTMLElement>('.rail')
    const stop=(e:PointerEvent)=>{if(e.cancelable)e.preventDefault()}
    pads.forEach(pad=>{
      pad.addEventListener('pointerdown',e=>{stop(e);try{pad.setPointerCapture(e.pointerId)}catch{ /* pointer already gone */ }this.press(Number(pad.dataset.pad))})
      for(const end of ['pointerup','pointercancel','lostpointercapture'] as const)pad.addEventListener(end,()=>this.release())
    })
    if(rail){
      const at=(e:PointerEvent)=>{const r=rail.getBoundingClientRect();this.slide((e.clientX-r.left-24)/(r.width-48))}
      rail.addEventListener('pointerdown',e=>{stop(e);const r=rail.getBoundingClientRect();if((e.clientX-r.left)/r.width<this.value+.25){this.drag=true;try{rail.setPointerCapture(e.pointerId)}catch{ /* pointer already gone */ }}})
      rail.addEventListener('pointermove',e=>{if(this.drag)at(e)})
      for(const end of ['pointerup','pointercancel','lostpointercapture'] as const)rail.addEventListener(end,()=>this.release())
    }
    this.paint()
  }
  private paint(rebuild=false){
    const root=document.querySelector<HTMLElement>('.task')
    if(!root)return
    if(rebuild){root.outerHTML=this.markup();const fresh=document.querySelector<HTMLElement>('.task');if(fresh)this.bind(fresh);return}
    root.style.setProperty('--v',String(this.value));root.style.setProperty('--f',String(Math.min(1,this.fill)))
    root.classList.toggle('good',this.now.mode==='hold'&&Math.abs(this.value-this.zone)<this.width/2)
  }
  markup(){
    const {name,steps}=this.plan,s=this.now,m=s.mode
    const gauge=m==='sweep'||m==='hold'?`<div class="gauge"><i class="zone" style="left:${(this.zone-this.width/2)*100}%;width:${this.width*100}%"></i><i class="needle"></i>${m==='hold'?'<i class="poured"></i>':''}</div>`:
      m==='slide'?`<div class="rail"><i class="teeth"></i><i class="pull">${icon('right',20)}</i></div>`:'<div class="gauge"><i class="poured"></i></div>'
    const pad=(side:number,label:string,key:string)=>`<button type="button" class="pad" data-pad="${side}">${label}<kbd>${key}</kbd></button>`
    const pads=m==='pair'?pad(-1,'左侧地钉','A')+pad(1,'右侧地钉','D'):pad(0,m==='hold'?'按住倒水':m==='sweep'?'锁定':m==='slide'?'拉紧':this.kind==='drink'&&this.step?'喝下':'拧动','空格')
    return `<section class="task" role="dialog" aria-modal="true" aria-label="${name}">
      <button type="button" class="fold" data-cmd="back">收起 ${icon('close',16)}</button>
      <div class="job">
        <div class="stage-name"><b>${name}</b><span>${this.step+1} / ${steps.length}</span>${steps.map((_,i)=>`<i class="${i<=this.step?'on':''}"></i>`).join('')}</div>
        <h3>${s.title}</h3><p>${s.hint}</p>${gauge}<div class="pads">${pads}</div>
      </div></section>`
  }
}
