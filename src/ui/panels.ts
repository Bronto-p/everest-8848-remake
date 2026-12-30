import { btn, icon, mmss, num, round, select, escape, type SymbolName } from './icons.ts'
import { specimen } from './lobby.ts'
import { actionsText, drillFacts, drills, medals, modes, routeFacts, routesCN, stationTitles, type Setup, type Trek } from '../play/game.ts'
import { catalogue, isGear, type Item } from '../play/gear.ts'
import { beijingDay, SLOTS, type Journal } from '../host/journal.ts'
import { BOARDS, issueText, type Board, type Rank } from '../host/toy.ts'
import { CAMPS, LENGTH, STATIONS, altitude, conditions, countBits, lengthOf, routes } from '../../shared/route.ts'
import { archives, waypoints } from '../play/lore.ts'
import { profile } from './map.ts'
import { hot } from '../../shared/trek.ts'
import type { Quality } from '../scene/world.ts'
import type { Radio } from '../../shared/radio.ts'
import { SIGNALS } from '../../shared/wire.ts'

export type Panel='safety'|'route'|'drills'|'detail'|'settings'|'board'|'saves'|'help'|'confirm'|'pause'|'bag'|'flow'|'watch'|'guide'|'journal'|'camp'|'team'|'join'|'room'|'leave'|'overwrite'|'warning'|'album'|'remove-shot'|'log'|'archive'|'relic'|'task'|'daily'
export interface Preferences {
  mute:boolean; quality:Quality; controls:'auto'|'touch'|'keys'; motion:boolean; reduced:boolean;
  volume:number; music:number; breath:boolean; blur:boolean; skipFlight:boolean; handson:boolean; learned:boolean; sensitivity:number; camera:'eyes'|'follow'; safety:boolean
}
export const defaults:Preferences={mute:false,volume:.8,music:.6,breath:true,blur:true,quality:'auto',controls:'auto',motion:false,reduced:false,skipFlight:false,handson:true,learned:false,sensitivity:1,camera:'eyes',safety:false}
export function loadOptions():Preferences {
  try {
    const saved=JSON.parse(localStorage.getItem('snowline_options')??'null')
    const p={...defaults}
    if(!saved||typeof saved!=='object')return p
    for(const key of ['mute','skipFlight','reduced','safety','handson','learned','breath','blur'] as const)if(typeof saved[key]==='boolean')p[key]=saved[key]
    if(['auto','cinematic','balanced','economy'].includes(saved.quality))p.quality=saved.quality
    if(['auto','touch','keys'].includes(saved.controls))p.controls=saved.controls
    if(['eyes','follow'].includes(saved.camera))p.camera=saved.camera
    for(const key of ['volume','music'] as const)if(Number.isFinite(saved[key])&&saved[key]>=0&&saved[key]<=1)p[key]=saved[key]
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
function slider(name:string,key:string,value:number){
  const n=Math.round(value*100)
  return `<label class="pref"><b>${name}</b><input type="range" min="0" max="100" step="5" value="${n}" data-range="${key}" style="--n:${n}%"><output>${n}</output></label>`
}
const group=(name:string)=>`<h3 class="group">${name}</h3>`
export function safety(start:boolean){
  return panel('出发须知',`<div class="safety-graphic">${icon('ridge',52)}<b>5200</b>${icon('arrow')}<b>8848.86</b>${icon('arrow')}${icon('tent',34)}</div>
    <h3>攀上峰顶，安全回营</h3><p>沿红色路旗向前。冰隙前抓绳，血氧下降时调高供氧。登顶后会自动转身，返回北坳 C1 才算完成。</p>
    <p class="caution">高海拔攀登有生命危险。游戏中的地形、装备、供氧和救援均为虚构或简化，不可用于现实登山。</p>
    ${btn(start?'accept':'back',start?'了解风险，出发':'我知道了','arrow','primary wide')}`)
}
export function routePanel(s:Setup) {
  return panel('选择路线',routes.map(r=>row('route:'+r,routesCN[r],routeFacts[r],r==='free'?'north':r==='south'?'route':'ridge',s.route===r)).join('')+
    (s.mode==='daily'?'<p>每日挑战使用统一的北坡天气。改选其他路线会切换为经典远征。</p>':''))
}
const drillIcons=['rope','rope','wind','rotate','route','oxygen','signal'] as const
export function drillPanel(s:Setup) {
  return panel('快速练习','<p>单人，不限次数，不占存档，不计排名。</p><div class="drill-grid">'+drills.map((title,i)=>row('drill:'+i,title,drillFacts[i],drillIcons[i],i===s.drill)).join('')+'</div>','wide-sheet')
}
export function dailyPanel(j:Journal,seed:number){
  const c={route:'north' as const,mission:'climb' as const,seed}, at=LENGTH.north*.535
  const bars=Array.from({length:48},(_,i)=>conditions(c,at,i*15).wind), top=Math.max(...bars), k=bars.indexOf(top), done=j.today()
  return panel('今日北坡',`<div class="sync"><b>${beijingDay().replaceAll('-','.')}</b><span>大风口风速预报　最强 <b class="num">${Math.round(top)} km/h</b></span></div>
    <div class="winds">${bars.map((v,i)=>`<i class="${i===k?'peak':''}" style="height:${v/top*100}%"></i>`).join('')}</div><div class="axis"><span>出发</span><span>6 分钟</span><span>12 分钟</span></div>
    <h3>${done?.date===beijingDay()?'今天的首次成绩　'+num(done.score)+' 分':'今天还没有留下足迹'}</h3>
    <p>北京时间零点更新。所有人遇到同样的风雪和落冰，每天只记第一次结算。读档和重复挑战只作练习。</p>${btn('start','挑战今日北坡',undefined,'primary wide')}`)
}
export function archivePanel(mask:number,run?:Trek){
  const all=mask|(run?.body.archives??0)
  return panel('山史档案',`<div class="sync"><b>${countBits(all)} / 9</b><span>沿途石堆上的铭牌会解锁一段往事</span></div>
    <div class="folio">${archives.map(([title,when,text],i)=>all&(1<<i)?`<article><small>${when}</small><h3>${title}</h3><p>${text}</p></article>`:`<article class="sealed">${icon('lock',18)}<h3>档案 ${i+1}</h3><p>尚未发现</p></article>`).join('')}</div>`,'wide-sheet')
}
export function relicPanel(i:number){
  const [title,when,text]=archives[i]
  return panel('山史档案',`<article class="relic"><small>${when}</small><h3>${title}</h3><p>${text}</p></article>${btn('back','收好，继续走','arrow','primary wide')}${btn('archive','查看全部档案',undefined,'quiet wide')}`)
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
    group('画面'),choices('画质',Object.entries(q).map(([k,v])=>select('quality:'+k,v,p.quality===k)).join('')),
    toggle('blur','动态模糊',p.blur),toggle('reduced','减少镜头晃动',p.reduced),toggle('skip-flight','跳过进场动画',p.skipFlight),
    document.fullscreenEnabled&&!container?toggle('fullscreen','全屏',!!document.fullscreenElement):'',
    group('声音'),toggle('mute','游戏声音',!p.mute),slider('主音量','volume',p.volume),slider('音乐','music',p.music),toggle('breath','面罩呼吸声',p.breath),
    group('操作'),
    choices('方式',Object.entries(m).map(([k,v])=>select('controls:'+k,v,p.controls===k)).join('')),
    choices('灵敏度',[.7,1,1.4].map((v,i)=>select('sensitivity:'+v,['平稳','标准','灵敏'][i],v===p.sensitivity)).join('')),
    toggle('motion','陀螺仪环视',p.motion),
    toggle('handson','亲手操作保温壶、帐篷和电台',p.handson),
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
  const data=BOARDS.map((s,i)=>select('board:'+(i+1),s.slice(0,2)+'<span class="wide-only">'+s.slice(2)+'</span>',i+1===slot)).join('')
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
    ['W A S D / 方向键','前后移动、横移'],['鼠标拖动 / R','环视、回正视角'],['空格 / C','按住抓绳、低姿抗风'],
    ['F','调频、查看遗迹、领补给、解冻'],['Q / E','降低、提高氧气流量'],['T / B','扎营、打开补给'],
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
  const supplies=[['water','drink'],['food','eat'],['warmers','warm'],['medicine','aid'],['air','swap'],['cells','cell']] as const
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
export type WatchPage='route'|'weather'|'body'
export function vitals(t:Trek,page:WatchPage='route'){
  const b=t.body,c=t.course,n=LENGTH[c.route], now=conditions(c,b.s,b.time)
  const tabs=`<div class="tabs">${([['route','路线'],['weather','天气'],['body','身体']] as const).map(([id,name])=>select('watch-page:'+id,name,id===page)).join('')}</div>`
  let body=''
  if(page==='route'){
    const camps=[{at:0,name:'BC',done:true},...CAMPS[c.route].map(k=>({at:k.at,name:k.short,done:b.top>=altitude(c,k.at*n)-1})),{at:1,name:'峰顶',done:b.summit}]
    const list=waypoints[c.route], i=Math.max(0,list.filter(stop=>stop[1]*n<=b.s+4).length-1), near=list[i]
    body=`<div class="sync"><b>${t.region}</b><b class="num">${Math.round(altitude(c,b.s))} m</b></div>${profile(c.route,b.s/n,camps,-1,...(innerWidth<640?[370,190]:[640,innerHeight<500?170:230]) as [number,number],true)}
      <p><b>${near[0]}</b>　${near[2]}</p><p class="legend"><i></i>橙段：裂隙、强风或陡岩</p>`
  }
  if(page==='weather')body=`<div class="readouts"><div><small>气温</small><b>${Math.round(now.temp)}°C</b></div><div><small>体感</small><b>${Math.round(now.temp-now.wind*.18)}°C</b></div><div><small>风速</small><b>${Math.round(now.wind)}<em> km/h</em></b></div><div><small>气压</small><b>${Math.round(1013*Math.exp(-altitude(c,b.s)/8000))}<em> hPa</em></b></div></div>
    <h3>沿路预报</h3><div class="forecast">${[0,60,120,180].map(dt=>{
      const w=conditions(c,clampS(b.s+(b.returning?-1:1)*dt*4,lengthOf(c)),b.time+dt)
      return `<div><small>${dt?dt/60+' 分钟后':'此刻'}</small>${icon(w.squall>.4?'wind':'sun',24)}<b>${Math.round(w.temp)}°</b><small>${Math.round(w.wind)} km/h</small></div>`
    }).join('')}</div>`
  if(page==='body'){
    const stats:[SymbolName,string,number][]=[['heart','健康',b.health],['bolt','体力',b.stamina],['droplet','水分',b.hydration],['food','饱食',b.energy],['brain','清醒',b.focus],['oxygen','血氧',b.spo2]]
    const risk=b.spo2<70?'高':b.spo2<80?'中':'低', frost=b.temperature<35?'高':b.temperature<36?'中':'低'
    body=`<div class="bio">${stats.map(([id,name,value])=>`<div>${icon(id,19)}${name}<meter min="0" max="100" low="25" value="${value}"></meter><b>${Math.round(value)}%</b></div>`).join('')}</div>
      <div class="readouts"><div><small>体温</small><b>${b.temperature.toFixed(1)}°C</b></div><div><small>高原反应</small><b class="${risk==='高'?'danger':''}">${risk}</b></div><div><small>冻伤风险</small><b class="${frost==='高'?'danger':''}">${frost}</b></div><div><small>头灯</small><b>${Math.round(b.lamp)}%</b></div></div>${btn('flow','调节供氧','oxygen','secondary wide')}`
  }
  return panel('腕表',tabs+body,'wide-sheet')
}
function clampS(s:number,n:number){return Math.min(n,Math.max(0,s))}
export type GuidePage='goal'|'medal'|'log'
export function guide(t:Trek|undefined, j:Journal, page:GuidePage='goal', log='') {
  const b=t?.body, goal=t?.destination, route=t?.course.route??'north'
  const tabs=`<div class="tabs">${([['goal','探险目标'],['medal','徽章墙 '+countBits(j.medals)+'/'+medals.length],...(t?[['log','本局记录']]:[])] as [GuidePage,string][]).map(([id,name])=>select('guide-page:'+id,name,id===page)).join('')}</div>`
  let body=''
  if(page==='goal')body=`${t&&goal&&b?`<div class="sync"><b>${goal.name} · ${Math.round(Math.abs(goal.at-b.s))} m</b>${btn('map','全景地图','map')}</div>`:''}
    <div class="aims"><section><h3>${icon('signal',19)} 信号接力 <em>${countBits(b?.samples??0)}/5</em></h3><p>找到天线，靠近后调频。锁定三次即可接通，恢复体力和清醒。</p>
      <ol>${stationTitles[route].map((name,i)=>`<li class="${b&&b.samples&(1<<i)?'done':''}"><i>${i+1}</i>${name}<em>${Math.round(5200+3648.86*STATIONS[i])} m</em></li>`).join('')}</ol></section>
    <section>${row('archive','山史档案 '+countBits(j.relics|(b?.archives??0))+'/9','沿途石堆上的九段往事','journal')}${row('album','远征相册','本机保存的山景与合影','camera')}${row('help','操作说明','键盘、鼠标与触屏','help')}
      <p>登顶后沿原路返回${route==='north'?'北坳 C1':'第三座营地'}，才算完成远征。</p></section></div>
    ${t?btn('back','继续攀登','arrow','primary wide'):''}`
  if(page==='medal')body=`<div class="medals">${medals.map((label,i)=>`<div class="${j.medals&(1<<i)?'achieved':''}">${icon(j.medals&(1<<i)?'star':'lock',18)}${label}</div>`).join('')}</div>`
  if(page==='log')body=log
  return panel('远征手册',tabs+body,'wide-sheet')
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
