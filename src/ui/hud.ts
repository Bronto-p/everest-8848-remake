import { btn, icon, mmss, round } from './icons.ts'
import { actionsText, noticeText, type Trek } from '../play/game.ts'
import { RESCUE_TIME, altitude, conditions, lengthOf } from '../../shared/route.ts'
import type { View } from '../scene/world.ts'
import type { Input } from '../play/input.ts'

export function hud(online:boolean){
  return `<section class="hud" aria-label="远征操作">
    <div class="look" data-look aria-label="拖动环顾"></div>
    <div class="hud-top">
      <button class="hud-route glass" data-cmd="map" aria-label="路线与地图">
        <span class="marker">${icon('ridge',23)}</span>
        <span class="alt-read"><b id="alt">5200</b><em> m</em><small id="next"></small></span>
        <i class="progress"><i id="progress"></i></i>
      </button>
      <button class="glass vitals" data-cmd="watch" aria-label="身体数据与腕表">
        <span>${icon('heart',17)}<b id="spo2"></b><em>SpO₂</em></span>
        <span class="temp">${icon('heat',17)}<b id="temp"></b></span>
        <span class="stamina"><i id="stamina"></i></span>
      </button>
      <div class="glass hud-tools">
        ${online?round('team','队伍','group'):''}
        ${round('view','切换视角 V','camera')}
        ${round('pause','暂停 Esc','pause')}
      </div>
    </div>
    <div class="hud-detail">
      <div id="conditions" class="weather"></div>
      <div id="team-mates"></div>
    </div>
    <div id="cue" class="cue" aria-live="polite"></div>
    <button class="dispatch" id="dispatch" data-cmd="log" aria-label="打开电台日志"></button>
    <div class="context-action" id="context"></div>
    <div class="controls">
      <div class="touch-pad">
        <div class="stick" data-hold="stick">
          <i class="stick-tip">${icon('up',17)}</i><b></b><i class="stick-tip">${icon('down',17)}</i>
        </div>
        ${btn('walk','前行','walk','walk-toggle','id="walk" aria-label="连续前行"')}
      </div>
      <div class="hud-belt glass">
        <button class="air-btn" data-cmd="flow" aria-label="调节供氧">
          ${icon('oxygen',20)}<span><small>O₂ <b id="bottle"></b></small><strong id="flow"></strong></span>
        </button>
        ${round('bag','随身补给 B','pack')}
        ${round('camp','扎营 T','tent','camp-hotkey')}
        ${round('pace','快行 P','bolt','fast-hotkey')}
        ${round('center','回正视角 R','focus','center-hotkey')}
        ${round('help','操作帮助','help','help-key')}
      </div>
      <div class="essential">
        <button class="low hold" data-hold="crouch" aria-label="蹲伏">${icon('low',22)}<span>蹲伏 <kbd>C</kbd></span></button>
        <button class="tether hold" data-hold="rope" aria-label="抓绳">${icon('rope',23)}<span>抓绳 <kbd>空格</kbd></span></button>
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

export function renderHud(run:Trek,view:View,input:Input){
  const p=run.body,c=run.course,goal=run.destination
  const shelter=Boolean(p.shelterUntil&&p.time<p.shelterUntil)
  document.querySelector('.hud')?.classList.toggle('resting',shelter)
  const alt=altitude(c,p.s)
  setText('alt',alt>8848.85?'8848.86':String(Math.floor(alt)))
  setText('next',goal.name+' · '+Math.round(Math.abs(goal.at-p.s))+' m')
  setText('spo2',Math.round(p.spo2)+'%',p.spo2<75)
  setText('temp',p.temperature.toFixed(1)+'°',p.temperature<35)
  setText('bottle',Math.round(p.oxygen)+'%',p.oxygen<12)
  setText('flow',p.frozen?'冻结':p.flow?p.flow+' L/min':'已关闭',p.frozen)
  bar('stamina',p.stamina/100)
  bar('progress',p.returning?1-p.s/lengthOf(c):p.s/lengthOf(c))
  const weather=conditions(c,p.s,p.time)
  const seconds=c.mission==='recovery'?Math.max(0,RESCUE_TIME-p.time):p.time
  const label=c.mission==='recovery'?'撤离剩余':run.region
  setText('conditions',label+'  '+mmss(seconds)+'　'+Math.round(weather.temp)+'°C　'+Math.round(weather.wind)+' km/h',c.mission==='recovery'&&seconds<20)
  const warning=run.warning
  const latest=p.time-p.noticeAt<3.25?noticeText[p.notice]:''
  const message=warning||latest||''
  setText('cue',message,Boolean(warning))
  const a=shelter?null:run.prompt
  const context=byId('context')!
  if(context.dataset.action!==(a??'')){
    context.dataset.action=a??''
    context.innerHTML=a?btn('interact',a==='sample'&&c.mission==='recovery'?'取回记录仪':actionsText[a],a==='turn'?'rotate':'signal','primary action'): ''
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
  return `<section class="flight"><div><small>珠峰气象考察队</small><h2 id="shot-label">飞越绒布冰川</h2></div>${btn('skip','跳过','right','secondary')}<div class="film-dip"></div></section>`
}
export function mapOverlay(run:Trek){
  return `<section class="map" data-look>
    <header>${round('back','关闭地图','back')}<h3>路线全貌</h3></header>
    <div class="map-legend">${icon('flag',18)} ${run.region}　${altitude(run.course,run.body.s).toFixed(0)} m</div>
    <div class="map-controls">${round('zoom-in','放大','plus')}${round('zoom-out','缩小','minus')}${round('map-center','全程','focus')}</div>
  </section>`
}
