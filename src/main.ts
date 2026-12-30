import './ui/style.css'
import './ui/lobby.css'
import './ui/field.css'
import './ui/panels.css'
import { Radio, type Pass, type RadioEvent } from '../shared/radio.ts'
import { errors, SIGNALS, type Join } from '../shared/wire.ts'
import { act, rest, type Action } from '../shared/trek.ts'
import { altitude, CAMPS, conditions, countBits, LENGTH, type Route } from '../shared/route.ts'
import { beijingDay, type Difficulty, type Slot } from './host/journal.ts'
import { ToyRuntime } from './host/runtime.ts'
import { issue, issueText, type Board } from './host/toy.ts'
import { Input } from './play/input.ts'
import { adjust, issueWithPack, items, preset, type Item } from './play/gear.ts'
import { courseFor, drillFacts, modes, preserveAuto, recordMilestones, standardSetup, suitOpen, suitUnlock, Trek, type Mode, type Net, type Setup, type Track } from './play/game.ts'
import { Soundscape } from './play/sound.ts'
import { Album, picture } from './play/album.ts'
import { FieldLog } from './play/dispatch.ts'
import { photos, viewfinder } from './ui/album.ts'
import type { Quality, View, World } from './scene/world.ts'
import { btn, escape, icon, num } from './ui/icons.ts'
import * as panels from './ui/panels.ts'
import type { Panel } from './ui/panels.ts'
import { colorNames, home, gear, outcome } from './ui/lobby.ts'
import { flight, hud, lessons, renderHud } from './ui/hud.ts'
import { mapOverlay, placeLabels, stops, type Layer } from './ui/map.ts'
import { Task, type TaskKind } from './ui/task.ts'
import { radioCall } from './play/lore.ts'
import { CUTS, dip, FILM, lineAt, shotAt } from './scene/cuts.ts'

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
const seat='snowline_seat'
const radio=new Radio(server,network,pass=>{
  try{if(pass)sessionStorage.setItem(seat,JSON.stringify(pass));else sessionStorage.removeItem(seat)}catch{ /* private mode */ }
})
const stack:Panel[]=[]
const current=()=>stack.at(-1)
let page:Page='home'
let run:Trek|undefined
let world:World|undefined, building:Promise<World>|undefined
let selected:Item='coat',category=0, board:Board=1
let fullModel=false, submitting=false, submitted=false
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
let task:Task|undefined, browsing=false, lesson=-1, turned=0, foundRelic=0, seenRelics=0
let layer:Layer='route', stop=0, watchPage:panels.WatchPage='route', guidePage:panels.GuidePage='goal'
const view:View={camera:prefs.camera,orbit:0,zoom:1,elapsed:0,time:0,dt:0,controls:rest(),
  yaw:0,pitch:0,quality:prefs.quality,reduced:prefs.reduced,others:[]}
const input=new Input(command,(dx,dy)=>{
  if(page==='photo'){
    view.yaw-=dx*.0035
    view.pitch=Math.max(-1.45,Math.min(1.45,view.pitch-dy*.0035))
    return
  }
  view.orbit+=dx*.009
  if(page==='map')view.zoom=Math.min(1.55,Math.max(.4,view.zoom+dy*.0024))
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
  view.blur=prefs.blur&&!prefs.reduced
  sound.setMute(prefs.mute)
  sound.mix(prefs.volume,prefs.music,prefs.breath)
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
  if(page==='gear')markup=gear(setup,category,fullModel,journal.medals)
  if(page==='loading')markup=`<section class="loading"><span>${icon('ridge',36)} 正在准备山地</span><i></i>${btn('home','返回',undefined,'quiet')}</section>`
  if(page==='air')markup=flight()
  if(page==='play'&&run)markup=hud(run.online)
  if(page==='map'&&run)markup=mapOverlay(run,layer,stop,Boolean(view.satellite),journal.relics)
  if(page==='photo'&&run)markup=viewfinder(run)
  if(page==='result'&&run)markup=outcome(run,finishedMessage,!!host.container)
  main.innerHTML=markup
  const list=main.querySelector('.catalog')
  if(list)list.scrollTop=savedScroll
  if(page==='play'&&run)renderHud(run,view,input,lesson)
  updateMode()
}
function open(name:Panel,replace=false){
  if(toast.classList.contains('active'))message('')
  if(replace)stack.pop()
  if(current()!==name)stack.push(name)
  renderModal()
}
function clearModals(){
  task=undefined;view.task=undefined
  album.clearUrls()
  stack.length=0
  modal.innerHTML=''
  document.body.classList.remove('tasking')
  boardLoad++
  updateMode()
}
function back(){
  if(current()){
    if(['room','join'].includes(current()!)){radio.close();playingTeam=false}
    if(current()==='confirm'||current()==='warning')pendingStart=undefined
    if(current()==='task'){task=undefined;view.task=undefined}
    stack.pop()
    renderModal()
  }else if(page==='map'&&browsing)toHome()
  else if(page==='map'||page==='photo'){page='play';view.camera=stableCamera;render()}
  else if(page==='play'){open('pause');saveLocal(true)}
  else if(page==='air')skipIntro()
  else if(page==='gear'&&fullModel){fullModel=false;render()}
  else if(page!=='home')toHome()
}
function toHome(){
  job++
  if(run?.saveable)saveLocal(true)
  playingTeam=false;browsing=false;lesson=-1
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
    building=import('./scene/world.ts').then(module=>module.World.create(canvas,part=>document.querySelector<HTMLElement>('.loading i')?.style.setProperty('--p',String(.06+part*.88))))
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
/** The three cards are entry points; evacuation always runs the recovery rules. */
const plan=():Setup=>setup.track==='evac'?{...setup,mode:'recovery'}:setup
function depart(){
  if(setup.track==='solo'){if(setup.mode==='daily')open('daily');else start();return}
  if(setup.net==='alone'){start();return}
  if(!server)return message('这个版本没有接入联机服务，可以先单人出发。',3600)
  if(setup.net==='join')return open('join')
  connect({type:setup.net,route:setup.route,mission:setup.track==='evac'?'recovery':'climb'})
}
function panorama(){
  const t=new Trek({...setup,mode:setup.mode==='practice'?'classic':setup.mode})
  t.autosave=false
  void prepare(()=>{world!.prepare(t.course,setup.color);run=t;browsing=true;openMap()})
}
function openMap(){
  layer='route';view.camera='map';view.orbit=0;view.zoom=1;view.focus=undefined;view.satellite=false;page='map'
  stop=nearest()
}
function nearest(){
  const here=run!.body.s/LENGTH[run!.course.route], list=stops(run!,layer,journal.relics)
  return list.reduce((best,s,i)=>Math.abs(s.at-here)<Math.abs(list[best].at-here)?i:best,0)
}
function showStop(i:number){
  const list=stops(run!,layer,journal.relics)
  stop=(i+list.length)%list.length;view.focus=list[stop].at;view.zoom=1;render()
}
function safetyThen(action:()=>void){
  if(!prefs.safety){
    pendingStart=action;open('confirm')
  }else action()
}
function start(ignore=false){
  const problem=issueWithPack(setup.pack)
  if(!ignore&&problem&&setup.mode!=='practice'&&setup.track!=='evac'){
    pendingStart=()=>start(true)
    open('warning')
    return
  }
  safetyThen(()=>enter(new Trek(plan())))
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
    view.camera=intro?'air':stableCamera;view.portrait=false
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
    steps.length=0;browsing=false
    seenRelics=t.body.archives
    lesson=t.mode==='classic'&&!t.online&&!t.restored&&!prefs.learned?0:-1;turned=0
  })
}
function skipIntro(){
  page='play';view.camera=stableCamera;view.portrait=false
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
  // One last look: the climber, with the mountain behind.
  view.camera='follow';view.portrait=true;view.yaw=2.72;view.pitch=innerWidth>innerHeight*1.2?.05:.33;view.controls=rest()
  clearModals()
  document.body.classList.remove('clean')
  sound.lobby()
  if(t.autosave&&!t.online&&t.mode==='classic'&&journal.load('auto')?.course.seed===t.course.seed)journal.checkpoint('auto',null)
  if(t.mode==='daily'&&t.date!==beijingDay())eligible=false
  if(t.body.outcome==='safe'){
    if(t.mode==='practice')journal.unlock(5)
    else if(t.mode==='relics')journal.unlock(12)
    else {
      if(t.course.mission==='recovery'){
        journal.unlock(7);if(countBits(t.body.caches)===4)journal.unlock(11)
      }else{
        journal.unlock(1)
        if(t.level==='alpine')journal.unlock(3)
        if(t.online)journal.unlock(8)
        if(t.course.route==='free')journal.unlock(10)
        if(t.mode==='daily')journal.unlock(4)
        if(countBits(t.body.samples)===5)journal.unlock(6)
      }
    }
  }
  if(eligible&&(t.ranked||t.mode==='daily'))journal.record({
    board:t.board,score:t.points,seconds:Math.round(t.body.time),date:t.date,top:t.body.top,
  })
  if(journal.best(1)&&journal.best(2))journal.unlock(2)
  if(!eligible)t.restored=true
  finishedMessage=t.ranked?(host.container?'本次成绩已记入远征记录，可自行提交到 B 站。':'本次成绩已记入本机远征记录。'):t.mode==='practice'?'练习不计入排行榜。':t.mode==='relics'?'九段往事已收进山史档案。':t.body.outcome==='safe'?'本次旅程不计入公开榜单。':'整理补给，再次出发。'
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
const jobs:Partial<Record<Action,TaskKind>>={sample:'relay',drink:'drink',camp:'camp'}
function action(a:Action,done=false) {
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
  const stock={drink:'water',eat:'food',aid:'medicine',camp:'fuel',warm:'warmers',swap:'air',cell:'cells'} as const
  if(a in stock&&b.stock[stock[a as keyof typeof stock]]===0){
    message('没有可用补给');return
  }
  const job=run.course.mission==='recovery'&&a==='sample'?undefined:jobs[a]
  if(job&&prefs.handson&&!done&&page==='play'){
    // Ask the rules first, so nobody pitches a tent only to be told the ground is wrong.
    const probe=structuredClone(b)
    act(run.course,probe,a)
    if(probe.heldUntil>b.time||a==='drink'){
      const mine=run
      task=new Task(job,clean=>{
        if(run!==mine)return
        if(job==='relay'&&clean)journal.unlock(13)
        action(a,true)
      })
      stack.length=0
      open('task')
      return
    }
  }
  if(run.online)radio.send({type:'action',action:a})
  else run.act(a)
  world?.animate(a,view.time,done)
  if(a==='camp'&&!run.online)recordMilestones(journal,b,run.course)
  if(a==='turn')input.center()
  if(a==='camp')saveLocal(true)
  if(current()&&['flow','bag'].includes(current()!)&&['lamp','goggles','spikes','shell','swap','cell'].includes(a)){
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
    case 'watch':if(run)html=panels.vitals(run,watchPage);break
    case 'flow':if(run)html=panels.oxygen(run);break
    case 'journal':case 'guide':html=panels.guide(page==='play'?run:undefined,journal,guidePage,page==='play'&&run?fieldLog.markup(run):'');break
    case 'task':if(task)html=task.markup();break
    case 'daily':html=panels.dailyPanel(journal,Number(beijingDay().replaceAll('-','')));break
    case 'archive':html=panels.archivePanel(journal.relics,page==='play'?run:undefined);break
    case 'relic':html=panels.relicPanel(foundRelic);break
    case 'album':html=panels.panel('远征相册','<div id="photos"><p>正在读取本机相册…</p></div>','gallery');break
    case 'log':if(run)html=panels.panel('本局记录',fieldLog.markup(run),'wide-sheet');break
    case 'remove-shot':html=panels.panel('删除此照片','<p>照片仅保存在本机，删除后无法恢复。</p>'+btn('confirm-delete','确认删除',undefined,'primary wide'));break
    case 'room':case 'team':html=panels.teamPanel(radio);break
    case 'join':html=panels.panel('加入队伍',`<form id="join-form"><label for="room-code">六位房间号</label><input id="room-code" inputmode="text" maxlength="6" minlength="6" required autocomplete="off" placeholder="输入房间号"><button class="primary wide" type="submit">加入队伍</button></form>`);break
    case 'leave':html=panels.panel('结束本次远征',`<p>${run?.online?'主动离队后不能恢复本席位。':run?.saveable?(run.autosave?'当前进度将保存在自动档。':'本局自动档停用，请先手动存档。'):'结束后将返回营地。'}</p>${btn('home','确认返回','home','primary wide')}`);break
    case 'camp':html=panels.panel('就地扎营',`<p>消耗 1 份炉头燃气，恢复体温和体力。扎营期间不能移动，冰梯和峰顶附近无法扎营。</p><p>剩余燃气　${run?.body.stock.fuel??0} 份</p>${btn('use:camp','搭起帐篷','tent','primary wide')}`);break
  }
  modal.innerHTML=html
  document.body.classList.toggle('tasking',id==='task')
  if(id==='task'&&task)task.bind(modal.querySelector<HTMLElement>('.task')!)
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
}
function command(raw:string){
  const [cmd,arg]=raw.split(':')
  if(['pause','help','settings','journal','watch','camp','saves','flow','bag','guide','team','route','drills','safety','join','archive','daily'].includes(cmd)&&!arg){
    if(cmd==='watch'&&lesson===2)nextLesson()
    if(cmd==='guide'||cmd==='journal')guidePage='goal'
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
    case 'track':setup.track=arg as Track;if(setup.track!=='evac'&&setup.net==='alone')setup.net='match';render();return
    case 'net':setup.net=arg as Net;render();return
    case 'depart':depart();return
    case 'panorama':panorama();return
    case 'online-again':toHome();return
    case 'watch-page':watchPage=arg as panels.WatchPage;renderModal();return
    case 'guide-page':guidePage=arg as panels.GuidePage;renderModal();return
    case 'skip-lesson':endLessons();return
    case 'layer':layer=arg as Layer;stop=nearest();view.focus=undefined;render();return
    case 'stop':showStop(Number(arg));return
    case 'stop-prev':showStop(stop-1);return
    case 'stop-next':showStop(stop+1);return
    case 'satellite':view.satellite=!view.satellite;render();return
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
    case 'color':if(!suitOpen(journal.medals,Number(arg))){message(colorNames[Number(arg)]+'　'+suitUnlock[Number(arg)][1]+'后解锁');return}
      setup.color=Number(arg);useSetup();return
    case 'level':setup.level=arg as Difficulty;setup.pack=preset(setup.level);useSetup();return
    case 'mute':prefs.mute=!prefs.mute;break
    case 'blur':prefs.blur=!prefs.blur;break
    case 'breath':prefs.breath=!prefs.breath;break
    case 'fullscreen':void (document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()).then(()=>{if(current()==='settings')renderModal()},()=>message('当前环境不支持全屏'));return
    case 'sensitivity':prefs.sensitivity=Number(arg);break
    case 'controls':prefs.controls=arg as typeof prefs.controls;break
    case 'quality':prefs.quality=arg as Quality;break
    case 'handson':prefs.handson=!prefs.handson;break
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
    case 'map':if(!run)return;openMap();clearModals();render();return
    case 'map-center':view.orbit=0;view.zoom=1;view.focus=undefined;return
    case 'zoom-in':view.zoom=Math.max(.4,view.zoom-.14);return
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
    case 'interact':if(run?.prompt)action(run.prompt);else message('靠近天线、石堆或营地后可互动');return
    case 'use':action(arg as Action);return
    case 'retreat':action('turn');return
    case 'oxygen+':case 'oxygen-':case 'shell':case 'goggles':case 'lamp':case 'spikes':action(cmd);return
  }
  applyPrefs()
  if(current())renderModal()
  if(page==='home')render()
}
function nextLesson(){
  lesson++
  if(lesson>=lessons.length)endLessons()
}
function endLessons(){
  lesson=-1
  if(!prefs.learned){prefs.learned=true;applyPrefs()}
  if(page==='play'&&run)renderHud(run,view,input,lesson)
}
function teach(t:Trek){
  if(lesson<0||current())return
  // Someone well up the trail has worked it out. Do not follow them to the summit with a card.
  if(t.body.s>150){endLessons();return}
  if(lesson===0){turned+=Math.abs(view.yaw-lastYaw)+Math.abs(view.pitch-lastPitch);if(turned>.35||t.body.s>20)nextLesson()}
  else if(lesson===1&&t.body.s>8)nextLesson()
  else if(lesson===3&&t.body.flow>0)nextLesson()
  lastYaw=view.yaw;lastPitch=view.pitch
}
let lastYaw=0,lastPitch=0
/** A plaque found on the way opens its page once. */
function relics(t:Trek){
  const fresh=t.body.archives&~seenRelics
  if(!fresh)return
  seenRelics=t.body.archives
  foundRelic=31-Math.clz32(fresh)
  journal.collect(t.body.archives)
  if(journal.relics===511)journal.unlock(12)
  if(!t.online&&t.body.outcome==='active'&&!current())open('relic')
}
for(const type of ['keydown','keyup'] as const)window.addEventListener(type,e=>{
  if(current()!=='task'||!task||e.repeat)return
  if(task.key(e.code,type==='keydown'))e.preventDefault()
},true)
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
document.addEventListener('input',event=>{
  const dial=event.target
  if(!(dial instanceof HTMLInputElement)||!dial.dataset.range)return
  const key=dial.dataset.range as 'volume'|'music'
  prefs[key]=dial.valueAsNumber/100
  dial.style.setProperty('--n',dial.value+'%')
  const shown=dial.parentElement?.querySelector('output')
  if(shown)shown.textContent=dial.value
  applyPrefs()
})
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
/** Development only: holds the opening film on one frame. */
let filmHold=false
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
  const animating=(moving||current()==='task'||page==='air'||page==='gear'||page==='map'||page==='photo'||page==='result'||Boolean(run.online&&inPlay))
  if(!animating&&now-lastRender<190)return
  view.dt=dt
  if(animating){view.time+=dt;phaseTime+=filmHold?0:dt}
  view.elapsed=phaseTime
  if(task&&current()==='task'){task.update(dt);view.task=task?.view}
  if(!run)return
  const p=run.body
  if(page==='air') {
    const south=run.course.route==='south',shot=shotAt(phaseTime)
    const label=document.getElementById('shot-label'),place=['珠峰上空',south?'昆布冰川':'绒布冰川','最后进近','大本营　5200 m','大本营　5200 m'][shot]
    if(label&&label.textContent!==place)label.textContent=place
    const line=document.getElementById('pilot'),who=document.getElementById('pilot-name'),said=lineAt(radioCall(south),phaseTime)
    if(line&&who&&line.textContent!==(said?.words??'')){line.textContent=said?.words??'';who.textContent=said?.who??''}
    line?.parentElement?.classList.toggle('quiet',!said||phaseTime>FILM-.9)
    const cover=document.querySelector<HTMLElement>('.film-dip');if(cover)cover.style.opacity=String(dip(phaseTime))
    // The frame opens up as the camera becomes the climber.
    document.querySelector('.flight')?.classList.toggle('open',phaseTime>CUTS[4]+2.1)
    if(phaseTime>=FILM)skipIntro()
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
      const zone=CAMPS[run.course.route].filter(c=>p.s>=c.at*LENGTH[run!.course.route]).length+(p.summit?10:0)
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
      teach(run)
      relics(run)
      renderHud(run,view,input,lesson)
      const said=current()?null:fieldLog.speaking(run)
      const box=document.getElementById('dispatch'),words=said?.text??''
      if(box&&box.dataset.line!==words){
        box.dataset.line=words
        box.innerHTML=said?`<small>${icon('radio',15)}<b>${escape(said.who)}</b>${escape(said.role)}</small><p>${escape(words)}</p>`:''
      }
      if(!run.warning&&p.time<hintUntil&&lesson<0){
        const cue=document.getElementById('cue')
        if(cue&&!cue.textContent)cue.textContent=run.mode==='practice'?drillFacts[run.drill]:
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
  if(page==='result'&&!view.reduced)view.yaw+=dt*.028
  world.draw(p,view)
  if(page==='map')placeLabels((at,x)=>world!.project(at,x))
  lastRender=now
}
function clampTime(dt:number){return Math.min(.12,Math.max(0,dt))}
applyPrefs()
render()
performance.mark('snowline:menu')
host.start(inToy)
// The menu is already usable. Fetch the mountain behind it, so setting off is quick.
if(!(navigator as Navigator&{connection?:{saveData?:boolean}}).connection?.saveData)
  setTimeout(()=>void getWorld().catch(()=>{ /* reported when the player sets off */ }),700)
try{
  const kept=JSON.parse(sessionStorage.getItem(seat)??'null') as Pass|null
  if(server&&kept?.code&&kept.secret&&kept.id)radio.restore(kept)
}catch{ /* no seat to return to */ }
requestAnimationFrame(tick)
if(import.meta.env.DEV){
  Object.assign(window,{
    /** Development only: walk the current run forward with a sensible pair of hands. */
    snowlineWalk:(to:number,careful=true)=>{
      const t=run
      if(!t||t.online)return
      for(let i=0;i<60*900&&t.body.outcome==='active';i++){
        const p=t.body
        if(p.returning?p.s<=to:p.s>=to)break
        if(careful&&i%30===0&&p.time>=p.heldUntil){
          if(p.frozen)t.act('thaw')
          else if(p.oxygen<=1&&p.stock.air)t.act('swap')
          else if(p.oxygen>0&&p.spo2<82&&p.flow<4)t.act('oxygen+')
          else if(p.hydration<45&&p.stock.water)t.act('drink')
          else if(p.energy<45&&p.stock.food)t.act('eat')
          else if(p.temperature<35.6&&p.stock.warmers)t.act('warm')
          else if(p.health<50&&p.stock.medicine)t.act('aid')
          else if((p.focus<35||p.stamina<12)&&p.stock.fuel)t.act('camp')
          else if(t.prompt==='restock')t.act('restock')
        }
        t.update({...rest(),forward:p.returning?-1:1,side:Math.max(-1,Math.min(1,-p.x*.6)),rope:Boolean(t.warning),crouch:t.warning.startsWith('落冰')},1/60)
      }
      return [Math.round(t.body.s),t.body.outcome,Math.round(t.body.time),t.warning]
    },
    snowlineFilm:(t:number)=>{phaseTime=t;filmHold=t>=0;if(t<0)phaseTime=0},
    snowlineStats:()=>({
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
