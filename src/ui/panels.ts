import { btn, icon, mmss, num, round, select, escape, type SymbolName } from './icons.ts'
import { specimen } from './lobby.ts'
import { actionsText, drills, medals, modes, routeFacts, routesCN, type Setup, type Trek } from '../play/game.ts'
import { catalogue, isGear, type Item } from '../play/gear.ts'
import { beijingDay, SLOTS, type Journal } from '../host/journal.ts'
import { BOARDS, issueText, type Board, type Rank } from '../host/toy.ts'
import { altitude, conditions, countBits, lengthOf, routes } from '../../shared/route.ts'
import { hot } from '../../shared/trek.ts'
import type { Quality } from '../scene/world.ts'
import type { Radio } from '../../shared/radio.ts'
import { SIGNALS } from '../../shared/wire.ts'

export type Panel='safety'|'route'|'drills'|'detail'|'settings'|'board'|'saves'|'help'|'confirm'|'pause'|'bag'|'flow'|'watch'|'guide'|'journal'|'camp'|'team'|'online'|'join'|'room'|'leave'|'overwrite'|'warning'|'album'|'remove-shot'|'log'
export interface Preferences {
  mute:boolean; quality:Quality; controls:'auto'|'touch'|'keys'; motion:boolean; reduced:boolean;
  skipFlight:boolean; sensitivity:number; camera:'eyes'|'follow'; safety:boolean
}
export const defaults:Preferences={mute:false,quality:'auto',controls:'auto',motion:false,reduced:false,skipFlight:false,sensitivity:1,camera:'eyes',safety:false}
export function loadOptions():Preferences {
  try {
    const saved=JSON.parse(localStorage.getItem('snowline_options')??'null')
    const p={...defaults}
    if(!saved||typeof saved!=='object')return p
    for(const key of ['mute','skipFlight','reduced','safety'] as const)if(typeof saved[key]==='boolean')p[key]=saved[key]
    if(['auto','cinematic','balanced','economy'].includes(saved.quality))p.quality=saved.quality
    if(['auto','touch','keys'].includes(saved.controls))p.controls=saved.controls
    if(['eyes','follow'].includes(saved.camera))p.camera=saved.camera
    if([.7,1,1.4].includes(saved.sensitivity))p.sensitivity=saved.sensitivity
    return p
  } catch{return {...defaults}}
}
export function panel(title:string,body:string,cls=''){
  return `<div class="shade"><section role="dialog" aria-modal="true" aria-labelledby="panel-title" class="sheet ${cls}">
    <header><h2 id="panel-title">${title}</h2>${round('back','关闭','close')}</header>
    <div class="sheet-body">${body}</div></section></div>`
}
const row=(command:string,name:string,info:string,pic:SymbolName,active=false)=>
  `<button class="option ${active?'chosen':''}" data-cmd="${command}">${icon(pic,24)}<span><b>${name}</b><small>${info}</small></span>${icon(active?'check':'right',17)}</button>`
function choices(label:string,values:string){
  return `<div class="pref"><b>${label}</b><div class="tabs">${values}</div></div>`
}
function toggle(command:string,name:string,on:boolean) {
  return `<button data-cmd="${command}" class="toggle" role="switch" aria-checked="${on}"><span>${name}</span><i></i></button>`
}
export function safety(start:boolean){
  return panel('出发须知',`<div class="safety-graphic">${icon('ridge',52)}<b>5200</b>${icon('arrow')}<b>8848.86</b>${icon('arrow')}${icon('tent',34)}</div>
    <h3>攀上峰顶，安全回营</h3><p>沿红色路旗向前。冰隙前抓绳，血氧下降时调高供氧。登顶后会自动转身，沿原路回到大本营才算完成。</p>
    <p class="caution">高海拔攀登有生命危险。游戏中的地形、装备、供氧和救援均为虚构或简化，不可用于现实登山。</p>
    ${btn(start?'accept':'back',start?'了解风险，出发':'我知道了','arrow','primary wide')}`)
}
export function routePanel(s:Setup) {
  return panel('选择路线',routes.map(r=>row('route:'+r,routesCN[r],routeFacts[r],r==='free'?'north':r==='south'?'route':'ridge',s.route===r)).join('')+
    (s.mode==='daily'?'<p>每日挑战使用统一的北坡天气。改选其他路线会切换为经典远征。</p>':''))
}
export function drillPanel(s:Setup) {
  const desc=['沿冰梯穿过裂口，保持抓绳。','先解开冻结的阀门，再抵达前方路标。','从高处出发，沿下撤方向返回 53 米。','取得一台记录仪，折返起点。']
  return panel('专项练习',drills.map((title,i)=>row('drill:'+i,title,desc[i],(['rope','oxygen','wind','signal'] as const)[i],i===s.drill)).join('')+'<p>练习不计榜，也不会改动正式远征存档。</p>')
}
export function itemPanel(id:Item,s:Setup) {
  const [name,price,g,hint]=catalogue[id]
  const has=s.pack[id]>0
  return panel(name,`<div class="detail">${specimen(id)}<div><b>¥${num(price)} · ${g/1000} kg</b><p>${hint}</p><small>已带 ${s.pack[id]} 件</small></div></div>${btn('pick:'+id,isGear(id)&&has?'卸下装备':'加入装备',isGear(id)&&has?'minus':'plus','primary wide')}`)
}

export function settings(p:Preferences,container:boolean,inGame:boolean){
  const q={auto:'自动',economy:'节能',balanced:'均衡',cinematic:'精细'}
  const m={auto:'自动',touch:'触屏',keys:'键鼠'}
  return panel('设置',[
    choices('画质',Object.entries(q).map(([k,v])=>select('quality:'+k,v,p.quality===k)).join('')),
    choices('操作',Object.entries(m).map(([k,v])=>select('controls:'+k,v,p.controls===k)).join('')),
    choices('灵敏度',[.7,1,1.4].map((v,i)=>select('sensitivity:'+v,['平稳','标准','灵敏'][i],v===p.sensitivity)).join('')),
    toggle('mute','游戏声音',!p.mute),toggle('motion','陀螺仪环视',p.motion),
    toggle('reduced','减少镜头晃动',p.reduced),toggle('skip-flight','跳过进场动画',p.skipFlight),
    container?choices('屏幕方向',btn('orient:auto','自动')+btn('orient:portrait','竖屏')+btn('orient:landscape','横屏')):'',
    inGame?row('lock','锁定鼠标','按 Esc 释放，也可直接拖动环顾。','focus'):'',
    row('help','操作说明','键盘、鼠标与多点触控','help'),
    row('safety','安全提示','虚拟路线仅用于游戏','alert'),
  ].join(''))
}

export function saves(j:Journal,inGame:boolean,canSave:boolean,hosted:boolean){
  const status=j.status==='synced'?'云端已同步':j.status==='local'?(j.persistent?'保存在本机':'临时内存'):
    j.status==='conflict'?'有离线存档待合并，请先腾出一个空位':issueText[j.status]
  const header=`<div class="sync"><span>${hosted&&j.awaitingIdentity?'账号待确认 · 离线进度隔离':status}</span>${hosted?btn('sync','同步','rotate'):''}</div>`
  const rows=SLOTS.map((slot,i)=>{
    const data=j.load(slot),manual=i>0&&i<4
    const label=['自动','手动 1','手动 2','手动 3','上次备份'][i]
    const detail=data?routesCN[data.course.route]+' · '+Math.round(altitude(data.course,data.body.s))+' m · '+mmss(data.body.time):'暂无记录'
    return `<div class="slot"><div><b>${label}</b><small>${detail}</small></div>
      ${manual&&canSave?btn('save:'+slot,'保存'):''}${data&&!inGame?btn('resume:'+slot,'继续'):''}
      ${data&&manual?round('erase:'+slot,'清除此存档','close'):''}</div>`
  }).join('')
  return panel('远征存档',header+rows+'<p>经典远征途中自动记录。读档后可以继续探索，不向公开榜单提交成绩。</p>')
}

export function boardPanel(j:Journal,slot:Board){
  const data=BOARDS.map((s,i)=>select('board:'+(i+1),s,i+1===slot)).join('')
  const score=slot===3?j.today():j.best(slot)
  const best=score&&(slot!==3||score.date===beijingDay())?num(score.score)+' 分':'暂无成绩'
  return panel('排行榜',`<div class="tabs board-tabs">${data}</div>
    <div class="sync"><span>本机${slot===3?'今日':'最佳'}　<b>${best}</b></span>${btn('refresh','刷新','rotate')}</div>
    <section id="remote-board" class="ranking"><p>正在读取 B 站榜单…</p></section>`,'boards')
}
export function ranks(rows:Rank[]){
  if(!rows.length)return '<p>该榜位还没有远征成绩。</p>'
  return rows.map(r=>`<div class="rank"><b>${r.rank}</b><span>${escape(r.nickname)}<small>${escape(r.scoreNote)}</small></span><strong>${num(r.score)}</strong></div>`).join('')
}
export function help() {
  const keys=[
    ['W A S D / 方向键','前后移动、横移'],['鼠标拖动 / R','环视、回正视角'],['空格 / C','按住抓绳、蹲伏避险'],
    ['F','读取观测站、回收仪器或解冻'],['Q / E','降低、提高氧气流量'],['T / B','扎营、打开补给'],
    ['V / G / N','切换视角、地图、腕表'],['P / Z','快行、连续前行'],['1 – 4','外套、雪镜、头灯、冰爪'],
    ['K / H / Esc','拍照、净屏、暂停或返回'],
  ]
  return panel('操作说明',`<h3>触屏</h3>
    <p>左手移动摇杆，右手拖动画面环顾。点「前行」即可持续走，点「停步」或接管摇杆停下。横移避开落冰，在冰梯前按住「抓绳」。点海拔看地图，点血氧看腕表。</p>
    <h3>键鼠</h3>${keys.map(([k,v])=>`<div class="info-row"><b>${k}</b><span>${v}</span></div>`).join('')}`)
}
export function pause(t:Trek, soundOn:boolean){
  return panel(t.online?'队伍行动中':'已暂停',`<p class="spaced">${routesCN[t.course.route]} · ${modes[t.mode]}　${mmss(t.body.time)}</p>
    ${t.online?'<p>队友和天气仍在继续。打开菜单时你会原地停步。</p>':''}
    ${btn('back','继续行动','play','primary wide')}
    <div class="control-grid">
      ${btn('map','地图','map')}${btn('watch','腕表','watch')}${btn('guide','任务','flag')}
      ${btn('bag','装备补给','pack')}${btn('camp','扎营','tent')}${btn('center','视角回正','focus')}
      ${btn('pace','切换步速','bolt')}${btn('photo','拍照','camera')}${btn('hide','净屏','eye')}
      ${btn('album','相册','journal')}${btn('mute',soundOn?'静音':'打开声音',soundOn?'volume':'mute')}${btn('log','日志','radio')}
      ${t.online?btn('team','队伍','group'):btn('saves','存档','save')}${btn('settings','设置','settings')}${btn('help','操作','help')}
    </div>
    ${btn('leave','返回营地','home','quiet wide')}`)
}
export function bag(run:Trek) {
  const b=run.body
  const supplies=[['water','drink'],['food','eat'],['warmers','warm'],['medicine','aid'],['air','swap']] as const
  const gear=[['coat','shell'],['goggles','goggles'],['light','lamp'],['crampons','spikes']] as const
  return panel('背包与穿戴',`<div class="supplies">${supplies.map(([k,a])=>
    `<button data-cmd="use:${a}" ${!b.stock[k]?'disabled':''}>${specimen(k)}<b>${actionsText[a]}</b><small>×${b.stock[k]}</small></button>`).join('')}
    <button data-cmd="camp">${specimen('tent')}<b>扎营</b><small>×${b.stock.fuel}</small></button></div>
    <div class="control-grid wear-grid">${gear.map(([k,a])=>select('use:'+a,actionsText[a]+(hot(b,k)?' · 开':' · 关'),hot(b,k))).join('')}</div>
    ${row('retreat',b.returning?'转为上行':'提前下撤',b.summit?'已登顶，继续向大本营下撤。':'调整方向后向前行走。','rotate')}`)
}
export function oxygen(t:Trek){
  const b=t.body
  return panel('供氧',`<div class="oxygen-ind"><span>气瓶剩余 <b>${Math.round(b.oxygen)}%</b></span><span>备用 <b>${b.stock.air}</b> 瓶</span></div>
    <div class="tabs flow">${[0,1,2,3,4].map(n=>select('flow:'+n,n?n+' L':'关闭',b.flow===n)).join('')}</div><p>当前血氧 ${Math.round(b.spo2)}%　·　流量单位 L/min</p>
    ${btn(b.frozen?'use:thaw':'use:swap',b.frozen?'解冻阀门':'更换气瓶','oxygen','primary wide')}`)
}
export function vitals(t:Trek){
  const b=t.body,c=t.course, now=conditions(c,b.s,b.time)
  const stats:[SymbolName,string,number][]=[['heart','健康',b.health],['bolt','体力',b.stamina],['droplet','水分',b.hydration],['food','饱食',b.energy],['oxygen','血氧',b.spo2]]
  return panel('远征腕表',`<div class="sync"><strong>${t.region} · ${Math.round(altitude(c,b.s))} m</strong>${mmss(b.time)}</div>
    <div class="bio">${stats.map(([id,name,value])=>`<div>${icon(id,19)}${name}<meter min="0" max="100" value="${value}"></meter><b>${Math.round(value)}%</b></div>`).join('')}</div>
    <div class="info-row">体温 <b>${b.temperature.toFixed(1)}°C</b></div>
    <div class="info-row">当前天气 <b>${Math.round(now.temp)}°C · 风速 ${Math.round(now.wind)} km/h</b></div>
    <div class="forecast">${[0,60,120,180].map(dt=>{
      const w=conditions(c,clampS(b.s+(b.returning?-1:1)*dt*4,lengthOf(c)),b.time+dt)
      return `<div><small>${dt?'+'+dt/60+' 分钟':'此刻'}</small>${icon(w.squall>.4?'wind':'sun',24)}<b>${Math.round(w.temp)}°</b></div>`
    }).join('')}</div>${btn('flow','调节供氧','oxygen','secondary wide')}`)
}
function clampS(s:number,n:number){return Math.min(n,Math.max(0,s))}
export function guide(t:Trek|undefined, j:Journal) {
  const b=t?.body
  const goal=t?.destination
  return panel('远征手册',`${t&&b&&goal?`<div class="sync"><b>${goal.name} · ${Math.round(Math.abs(goal.at-b.s))} m</b>${btn('map','地图','map')}</div>
    <p>最高 ${num(b.top)} m　·　观测站 ${countBits(b.samples)}/4　·　仪器 ${countBits(b.caches)}/4</p>`:''}
    ${row('album','远征相册','查看本机拍摄的山景和队伍合影。','camera')}
    ${row('help','入门与操作','输入方式、补给、供氧和地图','help')}
    <details open><summary>气象考察</summary><p>风雪窗口短暂。沿橙色路旗上行，在四座气象站旁读取数据，越过冰隙，登顶后原路返营。也可以在背包中选择提前下撤。</p></details>
    <details><summary>回收撤离</summary><p>风暴在 115 秒后封山。取回至少一台记录仪，折返大本营。走得越远，仪器价值越高。返回时才会计分。</p></details>
    <details><summary>冰川与缺氧</summary><p>过桥时按住抓绳以稳定身体。落冰到来时蹲伏或抓绳。高处注意血氧和阀门冻结，气瓶耗尽后及时更换。扎营可恢复体力，消耗一份燃气。</p></details>
    <h3>徽章 · ${countBits(j.medals)} / ${medals.length}</h3>
    <div class="medals">${medals.map((label,i)=>`<div class="${j.medals&(1<<i)?'achieved':''}">${icon('star',18)}${label}</div>`).join('')}</div>`)
}

export function onlinePanel(configured:boolean,route:Setup['route'],recovery:boolean) {
  return panel('联机组队',`<div class="tabs">${select('team-mode:climb','结伴登顶',!recovery)}${select('team-mode:recovery','回收撤离',recovery)}</div>
    <p>${routesCN[route]} · 统一远征装备 · 仅使用队员编号</p>
    ${configured?row('match','匹配队友','找到同路线队友后直接出发。','group')+row('host','创建私房','2 至 4 人，队长决定出发时间。','flag')+row('join','输入房间号','用六位邀请码加入队友。','radio'):`<p class="caution">此版本未连接外部联机服务。可先单人完成远征或回收任务。</p>${btn('solo-recovery','单人回收撤离','signal','primary wide')}`}`)
}
export function teamPanel(radio:Radio){
  const s=radio.latest
  if(!s)return panel('正在连接',`<p>正在与队伍建立联系…</p>${btn('disconnect','取消匹配')}`)
  const waiting=s.phase==='forming'
  const people=s.members.map(m=>`<div class="slot"><div><b>队员 ${m.slot+1} ${m.id===radio.id?'· 我':''} ${m.id===s.leader?'· 队长':''}</b><small>${!m.online?'已断线':m.body.outcome==='safe'?'安全返回':Math.round(altitude(s.course,m.body.s))+' m · 饮水 '+m.body.stock.water}</small></div>
    ${!waiting&&m.id!==radio.id?btn('assist:'+m.id,'送水','droplet'):''}</div>`).join('')
  return panel(s.match&&waiting?'正在匹配':waiting?'组队房间':'同行队员',`<p>${routesCN[s.course.route]} · ${s.course.mission==='climb'?'结伴登顶':'回收撤离'}</p>
    ${!s.match?`<h3 class="code">${s.code}</h3>`:''}${people}
    ${waiting?(!s.match&&s.leader===radio.id?btn('launch-team','一起出发','arrow','primary wide',''):`<p>${s.match?'匹配同一任务的队友':'等待队长出发'}</p>`)+btn('disconnect',s.match?'取消匹配':'退出房间',undefined,'quiet wide'):`<div class="control-grid">${SIGNALS.map((m,i)=>btn('signal:'+i,m)).join('')}</div>${btn('reconnect','重新连接','rotate','quiet wide')}`}`)
}
