import { btn, icon, mmss, round, type SymbolName } from './icons.ts'
import { actionsText, noticeText, type Trek } from '../play/game.ts'
import type { Action } from '../../shared/trek.ts'
import { RESCUE_TIME, STEADY, altitude, conditions, countBits, lengthOf } from '../../shared/route.ts'
import type { View } from '../scene/world.ts'
import type { Input } from '../play/input.ts'

const gauges=[['health','健康'],['stamina','体力'],['hydration','水分'],['energy','饱食'],['focus','清醒']] as const
export const lessons=[
  ['仰望雪山','拖动画面，看一看前方的山。'],['迈出第一步','推动摇杆或按 W，沿路旗走八米。'],
  ['照顾身体','点一下身体读数，打开腕表。'],['打开氧气','把流量调到 1 L。高处要随时留意血氧。'],
] as const
export function hud(online:boolean){
  return `<section class="hud" aria-label="远征操作">
    <div class="look" data-look aria-label="拖动环顾"></div>
    <div class="hud-top">
      <div class="corner">
        <button class="hud-route glass" data-cmd="map" aria-label="路线与地图">
          <span class="place">${icon('ridge',18)}<b id="region"></b><i id="heading"></i></span>
          <span class="alt-read"><b id="alt">5200</b><em> m</em><small id="clock"></small></span>
          <span class="sky" id="conditions"></span>
          <span class="next">${icon('flag',14)}<b id="next"></b><em id="away"></em></span>
          <i class="progress"><i id="progress"></i></i>
        </button>
        <div id="lesson" class="lesson glass" hidden></div>
        <div id="team-mates"></div>
      </div>
      <button class="glass vitals" data-cmd="watch" aria-label="身体数据与腕表">
        <span class="signs"><span>${icon('heart',16)}<em>SpO₂</em><b id="spo2"></b></span><span>${icon('heat',16)}<b id="temp"></b><em id="feel" class="wide-only"></em></span><span class="wide-only">${icon('bolt',16)}<b id="pulse"></b></span></span>
        <span class="bars">${gauges.map(([id,name])=>`<span><em>${name}</em><b id="n-${id}"></b><i><i id="g-${id}"></i></i></span>`).join('')}</span>
      </button>
      <div class="corner right">
        <div class="tank glass" role="group" aria-label="供氧">
          <span>${icon('oxygen',17)}<em>当前瓶</em><b id="bottle"></b><small id="spare"></small></span>
          <span class="flow-keys">${[0,1,2,3,4].map(n=>`<button type="button" data-cmd="flow:${n}" data-flow="${n}" aria-label="${n?'每分钟 '+n+' 升':'关闭供氧'}">${n?n+'L':'关'}</button>`).join('')}</span>
        </div>
        <div class="glass hud-tools">
          ${online?round('team','队伍','group'):''}${round('view','切换视角 V','camera')}${round('pause','暂停 Esc','pause')}
        </div>
        <button class="relay glass" id="relay" data-cmd="guide" aria-label="信号接力"></button>
      </div>
    </div>
    <div class="lower"><div id="dispatch" class="dispatch" aria-live="polite"></div><div class="ladder glass" id="ladder" role="img" aria-label="冰桥平衡" hidden>
      <span><b>冰桥平衡</b><em id="ladder-tip"></em></span><i class="beam"><i class="safe" style="width:${STEADY*100}%"></i><i class="needle" id="needle"></i></i></div><div id="cue" class="cue" aria-live="polite"></div><div class="context-action" id="context"></div></div>
    <div class="controls">
      <div class="touch-pad">
        <div class="stick" data-hold="stick">
          <i class="stick-tip">${icon('up',17)}</i><b></b><i class="stick-tip">${icon('down',17)}</i>
        </div>
        ${btn('walk','前行','walk','walk-toggle','id="walk" aria-label="连续前行"')}
      </div>
      <div class="hud-belt glass">
        <button class="air-btn" data-cmd="flow" aria-label="调节供氧">
          ${icon('oxygen',20)}<span><small>O₂ <b id="bottle2"></b></small><strong id="flow"></strong></span>
        </button>
        ${round('bag','随身补给 B','pack')}${round('camp','扎营 T','tent','camp-hotkey')}${round('pace','快行 P','bolt','fast-hotkey')}
      </div>
      <div class="essential">
        <button class="low hold" data-hold="crouch" aria-label="低姿抗风">${icon('low',22)}<span>低姿 <kbd>C</kbd></span></button>
        <button class="tether hold" data-hold="rope" aria-label="抓绳">${icon('rope',23)}<span>按住抓绳 <kbd>空格</kbd></span></button>
      </div>
    </div>
    ${btn('hide','', 'eye','reveal','aria-label="显示界面"')}
  </section>`
}
const byId=(id:string)=>document.getElementById(id)
function setText(id:string,value:string,alert=false){
  const el=byId(id)
  if(!el)return
  if(el.textContent!==value)el.textContent=value
  el.classList.toggle('danger',alert)
}
function bar(id:string,progress:number){
  const el=byId(id)
  if(el)el.style.transform='scaleX('+Math.max(0,Math.min(1,progress))+')'
}

export function renderHud(run:Trek,view:View,input:Input,lesson=-1){
  const p=run.body,c=run.course,goal=run.destination
  const shelter=Boolean(p.shelterUntil&&p.time<p.shelterUntil)
  document.querySelector('.hud')?.classList.toggle('resting',shelter)
  const alt=altitude(c,p.s), weather=conditions(c,p.s,p.time)
  setText('region',run.region)
  setText('heading',p.returning?'下撤':'攀升')
  setText('alt',alt>8848.85?'8848.86':alt.toFixed(0))
  setText('next',goal.name);setText('away',Math.round(Math.abs(goal.at-p.s))+' m')
  setText('spo2',Math.round(p.spo2)+'%',p.spo2<75)
  setText('temp',p.temperature.toFixed(1)+'°',p.temperature<35)
  setText('feel','体感 '+Math.round(weather.temp-weather.wind*.18)+'°')
  setText('pulse',String(Math.round(72+(94-p.spo2)*1.3+(100-p.stamina)*.35+(view.controls.forward?14:0))))
  for(const [id] of gauges){const v=p[id];setText('n-'+id,String(Math.round(v)),v<20);bar('g-'+id,v/100);byId('g-'+id)?.classList.toggle('low-level',v<20)}
  for(const id of ['bottle','bottle2'])setText(id,Math.round(p.oxygen)+'%',p.oxygen<12)
  setText('spare','备用 '+p.stock.air)
  setText('flow',p.frozen?'冻结':p.flow?p.flow+' L/min':'已关闭',p.frozen)
  document.querySelectorAll<HTMLElement>('[data-flow]').forEach(k=>k.classList.toggle('active',Number(k.dataset.flow)===p.flow))
  bar('progress',p.returning?1-p.s/lengthOf(c):p.s/lengthOf(c))
  const seconds=c.mission==='recovery'?Math.max(0,RESCUE_TIME-p.time):p.time
  setText('clock',mmss(seconds),c.mission==='recovery'&&seconds<20)
  // The sky holds clear over the first camp, so the readout names what is actually overhead.
  const squall=weather.squall*Math.min(1,Math.max(0,(p.s-13)/50))
  const name=c.fog?'白雾':squall>.45?'暴风雪':squall>.12?'阵雪':weather.wind>45?'高空风':c.mission==='recovery'?(p.time>RESCUE_TIME*.55?'暴风雪逼近':'天色转阴'):Math.cos(p.time*.011)>.1?'日照金山':'晴'
  setText('conditions',name+'　'+Math.round(weather.temp)+'°C　'+Math.round(weather.wind)+' km/h')
  const relay=run.relay, slot=byId('relay')
  if(slot){
    const show=c.mission==='climb'&&run.mode!=='practice'
    slot.hidden=!show
    if(show){const html=icon('signal',16)+`<span>信号接力 <b>${countBits(p.samples)}/5</b></span>${relay?`<em>${relay.name} ${relay.away} m</em>`:''}`;if(slot.dataset.v!==html){slot.dataset.v=html;slot.innerHTML=html}}
  }
  const card=byId('lesson')
  if(card){
    card.hidden=lesson<0||lesson>=lessons.length
    if(!card.hidden&&card.dataset.n!==String(lesson)){
      card.dataset.n=String(lesson)
      card.innerHTML=`<div><em>${lesson+1}/4</em><b>${lessons[lesson][0]}</b>${btn('skip-lesson','跳过')}</div><p>${lessons[lesson][1]}</p>`
    }
  }
  const tilt=run.tilt, ladder=byId('ladder')!
  ladder.hidden=tilt===null
  if(tilt!==null){
    const off=Math.abs(tilt)>STEADY&&!view.controls.rope
    byId('needle')!.style.left=50+tilt*50*(p.returning?-1:1)+'%'
    ladder.classList.toggle('off',off)
    const touch=matchMedia('(pointer:coarse)').matches
    setText('ladder-tip',view.controls.rope?'护绳已抓紧':off?((tilt>0)!==p.returning?'向左':'向右')+'稳住':touch?'左右推摇杆，或按住抓绳':'A / D 微调，或按住空格抓绳')
  }
  const warning=run.warning
  const latest=p.time-p.noticeAt<3.25?noticeText[p.notice]:''
  const message=warning||latest||''
  setText('cue',message,Boolean(warning))
  const a=shelter?null:run.prompt
  const context=byId('context')!
  if(context.dataset.action!==(a??'')){
    context.dataset.action=a??''
    context.innerHTML=a?btn('interact',a==='sample'&&c.mission==='recovery'?'取回记录仪':actionsText[a],({turn:'rotate',archive:'journal',restock:'pack',thaw:'heat',swap:'oxygen'} as Partial<Record<Action,SymbolName>>)[a]??'signal','primary action'): ''
  }
  const toggle=byId('walk')
  toggle?.classList.toggle('active',input.walking)
  if(toggle) {
    const text=toggle.querySelector('span')!
    const title=input.walking?'停步':'前行'
    if(text.textContent!==title)text.textContent=title
    toggle.setAttribute('aria-label',input.walking?'停止前行':'连续前行')
  }
  document.querySelector('.fast-hotkey')?.classList.toggle('active',view.controls.fast)
  document.querySelector('.low')?.classList.toggle('active',view.controls.crouch)
  document.querySelector('.tether')?.classList.toggle('active',view.controls.rope)
  const crew=view.others.map(o=>{
    const body=o.body
    const label=body.outcome==='safe'?'已返营':body.outcome==='failed'?'遇险':!o.online?'掉线':
      body.shelterUntil?'扎营':Math.floor(altitude(c,body.s))+' m'
    return '队员 '+(o.slot+1)+'　'+label+(o.message?'　'+o.message:'')
  }).join('\n')
  setText('team-mates',crew)
}

export function flight(){
  return `<section class="flight"><header><div><b>登山队员</b><i>/</i><span id="shot-label">绒布冰川</span></div>${btn('skip','跳过过场','right','secondary')}</header>
    <div class="subtitle-line quiet"><small>${icon('radio',15)} <span id="pilot-name"></span></small><p id="pilot"></p></div><div class="film-dip"></div></section>`
}
