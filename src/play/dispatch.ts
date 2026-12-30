import type { Trek } from './game.ts'
import { noticeText, routesCN, stationTitles } from './game.ts'
import { archives, downward, upward, voices, type Voice } from './lore.ts'
import { altitude, countBits, LENGTH } from '../../shared/route.ts'
import { escape, mmss } from '../ui/icons.ts'

type Entry={at:number;metres:number;text:string;title:string;who?:Voice}
const HOLD=6.5
/** Radio traffic and the run's own notes. */
export class FieldLog {
  private entries:Entry[]=[]
  private sent=new Set<string>()
  private last=''
  private found=0
  private onAir?:Entry

  reset(t:Trek){
    this.entries=[]
    this.sent.clear()
    this.last=''
    this.found=t.body.archives
    this.onAir=undefined
    const here=t.body.s/LENGTH[t.course.route]
    // Joining halfway: earlier traffic has already gone out.
    for(const [at] of upward)if(at<here-.01)this.sent.add('u'+at)
    if(t.body.returning)for(const [at] of upward)this.sent.add('u'+at)
    const label=t.restored?'恢复了上次的远征进度。':t.course.mission==='recovery'?'找回遗落的气象记录仪，赶在风暴前返回。':t.mode==='relics'?'沿途寻找九处山史档案。':'从大本营出发，记录上行与回程。'
    this.push(t,routesCN[t.course.route],label)
  }
  private push(t:Trek,title:string,text:string,who?:Voice){
    const e:Entry={at:t.body.time,metres:Math.round(altitude(t.course,t.body.s)),text,title,who}
    this.entries.unshift(e)
    this.entries.length=Math.min(80,this.entries.length)
    if(who)this.onAir=e
  }
  update(t:Trek){
    const p=t.body, key=p.noticeAt+'/'+p.notice
    if(key!==this.last){
      this.last=key
      if(p.notice!=='start'){
        const label=p.notice==='sample'&&t.course.mission==='climb'?'接通 '+countBits(p.samples)+' 座中继站，大本营听得见你了。':noticeText[p.notice]
        if(label&&p.notice!=='archive')this.push(t,t.region,label)
      }
    }
    const fresh=p.archives&~this.found
    if(fresh){
      const i=31-Math.clz32(fresh)
      this.found=p.archives
      this.push(t,'档案 · '+archives[i][0],archives[i][1]+'。'+archives[i][2])
    }
    if(t.mode==='practice'||t.course.mission==='recovery')return
    if(this.onAir&&p.time-this.onAir.at<HOLD)return
    const here=p.s/LENGTH[t.course.route]
    for(const [at,who,text] of p.returning?(p.summit?downward:[]):upward){
      const id=(p.returning?'d':'u')+at
      if(this.sent.has(id)||(p.returning?here>at:here<at))continue
      this.sent.add(id)
      if(Math.abs(here-at)>.045)continue
      this.push(t,who,text,who)
      return
    }
  }
  speaking(t:Trek){
    const e=this.onAir
    return e?.who&&t.body.time>=e.at&&t.body.time-e.at<HOLD?{who:e.who,role:voices[e.who],text:e.text}:null
  }
  markup(t:Trek,radioOnly=false){
    const b=t.body
    const stations=t.course.mission==='climb'?`<ul class="stations">${stationTitles[t.course.route].map((title,i)=>
      `<li class="${b.samples&(1<<i)?'collected':''}">${title}</li>`).join('')}</ul>`:''
    const rows=this.entries.filter(e=>!radioOnly||e.who)
    return `${radioOnly?'':stations}<ol class="logbook">${rows.map(e=>
      `<li><span>${mmss(e.at)} · ${e.metres} m</span><b>${escape(e.who?e.who+' · '+voices[e.who]:e.title)}</b><p>${escape(e.text)}</p></li>`).join('')||'<li><p>还没有收到通话。</p></li>'}</ol>`
  }
}
