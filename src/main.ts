import './ui/style.css'
import './ui/lobby.css'
import './ui/field.css'
import './ui/panels.css'
import { Radio, type RadioEvent } from '../shared/radio.ts'
import { errors, SIGNALS, type Join } from '../shared/wire.ts'
import { rest, type Action } from '../shared/trek.ts'
import { altitude, conditions, countBits, LENGTH, type Route } from '../shared/route.ts'
import { beijingDay, type Difficulty, type Slot } from './host/journal.ts'
import { ToyRuntime } from './host/runtime.ts'
import { issue, issueText, type Board } from './host/toy.ts'
import { Input } from './play/input.ts'
import { adjust, issueWithPack, items, preset, type Item } from './play/gear.ts'
import { courseFor, modes, preserveAuto, recordMilestones, standardSetup, Trek, type Mode } from './play/game.ts'
import { Soundscape } from './play/sound.ts'
import { Album, picture } from './play/album.ts'
import { FieldLog } from './play/dispatch.ts'
import { photos, viewfinder } from './ui/album.ts'
import type { Quality, View, World } from './scene/world.ts'
import { btn, escape, icon, num } from './ui/icons.ts'
import * as panels from './ui/panels.ts'
import type { Panel } from './ui/panels.ts'
import { home, gear, outcome } from './ui/lobby.ts'
import { flight, hud, mapOverlay, renderHud } from './ui/hud.ts'

type Page='home'|'gear'|'air'|'play'|'map'|'photo'|'result'|'loading'
const main=document.querySelector<HTMLElement>('#stage')!
const modal=document.querySelector<HTMLElement>('#panel')!
const toast=document.querySelector<HTMLElement>('#notice')!
const canvas=document.querySelector<HTMLCanvasElement>('#world')!
const cover=document.querySelector<HTMLImageElement>('#cover')!
const config=import.meta.env.VITE_EXPEDITION_URL
const server=import.meta.env.DEV?'ws://127.0.0.1:8787/expedition':
  typeof config==='string'&&/^wss:\/\/[a-z0-9.-]+(?::\d+)?\/expedition$/i.test(config)?config:''
const prefs=panels.loadOptions()
const setup=standardSetup()
const sound=new Soundscape()
const album=new Album()
const fieldLog=new FieldLog()
let selectedPhoto:number|null=null, snapping=false
const inToy=window.top!==window||/(^|\.)(bilibilitoy|bilibili)\.com$/i.test(location.hostname)
const host=new ToyRuntime(()=>saveLocal(),!inToy)
const journal=host.journal
const radio=new Radio(server,network)
const stack:Panel[]=[]
const current=()=>stack.at(-1)
let page:Page='home'
let run:Trek|undefined
let world:World|undefined, building:Promise<World>|undefined
let selected:Item='coat',category=0, board:Board=1
let fullModel=false, teamRecovery=false, submitting=false, submitted=false
let selectedSlot:Slot='one',erase=false
let queued:Action|undefined
let nextPaint=0
let pendingStart:(()=>void)|undefined
let toastTimeout=0, job=0, boardLoad=0, lastLocal=0, lastZone=-1, lastRender=0
let prevTime=performance.now(), lastHud=0, phaseTime=0, eligible=false
let playingTeam=false, stableCamera=prefs.camera
let finishedMessage='',hintUntil=0
let offline=false
const steps:number[]=[]
const view:View={camera:prefs.camera,orbit:0,zoom:1,elapsed:0,time:0,dt:0,controls:rest(),
  yaw:0,pitch:0,quality:prefs.quality,reduced:prefs.reduced,others:[]}
const input=new Input(command,(dx,dy)=>{
  if(page==='photo'){
    view.yaw-=dx*.0035
    view.pitch=Math.max(-1.45,Math.min(1.45,view.pitch-dy*.0035))
    return
  }
  view.orbit+=dx*.009
  if(page==='map')view.zoom=Math.min(1.55,Math.max(.55,view.zoom+dy*.0024))
})

function message(t:string,ms=2400){
  window.clearTimeout(toastTimeout)
  toast.textContent=t
  toast.classList.toggle('active',Boolean(t))
  toastTimeout=window.setTimeout(()=>{toast.classList.remove('active');toast.textContent=''},ms)
}
function applyPrefs(){
  try{localStorage.setItem('snowline_options',JSON.stringify(prefs))}catch{ /* ephemeral settings */ }
  document.body.dataset.controls=prefs.controls
  document.body.classList.toggle('reduce',prefs.reduced)
  input.sensitivity=prefs.sensitivity*.0034
  view.quality=prefs.quality
  view.reduced=prefs.reduced
  sound.setMute(prefs.mute)
}
function updateMode(){
  const active=page==='play'&&stack.length===0&&!offline
  const canLook=active||((page==='map'||page==='gear'||page==='photo')&&!stack.length)
  input.setMode(active,canLook)
  if(!active&&run?.online)radio.input(rest(),performance.now()+300)
  main.inert=stack.length>0
  if(!active&&page==='play')view.controls=rest()
}
function render(){
  const savedScroll=main.querySelector('.catalog')?.scrollTop??0
  document.body.dataset.page=page
  document.body.classList.toggle('full-model',fullModel)
  canvas.hidden=page==='home'||page==='loading'
  cover.hidden=!canvas.hidden
  let markup=''
  if(page==='home')markup=home(setup,prefs.mute,!!journal.load('auto'))
  if(page==='gear')markup=gear(setup,category,fullModel)
  if(page==='loading')markup=`<section class="loading"><span>${icon('ridge',36)} 正在准备山地</span><i></i>${btn('home','返回',undefined,'quiet')}</section>`
  if(page==='air')markup=flight()
  if(page==='play'&&run)markup=hud(run.online)
  if(page==='map'&&run)markup=mapOverlay(run)
  if(page==='photo'&&run)markup=viewfinder(run)
  if(page==='result'&&run)markup=outcome(run,finishedMessage,!!host.container)
  main.innerHTML=markup
  const list=main.querySelector('.catalog')
  if(list)list.scrollTop=savedScroll
  if(page==='play'&&run)renderHud(run,view,input)
  updateMode()
}
function open(name:Panel,replace=false){
  if(toast.classList.contains('active'))message('')
  if(replace)stack.pop()
  if(current()!==name)stack.push(name)
  renderModal()
}
function clearModals(){
  album.clearUrls()
  stack.length=0
  modal.innerHTML=''
  boardLoad++
  updateMode()
}
function back(){
  if(current()){
    if(['room','join'].includes(current()!)){radio.close();playingTeam=false}
    if(current()==='confirm'||current()==='warning')pendingStart=undefined
    stack.pop()
    renderModal()
  }else if(page==='map'||page==='photo'){page='play';view.camera=stableCamera;render()}
  else if(page==='play'){open('pause');saveLocal(true)}
  else if(page==='air')skipIntro()
  else if(page==='gear'&&fullModel){fullModel=false;render()}
  else if(page!=='home')toHome()
}
function toHome(){
  job++
  if(run?.saveable)saveLocal(true)
  playingTeam=false
  radio.close()
  run=undefined
  page='home'
  view.others=[]
  document.body.classList.remove('clean')
  fullModel=false;offline=document.hidden
  input.center();input.setPace(false)
  message('')
  clearModals()
  sound.pause(document.hidden);sound.lobby()
  render()
}
function getWorld(){
  if(!building){
    building=import('./scene/world.ts').then(module=>module.World.create(canvas))
      .catch(err=>{building=undefined;throw err})
  }
  return building
}
async function prepare(ready:()=>void) {
  const id=++job
  performance.mark('snowline:prepare')
  clearModals()
  page='loading'
  render()
  try{
    world=await getWorld()
    if(id!==job)return
    ready()
    performance.mark('snowline:scene')
    prevTime=performance.now()
    lastRender=0
    render()
  }catch(error){
    if(id!==job)return
    toHome()
    message('三维场景加载失败，请检查 WebGL 和资源后重试',5500)
    if(import.meta.env.DEV)console.error(error)
  }
}
function fitting(){
  const course=courseFor(setup)
  void prepare(()=>{
    world!.prepare(course,setup.color)
    const outfit=new Trek(setup,course)
    run=outfit
    view.camera='fit';view.orbit=-.52
    page='gear';fullModel=false
  })
}
function safetyThen(action:()=>void){
  if(!prefs.safety){
    pendingStart=action;open('confirm')
  }else action()
}
function start(ignore=false){
  const problem=issueWithPack(setup.pack)
  if(!ignore&&problem&&setup.mode!=='practice'){
    pendingStart=()=>start(true)
    open('warning')
    return
  }
  safetyThen(()=>enter(new Trek(setup)))
}
function enter(t:Trek){
  const intro=!t.online&&!t.restored&&t.mode==='classic'&&!prefs.skipFlight
  void prepare(()=>{
    if(t.online&&(!radio.me||!playingTeam)){toHome();return}
    if(t.online&&radio.me)t.body=radio.me.body
    preserveAuto(journal,t)
    if(!t.autosave)message('有离线存档待合并，本局请使用手动存档。',5200)
    run=t
    fieldLog.reset(t)
    world!.prepare(t.course,t.color)
    phaseTime=view.time=0
    input.setPace(false);input.center()
    stableCamera=prefs.camera
    view.camera=intro?'air':stableCamera
    view.elapsed=0
    view.controls=rest()
    view.others=t.online?radio.latest?.members.filter(m=>m.id!==radio.id)??[]:[]
    view.slot=t.online?radio.me?.slot:undefined
    page=intro?'air':'play'
    sound.lobby(false)
    if(intro)sound.approach()
    eligible=!t.restored&&t.course.route!=='free'&&t.mode!=='practice'&&
      (t.mode!=='daily'||journal.today()?.date!==beijingDay())
    submitted=submitting=false
    queued=undefined
    hintUntil=t.body.time+(t.restored?2:9)
    lastLocal=t.body.time;lastZone=-1
    steps.length=0
  })
}
function skipIntro(){
  page='play';view.camera=stableCamera
  phaseTime=0;sound.lobby(false)
  input.center()
  render()
}
function saveLocal(sync=false) {
  if(!run?.saveable||!run.autosave||!['play','map','photo'].includes(page))return
  try{
    if(!run.remember(journal)){message('离线进度待处理，请改用手动存档。',4600);return}
    lastLocal=run.body.time
    if(sync)void host.sync()
  }catch{message('存档暂时无法写入')}
}
function saveManual(){
  if(erase)journal.checkpoint(selectedSlot,null)
  else if(run?.saveable)journal.checkpoint(selectedSlot,run.snapshot())
  else return
  void host.sync()
  stack.length=0
  open('saves')
  message(erase?'已清空此存档':'当前进度已记录')
}
function finish(t:Trek){
  if(page==='result')return
  page='result'
  clearModals()
  document.body.classList.remove('clean')
  sound.lobby()
  if(t.autosave&&!t.online&&t.mode==='classic'&&journal.load('auto')?.course.seed===t.course.seed)journal.checkpoint('auto',null)
  if(t.mode==='daily'&&t.date!==beijingDay())eligible=false
  if(t.body.outcome==='safe'){
    if(t.mode==='practice')journal.unlock(5)
    else {
      if(t.course.mission==='recovery'){
        journal.unlock(7);if(countBits(t.body.caches)===4)journal.unlock(11)
      }else{
        journal.unlock(1)
        if(t.level==='alpine')journal.unlock(3)
        if(t.online)journal.unlock(8)
        if(t.course.route==='free')journal.unlock(10)
        if(t.mode==='daily')journal.unlock(4)
        if(countBits(t.body.samples)===4)journal.unlock(6)
      }
    }
  }
  if(eligible&&(t.ranked||t.mode==='daily'))journal.record({
    board:t.board,score:t.points,seconds:Math.round(t.body.time),date:t.date,top:t.body.top,
  })
  if(journal.best(1)&&journal.best(2))journal.unlock(2)
  if(!eligible)t.restored=true
  finishedMessage=t.ranked?(host.container?'本次成绩已记入远征记录，可自行提交到 B 站。':'本次成绩已记入本机远征记录。'):t.mode==='practice'?'练习不计入排行榜。':t.body.outcome==='safe'?'本次旅程不计入公开榜单。':'整理补给，再次出发。'
  void host.sync()
  render()
}
async function submit(){
  if(!run?.ranked||!eligible||submitted||submitting)return
  const t=run
  submitting=true
  const setStatus=(text:string)=>{
    const line=document.getElementById('score-state')
    if(line&&run===t)line.textContent=text
  }
  setStatus('等待 B 站确认…')
  try{
    const best=await host.board.submit(t.board,t.points,panelsNote(t))
    if(run!==t)return
    submitted=true
    setStatus('提交成功 · 榜位最佳 '+num(best)+' 分')
    const button=main.querySelector<HTMLButtonElement>('[data-cmd="submit"]')
    if(button){button.dataset.cmd='board';button.textContent='查看排行'}
  }catch(e){setStatus(issueText[issue(e)]+'，本机记录已保留。')}
  finally{if(run===t)submitting=false}
}
function panelsNote(t:Trek){
  return modes[t.mode]+' · '+Math.floor(t.body.top)+' m · '+Math.floor(t.body.time)+' 秒'
}
function network(e:RadioEvent){
  if(e.kind==='error'){
    const text=e.reason==='network'?'无法连接房间服务':e.reason==='version'?'联机版本不一致':errors[e.reason]
    if(radio.connection==='left'&&!playingTeam)clearModals()
    message(text,3800)
    return
  }
  if(e.kind==='status'){
    if(e.status==='retrying')message('连接中断，正在恢复队伍…',9000)
    if(e.status==='joined')message('')
    if(e.status==='left'&&playingTeam){
      playingTeam=false
      if(page!=='result'){toHome();message('已离开房间',3200)}
    }
    return
  }
  const state=e.frame
  const me=radio.me
  if(!me)return
  if(state.phase==='forming'){
    if(current()!=='room')open('room')
    else renderModal()
    return
  }
  if(!playingTeam){
    playingTeam=true
    const t=new Trek({...standardSetup(),route:state.course.route,color:(me.slot+1)%8,
      mode:state.course.mission==='climb'?'classic':'recovery'},state.course)
    t.body=me.body
    t.online=true
    enter(t)
    return
  }
  if(run?.online){
    if(run.body.returning!==me.body.returning)input.center()
    recordMilestones(journal,me.body,run.course,run.body)
    run.body=me.body
    view.others=state.members.filter(m=>m.id!==me.id)
    if(me.body.outcome!=='active'&&page!=='loading')finish(run)
  }
}
function connect(cmd:Join){
  if(!server)return message('未设置联机地址')
  safetyThen(()=>{
    stack.length=0
    open('room')
    radio.connect(cmd)
  })
}
function action(a:Action) {
  if(!run||!['play','map'].includes(page))return
  const b=run.body
  if(b.heldUntil>b.time) {
    if(a!=='sample'&&a!=='turn'&&a!=='thaw'&&a!=='camp'){
      queued=a
      clearModals()
      message('当前动作完成后使用',Math.max(350,(b.heldUntil-b.time)*1000))
    }else message('动作进行中')
    return
  }
  if(a==='turn'&&b.summit){message('已登顶，请沿路下撤');return}
  const stock={drink:'water',eat:'food',aid:'medicine',camp:'fuel',warm:'warmers',swap:'air'} as const
  if(a in stock&&b.stock[stock[a as keyof typeof stock]]===0){
    message('没有可用补给');return
  }
  if(run.online)radio.send({type:'action',action:a})
  else run.act(a)
  world?.animate(a,view.time)
  if(a==='camp'&&!run.online)recordMilestones(journal,b,run.course)
  if(a==='turn')input.center()
  if(a==='camp')saveLocal(true)
  if(current()&&['flow','bag'].includes(current()!)&&['lamp','goggles','spikes','shell','swap'].includes(a)){
    if(run.online)setTimeout(()=>{if(['flow','bag'].includes(current()??''))renderModal()},170)
    else renderModal()
  }else clearModals()
}
function renderModal(){
  const id=current()
  album.clearUrls()
  let html=''
  if(!id){clearModals();return}
  switch(id){
    case 'confirm':case 'safety':html=panels.safety(id==='confirm');break
    case 'warning':html=panels.panel('出发前检查',`<p class="caution">${issueWithPack(setup.pack)}</p>${btn('gear','调整装备','pack','primary wide')}${btn('accept','仍然出发',undefined,'quiet wide')}`);break
    case 'drills':html=panels.drillPanel(setup);break
    case 'route':html=panels.routePanel(setup);break
    case 'detail':html=panels.itemPanel(selected,setup);break
    case 'settings':html=panels.settings(prefs,!!host.container?.canSwitch,page==='play');break
    case 'saves':html=panels.saves(journal,page!=='home',!!run?.saveable&&page==='play',!!host.container);break
    case 'overwrite':html=panels.panel(erase?'清空存档':'覆盖存档',`<p>${erase?'清空后无法继续此远征。':'此位置原有的进度将被替换。'}</p>${btn('confirm-slot',erase?'确认清空':'确认覆盖',undefined,'primary wide')}`);break
    case 'board':html=panels.boardPanel(journal,board);void fetchRanks(false);break
    case 'help':html=panels.help();break
    case 'pause':if(run)html=panels.pause(run,!prefs.mute);break
    case 'bag':if(run)html=panels.bag(run);break
    case 'watch':if(run)html=panels.vitals(run);break
    case 'flow':if(run)html=panels.oxygen(run);break
    case 'journal':case 'guide':html=panels.guide(page==='play'?run:undefined,journal);break
    case 'album':html=panels.panel('远征相册','<div id="photos"><p>正在读取本机相册…</p></div>','gallery');break
    case 'log':if(run)html=fieldLog.markup(run);break
    case 'remove-shot':html=panels.panel('删除此照片','<p>照片仅保存在本机，删除后无法恢复。</p>'+btn('confirm-delete','确认删除',undefined,'primary wide'));break
    case 'online':html=panels.onlinePanel(Boolean(server),setup.route,teamRecovery);break
    case 'room':case 'team':html=panels.teamPanel(radio);break
    case 'join':html=panels.panel('加入队伍',`<form id="join-form"><label for="room-code">六位房间号</label><input id="room-code" inputmode="text" maxlength="6" minlength="6" required autocomplete="off" placeholder="输入房间号"><button class="primary wide" type="submit">加入队伍</button></form>`);break
    case 'leave':html=panels.panel('结束本次远征',`<p>${run?.online?'主动离队后不能恢复本席位。':run?.saveable?(run.autosave?'当前进度将保存在自动档。':'本局自动档停用，请先手动存档。'):'结束后将返回营地。'}</p>${btn('home','确认返回','home','primary wide')}`);break
    case 'camp':html=panels.panel('就地扎营',`<p>消耗 1 份炉头燃气，恢复体温和体力。扎营期间不能移动，冰梯和峰顶附近无法扎营。</p><p>剩余燃气　${run?.body.stock.fuel??0} 份</p>${btn('use:camp','搭起帐篷','tent','primary wide')}`);break
  }
  modal.innerHTML=html
  if(id==='album')void photos(album,document.getElementById('photos')!,selectedPhoto)
  updateMode()
  if(id==='join')document.getElementById('room-code')?.focus()
}
async function fetchRanks(refresh:boolean){
  const key=++boardLoad
  const slot=board
  await Promise.resolve()
  const box=document.getElementById('remote-board')
  if(!box)return
  const period=slot===3?'day':'all'
  try{
    const data=await host.board.list(slot,period,refresh)
    if(boardLoad!==key)return
    box.innerHTML=panels.ranks(data)
    const mine=await host.board.mine(slot,period).catch(()=>null)
    if(mine&&key===boardLoad)box.insertAdjacentHTML('afterbegin',`<p>我的排名　${Number(mine.rank)}　·　${num(mine.score)} 分</p>`)
  }catch(e){if(boardLoad===key)box.innerHTML=`<p>${escape(issueText[issue(e)])}</p>`}
}
function pickItem(id:Item,n:1|-1){
  const issue=adjust(setup.pack,id,n,setup.level)
  if(issue)return message(issue)
  if(run)run=new Trek(setup)
  clearModals()
  render()
}
function useSetup(){
  if(run&&page==='gear'){
    run=new Trek(setup)
    world?.prepare(run.course,setup.color)
  }
  render()
}
function selectMode(m:Mode){
  setup.mode=m
  if(m==='daily'){setup.route='north';setup.level='standard';setup.pack=preset('standard')}
  render()
  if(m==='practice')open('drills')
  if(m==='daily')message('北京时间每日更新 · 同一天共用天气条件')
}
function command(raw:string){
  const [cmd,arg]=raw.split(':')
  if(['pause','help','settings','journal','watch','camp','saves','flow','bag','guide','team','route','drills','safety','join'].includes(cmd)&&!arg){
    if(current()===cmd)back()
    else open(cmd as Panel)
    if(cmd==='pause')saveLocal(true)
    return
  }
  switch(cmd) {
    case 'home':toHome();return
    case 'photo':if(page==='play'&&run){
      saveLocal()
      clearModals()
      document.body.classList.remove('clean')
      view.controls=rest()
      page='photo';render()
    }return
    case 'photo-center':view.yaw=view.pitch=0;return
    case 'capture':void photograph();return
    case 'log':open('log');return
    case 'album':selectedPhoto=null;open('album');return
    case 'print':selectedPhoto=Number(arg);open('album');return
    case 'remove-shot':selectedPhoto=Number(arg);open('remove-shot');return
    case 'confirm-delete':
      if(selectedPhoto!==null)void album.remove(selectedPhoto).then(()=>{
        selectedPhoto=null
        if(current()==='remove-shot')back()
      }).catch(()=>message('无法删除此照片'))
      return
    case 'back':back();return
    case 'accept': {
      const next=pendingStart
      if(current()==='confirm'){prefs.safety=true;applyPrefs()}
      pendingStart=undefined;clearModals();next?.();return
    }
    case 'start':start();return
    case 'again':if(run?.online)toHome();else start();return
    case 'skip':skipIntro();return
    case 'drill':setup.drill=Number(arg);clearModals();render();return
    case 'mode':selectMode(arg as Mode);return
    case 'route':setup.route=arg as Route;if(setup.mode==='daily'&&arg!=='north')setup.mode='classic';clearModals();render();return
    case 'team-mode':teamRecovery=arg==='recovery';renderModal();return
    case 'online-again':toHome();open('online');return
    case 'online':teamRecovery=setup.mode==='recovery';open('online');return
    case 'solo-recovery':setup.mode='recovery';clearModals();start();return
    case 'match':case 'host':connect({type:cmd,route:setup.route,mission:teamRecovery?'recovery':'climb'});return
    case 'launch-team':radio.send({type:'start'});return
    case 'disconnect':playingTeam=false;radio.close();clearModals();return
    case 'assist':radio.send({type:'assist',id:arg});clearModals();return
    case 'signal':radio.send({type:'signal',signal:SIGNALS[Number(arg)]});clearModals();return
    case 'reconnect':radio.reconnect();clearModals();return
    case 'gear':pendingStart=undefined;fitting();return
    case 'expand':case 'shrink':fullModel=cmd==='expand';render();return
    case 'reset-pack':setup.pack=preset(setup.level);useSetup();return
    case 'clear-pack':items.forEach(k=>setup.pack[k]=0);useSetup();return
    case 'detail':selected=arg as Item;open('detail');return
    case 'toggle':case 'pick':case 'add':case 'remove':{
      const id=arg as Item
      pickItem(id,cmd==='remove'||((cmd==='toggle'||cmd==='pick')&&items.indexOf(id)<8&&setup.pack[id])?-1:1)
      return
    }
    case 'category':category=Number(arg);render();main.querySelector('.catalog')?.scrollTo(0,0);return
    case 'color':setup.color=Number(arg);useSetup();return
    case 'level':setup.level=arg as Difficulty;setup.pack=preset(setup.level);useSetup();return
    case 'mute':prefs.mute=!prefs.mute;break
    case 'sensitivity':prefs.sensitivity=Number(arg);break
    case 'controls':prefs.controls=arg as typeof prefs.controls;break
    case 'quality':prefs.quality=arg as Quality;break
    case 'reduced':prefs.reduced=!prefs.reduced;break
    case 'skip-flight':prefs.skipFlight=!prefs.skipFlight;break
    case 'motion':
      void input.motion(!prefs.motion).then(ok=>{
        if(ok){prefs.motion=!prefs.motion;applyPrefs();renderModal()}
        else message('此设备未提供方向传感器')
      }).catch(()=>message('未获得方向传感器权限'))
      return
    case 'orient':{
      const target=arg as 'portrait'|'landscape'|'auto'
      void host.container?.request({orientation:target,immersive:target==='landscape'}).then(ok=>message(ok?'容器已响应':'尚未确认屏幕切换')).catch(e=>message(issueText[issue(e)]))
      return
    }
    case 'sync':void host.sync().then(()=>{if(current()==='saves')renderModal()});return
    case 'save':case 'erase':
      erase=cmd==='erase';selectedSlot=arg as Slot
      if(journal.load(selectedSlot))open('overwrite')
      else saveManual()
      return
    case 'confirm-slot':saveManual();return
    case 'resume':{
      const data=journal.load(arg as Slot)
      if(data)safetyThen(()=>enter(Trek.resume(data)))
      return
    }
    case 'submit':void submit();return
    case 'board':board=Number(arg||run?.board||1) as Board;open('board');return
    case 'refresh':void fetchRanks(true);return
    case 'view':view.camera=stableCamera=stableCamera==='eyes'?'follow':'eyes';prefs.camera=stableCamera;applyPrefs();return
    case 'pace':input.setPace(!input.fast);message(input.fast?'快行 · 体力消耗增加':'恢复步行');clearModals();return
    case 'walk':input.toggleWalk();hintUntil=0;return
    case 'hide':clearModals();document.body.classList.toggle('clean');return
    case 'lock':clearModals();void input.lock().then(ok=>{if(!ok)message('可按住鼠标拖动环顾')});return
    case 'center':input.center();clearModals();return
    case 'map':view.camera='map';view.orbit=0;view.zoom=1;page='map';clearModals();render();return
    case 'map-center':view.orbit=0;view.zoom=1;return
    case 'zoom-in':view.zoom=Math.max(.55,view.zoom-.14);return
    case 'zoom-out':view.zoom=Math.min(1.55,view.zoom+.14);return
    case 'leave':open('leave');return
    case 'flow':{
      if(!run)return
      const b=run.body
      if(b.heldUntil>b.time){message('动作完成后再调节供氧');clearModals();return}
      if(b.frozen)return action('thaw')
      const diff=Number(arg)-b.flow
      for(let i=0;i<Math.abs(diff);i++)action(diff>0?'oxygen+':'oxygen-')
      clearModals()
      return
    }
    case 'interact':if(run?.prompt)action(run.prompt);else message('靠近气象站或记录仪后可互动');return
    case 'use':action(arg as Action);return
    case 'retreat':action('turn');return
    case 'oxygen+':case 'oxygen-':case 'shell':case 'goggles':case 'lamp':case 'spikes':action(cmd);return
  }
  applyPrefs()
  if(current())renderModal()
  if(page==='home')render()
}
function pauseOnHide(){
  input.clear()
  if(page==='play'&&!run?.online&&!current())open('pause')
  if(run?.online)radio.input(rest(),performance.now()+500)
  saveLocal(true)
  prevTime=performance.now()
}
window.addEventListener('blur',pauseOnHide)
window.addEventListener('visibilitychange',()=>{
  offline=document.hidden
  if(offline)pauseOnHide()
  sound.pause(offline)
  updateMode();prevTime=performance.now()
})
window.addEventListener('pointerdown',()=>{sound.enable();sound.lobby(page==='home')},{once:true})
window.addEventListener('keydown',()=>{sound.enable()},{once:true})
document.addEventListener('click',event=>{
  const target=(event.target as Element).closest<HTMLButtonElement>('[data-cmd]')
  if(target&&!target.disabled&&!input.duplicate(target,event)){
    sound.click()
    command(target.dataset.cmd!)
  }
})
modal.addEventListener('submit',event=>{
  event.preventDefault()
  const code=document.querySelector<HTMLInputElement>('#room-code')?.value.trim().toUpperCase()
  if(!code||!/^[A-Z2-9]{6}$/.test(code))return message('输入 6 位房间号')
  connect({type:'join',code})
})
host.addEventListener('change',()=>{
  if(page==='home'&&!current())render()
  if(current()==='saves'||current()==='settings')renderModal()
  if(current()==='board')void fetchRanks(false)
})
canvas.addEventListener('webglcontextlost',e=>{
  e.preventDefault();pauseOnHide();message('画面暂时中断，正在等待恢复',8000)
})
canvas.addEventListener('webglcontextrestored',()=>message('画面已恢复'))
function tick(now:number){
  requestAnimationFrame(tick)
  if(!run||!world||canvas.hidden||document.hidden)return
  const elapsed=now-prevTime
  if(now<nextPaint-1.5&&now>=prevTime)return
  nextPaint=(now-nextPaint>30?now:nextPaint)+1000/60
  prevTime=now
  const dt=clampTime(elapsed/1000)
  const inPlay=page==='play'
  const moving=inPlay&&!current()
  const animating=(moving||page==='air'||page==='gear'||page==='map'||page==='photo'||Boolean(run.online&&inPlay))
  if(!animating&&now-lastRender<190)return
  view.dt=dt
  if(animating){view.time+=dt;phaseTime+=dt}
  view.elapsed=phaseTime
  const p=run.body
  if(page==='air') {
    const label=document.getElementById('shot-label')
    if(label)label.textContent=phaseTime<5.9?(run.course.route==='south'?'飞越昆布冰川':'珠峰考察航线'):'抵达大本营 · 5200 m'
    if(phaseTime>8.8)skipIntro()
  }
  if(inPlay){
    view.controls=input.read(p.returning)
    const wasBack=p.returning
    if(queued&&moving&&p.time>=p.heldUntil){
      const a=queued
      queued=undefined
      action(a)
    }
    if(run.online)radio.input(view.controls,now)
    else if(moving){
      for(let left=dt;left>0;left-=1/60)run.update(view.controls,Math.min(1/60,left))
    }
    if(wasBack!==p.returning){input.center();recordMilestones(journal,p,run.course)}
    if(p.outcome!=='active'){finish(run);return}
    if(run.saveable&&run.autosave&&moving){
      const zone=Math.floor(p.s/LENGTH[run.course.route]*4)+(p.summit?5:0)
      if(zone!==lastZone||p.time-lastLocal>=12){
        const upload=zone!==lastZone&&lastZone>=0
        lastZone=zone
        saveLocal(upload)
      }
    }
    const angles=input.angles
    view.pitch=angles.pitch;view.yaw=angles.yaw
    if(now-lastHud>90){
      lastHud=now
      fieldLog.update(run)
      renderHud(run,view,input)
      const dispatch=fieldLog.message(run)
      const line=document.getElementById('dispatch')
      if(line&&line.textContent!==dispatch)line.textContent=dispatch
      if(!run.warning&&p.time<hintUntil){
        const cue=document.getElementById('cue')
        if(cue&&!cue.textContent)cue.textContent=run.mode==='practice'?run.destination.name+' · 沿路旗前进':
          run.course.mission==='recovery'?'靠近记录仪取回数据，折返营地':
          (prefs.controls==='touch'||matchMedia('(pointer: coarse)').matches||innerWidth<920?'摇杆行走 · 右侧环顾 · 点前行持续走':'WASD 移动 · 拖动环顾 · Z 持续前行 · V 视角')
      }
      sound.tick(p,view.camera,conditions(run.course,p.s,p.time).wind)
    }
    if(moving&&lastRender&&elapsed<500){
      if(prefs.quality==='auto')world.measure(elapsed/1000)
      steps.push(elapsed);if(steps.length>300)steps.shift()
    }
  }
  if(page==='gear')view.orbit+=dt*.09
  world.draw(p,view)
  lastRender=now
}
function clampTime(dt:number){return Math.min(.12,Math.max(0,dt))}
applyPrefs()
render()
performance.mark('snowline:menu')
host.start(inToy)
requestAnimationFrame(tick)
if(import.meta.env.DEV){
  Object.assign(window,{snowlineStats:()=>({
    page,dialog:current(),time:run?.body.time,progress:run?.body.s,outcome:run?.body.outcome,
    renderer:world?.stats,intervals:steps.slice(),online:radio.connection,controls:view.controls,
  })})
}
async function photograph(){
  if(!run||!world||page!=='photo'||snapping)return
  snapping=true
  try{
    const t=run
    world.draw(t.body,view)
    const photo={taken:Date.now(),route:t.course.route,place:t.region,
      altitude:altitude(t.course,t.body.s),elapsed:t.body.time,jpeg:await picture(canvas)}
    const status=await album.save(photo)
    message(status==='full'?'相册已满，需先删除不需要的照片':status==='saved'?'照片已保存在本机相册':'此设备仅支持临时相册')
    if(status!=='full')document.querySelector('.shutter')?.animate([{opacity:.2},{opacity:1}],{duration:330})
  }catch{message('拍摄失败，请稍后再试')}
  finally{snapping=false}
}
