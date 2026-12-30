import { act, newClimber, score, step, type Action, type Climber, type Controls } from '../../shared/trek.ts'
import {
  ARCHIVES, CACHES, CAMPS, CROSSINGS, LENGTH, STATIONS, archiveAt, cacheAt, campAt, clamp, homeCamp, homeOf, inCrossing, lean, lengthOf, stationAt,
  type Route, type Course,
} from '../../shared/route.ts'
import { beijingDay, type Checkpoint, type Difficulty, type Journal } from '../host/journal.ts'
import type { Board } from '../host/toy.ts'
import { kitMask, preset, supplies, type Pack } from './gear.ts'

export const modes = { classic:'经典模式', quick:'快速远征', daily:'今日北坡', relics:'山野拾遗', practice:'快速练习', recovery:'风暴撤离' }
export type Mode = keyof typeof modes
export const drills = ['冰桥平衡','北坳换挂','白雾返航','大风口往返','昆布冰瀑试走','解冻氧阀','回收仪器'] as const
export const drillFacts = [
  '沿冰梯向前，按住抓绳稳住重心。','迎着阵风上行，全程抓绳，逐段换挂。','能见度不足二十米，沿路旗下行返回 C1。',
  '走过风口后原地折返，回到起点。','连过两道冰隙，抵达冰瀑上缘。','先化开冻住的阀门，再抵达前方路标。','取得一台记录仪，折返起点。',
] as const
export const routesCN = {north:'北坡',south:'南线远征',free:'自由探索'}
export const routeFacts = {
  north:'绒布冰川、北坳、东北山脊。中国一侧的经典路线。',
  south:'穿过昆布冰瀑，沿洛子壁登上南坳。冰隙更多。',
  free:'没有固定路绳，在更宽的雪坡上自己找路。',
}
export const regions = {
  north:['绒布河谷','冰碛垄','冰塔林','东绒布冰川','北坳冰壁','大风口','高山雪坡','东北山脊','第二台阶','峰顶雪檐'],
  south:['昆布营地','昆布冰瀑','西冰斗','冰斗上缘','洛子壁','黄带','日内瓦支脊','南坳','东南山脊','希拉里台阶'],
  free:['晨光谷','碎石带','冰川漫滩','冰舌','蓝冰盆地','风积雪坡','高原雪原','岩脊','破碎岩带','顶峰雪坡'],
}
export const stationTitles={
  north:['绒布河谷','冰塔林','北坳冰壁','东北山脊','冲顶营地'],
  south:['昆布河谷','冰斗入口','洛子壁脚','南坳前沿','冲顶营地'],
  free:['晨光谷','冰川漫滩','蓝冰盆地','风积雪坡','冲顶营地'],
}
export const medals=[
  '初登珠峰','平安归来','南北纵贯','无氧往返','昨日之风','冰隙学徒',
  '五站接通','数据回收员','结伴同行','高处扎营','向阳而行','满载归来','山史收藏家','一次锁定',
]
/** Suit colours beyond the first are earned on the mountain. */
export const suitUnlock:readonly [medal:number,how:string][]=[[-1,''],[-1,''],[-1,''],[5,'完成任意练习'],[1,'登顶并安全返回'],[12,'收齐九处档案'],[6,'单局接通五站'],[3,'无氧往返']]
export const suitOpen=(mask:number,color:number)=>suitUnlock[color][0]<0||Boolean(mask&(1<<suitUnlock[color][0]))
export const actionsText:Record<Action,string>={
  sample:'调频接力',archive:'查看遗迹',restock:'领取营地补给',cell:'换电池',turn:'折返',drink:'喝水',eat:'进食',camp:'扎营', 'oxygen+':'增加流量','oxygen-':'减少流量',
  warm:'使用暖贴',aid:'急救',thaw:'解冻阀门',swap:'更换气瓶',lamp:'头灯',goggles:'雪镜',shell:'外套',spikes:'冰爪',
}
export const noticeText:Record<Climber['notice'],string>={
  start:'',summit:'登顶了 · 沿原路下撤', turn:'已调整行进方向', saved:'安全返回',retreated:'已提前撤回',
  timeout:'风暴封锁了撤离点',exhausted:'健康耗尽 · 远征结束',ice:'遭遇落冰 · 健康下降',tether:'冰面打滑 · 抓紧安全绳',
  slip:'脚下打滑',frozen:'氧气阀冻结 · 需要解冻',thawed:'阀门已解冻',cache:'已取回记录仪 · 可以折返',sample:'信号接通 · 体力与清醒恢复',archive:'找到一处山史档案',restock:'补给入包 · 水、口粮与氧气',drowsy:'意识模糊 · 开大供氧或扎营休息',cell:'头灯电量已满',dark:'头灯没电了 · 更换电池',
  camp:'帐篷内休整 · 体力回满',shared:'饮水已转交',altitude:'出现高原反应',empty:'这项补给已用完',aid:'已使用急救包',
  swap:'换上了新气瓶',wind:'强风 · 压低重心',needGear:'未携带相应装备',wrongPlace:'请靠近目标再操作',already:'无需重复操作',
  drink:'已补充饮水',eat:'已补充口粮',warm:'暖贴开始生效',noData:'先取回至少一台记录仪',noAir:'气瓶已空 · 请换瓶',noPartner:'靠近队友后再送水',offTrail:'偏离路径 · 向路绳靠近',
}
export type Track='solo'|'team'|'evac'
export type Net='match'|'host'|'join'|'alone'
export interface Setup {
  track:Track
  net:Net
  route:Route
  mode:Mode
  level:Difficulty
  color:number
  drill:number
  pack:Pack
}
export function standardSetup():Setup {
  return {track:'solo',net:'match',route:'north',mode:'classic',level:'standard',color:0,drill:0,pack:preset('standard')}
}
export function courseFor(setup:Setup): Course {
  const recover = setup.mode==='recovery'||(setup.mode==='practice'&&setup.drill===6)
  const seed=setup.mode==='daily'?Number(beijingDay().replaceAll('-','')):Math.floor(Math.random()*999999)+1
  const route=setup.mode==='daily'?'north':setup.mode==='practice'?(setup.drill===4?'south':'north'):setup.route
  return {route,...(setup.mode==='practice'&&setup.drill===2?{fog:.92}:{}),mission:recover?'recovery':'climb',seed}
}

export function preserveAuto(journal:Journal, next:Trek) {
  if(!next.saveable||!next.autosave)return
  // A staged auto slot can be the only copy of a different offline run.
  // Do not reuse that slot, or another occupied slot, to start a new session.
  if(journal.hasPending('auto')||journal.hasPending('previous')){
    next.autosave=false
    return
  }
  const prior=journal.load('auto')
  if(!prior)return
  if(prior.course.seed===next.course.seed&&prior.course.route===next.course.route&&
     prior.body.time===next.body.time&&prior.body.s===next.body.s)return
  const previous=journal.load('previous')
  if(previous?.course.seed===prior.course.seed&&previous.body.time===prior.body.time)return
  if(journal.awaitingIdentity&&previous){next.autosave=false;return}
  journal.checkpoint('previous',prior)
}

export function recordMilestones(journal:Journal, current:Climber, course:Course, before?:Climber) {
  if(current.summit&&!before?.summit)journal.unlock(0)
  if(current.notice==='camp'&&current.noticeAt!==before?.noticeAt&&current.s>LENGTH[course.route]*.65)journal.unlock(9)
}

export class Trek {
  course:Course
  body:Climber
  level:Difficulty
  mode:Mode
  color:number
  drill:number
  online=false
  autosave=true
  private firstWrite=true
  restored=false
  date=''
  target=0
  origin=0
  constructor(setup:Setup,course:Course=courseFor(setup)){
    this.course=course
    this.level=setup.level
    this.mode=setup.mode
    this.color=setup.color
    this.drill=setup.drill
    this.date=this.mode==='daily'?beijingDay():''
    this.body=newClimber(course,supplies(setup.pack),kitMask(setup.pack))
    if(this.mode==='practice'){
      const b=this.body,n=LENGTH[course.route],home=homeOf(course)
      const place=(from:number,to:number)=>{b.s=this.origin=from;this.target=to}
      if(this.drill===0){const at=n*CROSSINGS[course.route][0];place(at-21,at+16)}
      if(this.drill===1)place(home+14,home+66)
      if(this.drill===2){place(home+96,home);b.returning=true;b.flow=2;b.worn|=16}
      if(this.drill===3)place(n*.525,n*.525+48)
      if(this.drill===4){const at=CROSSINGS[course.route];place(n*at[0]-18,n*at[1]+16)}
      if(this.drill===5){place(n*.74,n*.74+22);b.flow=2;b.frozen=true;b.freezeAt=2}
      if(b.s>n*.4)b.flow=2
    }
    if(this.mode==='quick'){this.body.s=CAMPS[course.route][1].at*LENGTH[course.route]-6;this.body.camps=1}
  }
  static resume(saved:Checkpoint){
    const run=new Trek({...standardSetup(),level:saved.difficulty,color:saved.color},saved.course)
    run.body=structuredClone(saved.body)
    run.restored=true
    run.date=saved.date
    if(saved.date)run.mode='daily'
    return run
  }
  get saveable(){return !this.online&&this.mode==='classic'&&this.body.outcome==='active'}
  get ranked(){return this.body.outcome==='safe'&&(this.mode==='classic'||this.mode==='daily'||this.mode==='recovery')&&this.course.route!=='free'&&!this.restored}
  get points(){return this.mode==='practice'||this.mode==='relics'?0:score(this.course,this.body)}
  get board():Board {
    if (this.course.mission==='recovery')return 4
    if(this.online)return 5
    if(this.mode==='daily')return 3
    return this.course.route==='south'?2:1
  }
  snapshot():Checkpoint{
    return {course:this.course,body:structuredClone(this.body),date:this.date,difficulty:this.level,color:this.color}
  }
  remember(j:Journal){
    if(!this.saveable||!this.autosave)return false
    if(this.firstWrite){
      // A delayed account lookup can finish during the approach sequence.
      const current=j.load('auto')
      if(!current||current.course.seed!==this.course.seed)preserveAuto(j,this)
      if(!this.autosave)return false
      this.firstWrite=false
    }
    j.checkpoint('auto',this.snapshot())
    return true
  }
  update(controls:Controls, dt:number){
    if(this.online)return
    const p=this.body
    step(this.course,p,controls,dt)
    if(p.outcome!=='active')return
    const done=()=>{p.outcome='safe';p.notice='saved'}
    if(this.mode==='practice'&&this.drill!==6){
      if(this.drill===3&&!p.returning){
        if(p.s>=this.target){p.returning=true;p.notice='turn';p.noticeAt=p.time;this.target=this.origin}
      }else if((p.returning?p.s<=this.target:p.s>=this.target)&&!p.frozen)done()
    }
    if(this.mode==='relics'&&p.archives===511)done()
  }
  act(action:Action){if(!this.online)act(this.course,this.body,action)}
  get region(){
    const p=this.body,c=this.course
    if(p.summit&&p.s>=lengthOf(c)-1)return '珠峰峰顶'
    if(p.s<14)return c.route==='south'?'珠峰南坡大本营':'大本营 BC'
    const camp=campAt(c,p.s)
    if(camp>=0)return CAMPS[c.route][camp].name
    return regions[c.route][clamp(Math.floor(p.s/LENGTH[c.route]*10),0,9)]
  }
  get prompt():Action|null {
    const p=this.body,c=this.course
    if (p.frozen)return 'thaw'
    if (c.mission==='recovery'){
      const i=cacheAt(p.s)
      if(i>=0&&!(p.caches & 1<<i))return 'sample'
      if(p.caches&&!p.returning)return 'turn'
    } else if(this.mode!=='practice') {
      const i=stationAt(c,p.s), a=archiveAt(c,p.s), k=campAt(c,p.s)
      if(i>=0&&!(p.samples & 1<<i))return 'sample'
      if(a>=0&&!(p.archives & 1<<a))return 'archive'
      if(k>=0&&!(p.camps & 1<<k))return 'restock'
    }
    if(!p.oxygen&&p.stock.air)return 'swap'
    return null
  }
  get destination(){
    const p=this.body,c=this.course,n=lengthOf(c)
    if(this.mode==='practice'&&this.drill!==6)return {name:drills[this.drill],at:this.target}
    if(c.mission==='recovery'){
      const i=p.returning?-1:CACHES.findIndex((s,index)=>s>p.s-9&&!(p.caches&1<<index))
      return i>=0?{name:'记录仪 '+(i+1),at:CACHES[i]}:{name:'大本营',at:0}
    }
    if(this.mode==='relics'){
      const left=ARCHIVES.map(([t],i)=>({name:'档案 '+(i+1),at:t*n,i})).filter(a=>!(p.archives&1<<a.i))
      return left.sort((a,b)=>Math.abs(a.at-p.s)-Math.abs(b.at-p.s))[0]??{name:'大本营',at:0}
    }
    if(p.returning)return p.summit?{name:homeCamp(c)!.name,at:homeOf(c)}:{name:'大本营',at:0}
    const camp=CAMPS[c.route].find(t=>t.at*n>p.s+2)
    return camp?{name:camp.name,at:camp.at*n}:{name:'峰顶',at:n}
  }
  /** Next mast still off the air, for the relay readout. */
  get relay(){
    const p=this.body,n=LENGTH[this.course.route]
    const i=STATIONS.findIndex((t,index)=>(p.returning?t*n<p.s+8:t*n>p.s-8)&&!(p.samples&1<<index))
    return i<0?null:{index:i,name:stationTitles[this.course.route][i],away:Math.round(Math.abs(STATIONS[i]*n-p.s))}
  }
  /** Where the climber stands on a ladder, from -1 to 1, or null off the bridge. */
  get tilt(){return this.body.outcome==='active'?lean(this.course,this.body):null}
  get warning(){
    const p=this.body
    if(p.shelterUntil&&p.time<p.shelterUntil)return '休整 '+Math.ceil(p.shelterUntil-p.time)+'s · 体力 '+Math.round(p.stamina)+'% · '+p.temperature.toFixed(1)+'°C'
    if(p.nextIce-p.time<3.3&&p.s>35)return '落冰将至 · 蹲下或抓绳'
    if (p.frozen)return '氧阀冻结 · 解冻后恢复供氧'
    const sign=p.returning?-1:1
    if(this.course.route!=='free'&&(!inCrossing(this.course,p.s)&&inCrossing(this.course,p.s+sign*9)))return '前方冰桥 · 稳住重心，或按住抓绳'
    if(p.health<25&&p.stock.medicine)return '健康过低 · 使用急救包'
    if(p.focus<30)return '意识模糊 · 脚步开始飘，供氧或扎营'
    if(p.spo2<75&&p.oxygen&&p.flow<3)return '血氧偏低 · 调高供氧'
    if(p.temperature<35.1)return '正在失温 · 使用暖贴或扎营'
    if(p.hydration<20)return '水分偏低 · 及时喝水'
    if(p.energy<20)return '体能消耗大 · 补充口粮'
    if(p.stamina<9)return '体力不足 · 停步恢复'
    return ''
  }
}
