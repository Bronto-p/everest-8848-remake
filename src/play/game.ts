import { act, newClimber, score, step, type Action, type Climber, type Controls } from '../../shared/trek.ts'
import {
  CACHES, CROSSINGS, LENGTH, STATIONS, cacheAt, clamp, inCrossing, lengthOf, stationAt,
  type Route, type Course,
} from '../../shared/route.ts'
import { beijingDay, type Checkpoint, type Difficulty, type Journal } from '../host/journal.ts'
import type { Board } from '../host/toy.ts'
import { kitMask, preset, supplies, type Pack } from './gear.ts'

export const modes = { classic:'经典远征', daily:'每日挑战', practice:'专项练习', recovery:'回收撤离' }
export type Mode = keyof typeof modes
export const drills = ['越过冰隙','解冻氧阀','风中下撤','回收仪器'] as const
export const routesCN = {north:'北坡',south:'南坡',free:'自由探索'}
export const routeFacts = {
  north:'沿北脊向上，穿过风口与冰川。',
  south:'从南坡冰瀑出发，穿越三道冰隙。',
  free:'离开路绳，在更宽的雪坡上选择路径。',
}
export const regions = {
  north:['绒布谷地','东冰川','冰塔群','北坳','高山风口','东北山脊','峰顶雪檐'],
  south:['昆布营地','冰瀑入口','冰桥群','西冰斗','洛子壁','南坳','东南刃脊'],
  free:['晨光谷','碎石带','冰川漫滩','蓝冰盆地','风积雪坡','岩脊','顶峰雪坡'],
}
export const stationTitles=['冰缘站','云谷站','疾风站','星空站']
export const medals=[
  '初登珠峰','平安归来','南北纵贯','无氧往返','昨日之风','冰隙学徒',
  '四站齐全','数据回收员','结伴同行','高处扎营','向阳而行','满载归来',
]
export const actionsText:Record<Action,string>={
  sample:'读取仪器',turn:'折返',drink:'喝水',eat:'进食',camp:'扎营', 'oxygen+':'增加流量','oxygen-':'减少流量',
  warm:'使用暖贴',aid:'急救',thaw:'解冻阀门',swap:'更换气瓶',lamp:'头灯',goggles:'雪镜',shell:'外套',spikes:'冰爪',
}
export const noticeText:Record<Climber['notice'],string>={
  start:'',summit:'已登顶 · 现在沿原路返回大本营', turn:'已调整行进方向', saved:'安全返回',retreated:'已提前撤回',
  timeout:'风暴封锁了撤离点',exhausted:'健康耗尽 · 远征结束',ice:'遭遇落冰 · 健康下降',tether:'冰面打滑 · 抓紧安全绳',
  slip:'脚下打滑',frozen:'氧气阀冻结 · 需要解冻',thawed:'阀门已解冻',cache:'已取回记录仪 · 可以折返',sample:'已收录气象数据',
  camp:'帐篷内休整 · 体力回满',shared:'饮水已转交',altitude:'出现高原反应',empty:'这项补给已用完',aid:'已使用急救包',
  swap:'换上了新气瓶',wind:'强风 · 压低重心',needGear:'未携带相应装备',wrongPlace:'请靠近目标再操作',already:'无需重复操作',
  drink:'已补充饮水',eat:'已补充口粮',warm:'暖贴开始生效',noData:'先取回至少一台记录仪',noAir:'气瓶已空 · 请换瓶',noPartner:'靠近队友后再送水',offTrail:'偏离路径 · 向路绳靠近',
}
export interface Setup {
  route:Route
  mode:Mode
  level:Difficulty
  color:number
  drill:number
  pack:Pack
}
export function standardSetup():Setup {
  return {route:'north',mode:'classic',level:'standard',color:0,drill:0,pack:preset('standard')}
}
export function courseFor(setup:Setup): Course {
  const recover = setup.mode==='recovery'||(setup.mode==='practice'&&setup.drill===3)
  const seed=setup.mode==='daily'?Number(beijingDay().replaceAll('-','')):Math.floor(Math.random()*999999)+1
  const route=setup.mode==='daily'?'north':setup.mode==='practice'&&setup.route==='free'?'north':setup.route
  return {route,mission:recover?'recovery':'climb',seed}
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
  constructor(setup:Setup,course:Course=courseFor(setup)){
    this.course=course
    this.level=setup.level
    this.mode=setup.mode
    this.color=setup.color
    this.drill=setup.drill
    this.date=this.mode==='daily'?beijingDay():''
    this.body=newClimber(course,supplies(setup.pack),kitMask(setup.pack))
    if(this.mode==='practice'){
      const b=this.body,n=LENGTH[course.route]
      if(this.drill===0){this.target=n*CROSSINGS[course.route][0]+16;b.s=this.target-37}
      if(this.drill===1){b.s=n*.74;b.flow=2;b.frozen=true;b.freezeAt=2;this.target=b.s+22}
      if(this.drill===2){b.s=n*.82;b.summit=false;b.returning=true;b.flow=2;this.target=b.s-53}
    }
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
  get ranked(){return this.body.outcome==='safe'&&this.mode!=='practice'&&this.course.route!=='free'&&!this.restored}
  get points(){return this.mode==='practice'?0:score(this.course,this.body)}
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
    if (this.mode==='practice'&&p.outcome==='active'&&this.drill!==3){
      if((this.drill===2?p.s<=this.target:p.s>=this.target)&&!p.frozen){
        p.outcome='safe'
        p.notice='saved'
      }
    }
  }
  act(action:Action){if(!this.online)act(this.course,this.body,action)}
  get region(){
    const p=this.body
    if(p.summit&&p.s>=lengthOf(this.course)-1)return '珠峰峰顶'
    return regions[this.course.route][clamp(Math.floor(p.s/LENGTH[this.course.route]*7),0,6)]
  }
  get prompt():Action|null {
    const p=this.body
    if (p.frozen)return 'thaw'
    if (this.course.mission==='recovery'){
      const i=cacheAt(p.s)
      if(i>=0&&!(p.caches & 1<<i))return 'sample'
      if(p.caches&&!p.returning)return 'turn'
    } else {
      const i=stationAt(this.course,p.s)
      if(i>=0&&!(p.samples & 1<<i))return 'sample'
    }
    if(!p.oxygen&&p.stock.air)return 'swap'
    return null
  }
  get destination(){
    const p=this.body,n=lengthOf(this.course)
    if(this.mode==='practice'&&this.drill!==3)return {name:drills[this.drill],at:this.target}
    if(p.returning)return {name:'大本营',at:0}
    if(this.course.mission==='recovery'){
      const i=CACHES.findIndex((s,index)=>s>p.s-9&&!(p.caches&1<<index))
      return i>=0?{name:'记录仪 '+(i+1),at:CACHES[i]}:{name:'大本营',at:0}
    }
    const i=STATIONS.findIndex((t,index)=>t*n>p.s-8&&!(p.samples&1<<index))
    return i>=0?{name:stationTitles[i],at:STATIONS[i]*n}:{name:'峰顶',at:n}
  }
  get warning(){
    const p=this.body
    if(p.shelterUntil&&p.time<p.shelterUntil)return '休整 '+Math.ceil(p.shelterUntil-p.time)+'s · 体力 '+Math.round(p.stamina)+'% · '+p.temperature.toFixed(1)+'°C'
    if(p.nextIce-p.time<3.3&&p.s>35)return '落冰将至 · 蹲下或抓绳'
    if (p.frozen)return '氧阀冻结 · 解冻后恢复供氧'
    const sign=p.returning?-1:1
    if(this.course.route!=='free'&&(inCrossing(this.course,p.s)||inCrossing(this.course,p.s+sign*9)))return '穿越冰隙 · 按住抓绳'
    if(p.health<25&&p.stock.medicine)return '健康过低 · 使用急救包'
    if(p.spo2<75&&p.oxygen&&p.flow<3)return '血氧偏低 · 调高供氧'
    if(p.temperature<35.1)return '正在失温 · 使用暖贴或扎营'
    if(p.hydration<20)return '水分偏低 · 及时喝水'
    if(p.energy<20)return '体能消耗大 · 补充口粮'
    if(p.stamina<9)return '体力不足 · 停步恢复'
    return ''
  }
}
