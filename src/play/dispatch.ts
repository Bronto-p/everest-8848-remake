import type { Trek } from './game.ts'
import { noticeText, routesCN, stationTitles } from './game.ts'
import { altitude, countBits, LENGTH } from '../../shared/route.ts'
import { escape, mmss } from '../ui/icons.ts'
import { panel } from '../ui/panels.ts'

type Entry={at:number;metres:number;text:string;title:string}
const radio=[
  '大本营收到信号。沿路旗上行，第一座气象站就在雪线边。',
  '前方的冰桥在晃。抓绳横渡，别让风把你推向裂口。',
  '云谷站传来了风声。检查气瓶，下一段山脊没有遮挡。',
  '太阳越过了岩壁。高处氧阀容易冻结，注意看流量表。',
  '看见峰顶的旗绳了。还有最后一段，记得给回程留足补给。',
]
export class FieldLog {
  private entries:Entry[]=[]
  private sent=new Set<number>()
  private last=''
  private wasBack=false
  private lastTransmission?:Entry

  reset(t:Trek){
    this.entries=[]
    this.sent.clear()
    this.last=''
    this.wasBack=t.body.returning
    this.lastTransmission=undefined
    const label=t.restored?'恢复了上次的远征进度':t.course.mission==='recovery'?'找回遗落的气象记录仪，赶在风暴前返回。':'从大本营出发，记录上行与回程。'
    this.push(t,routesCN[t.course.route],label)
  }
  private push(t:Trek,title:string,text:string,announce=false){
    const e={at:t.body.time,metres:Math.round(altitude(t.course,t.body.s)),text,title}
    this.entries.unshift(e)
    this.entries.length=Math.min(64,this.entries.length)
    if(announce)this.lastTransmission=e
  }
  update(t:Trek){
    const p=t.body, key=p.noticeAt+'/'+p.notice
    if(key!==this.last){
      this.last=key
      if(p.notice!=='start'){
        const label=p.notice==='sample'?'已收集 '+countBits(p.samples)+' 份观测数据。':noticeText[p.notice]
        if(label)this.push(t,t.region,label)
      }
    }
    if(!this.wasBack&&p.returning&&p.summit)this.push(t,'大本营','收到峰顶信号。下降时搜集沿途遗漏的数据，等你归队。')
    this.wasBack=p.returning
    if(t.mode==='practice'||p.returning||t.course.mission==='recovery')return
    const percent=p.s/LENGTH[t.course.route]
    const gates=[.035,t.course.route==='south'?.078:.205,.44,.624,.885]
    for(const [i,gate] of gates.entries()){
      if(this.sent.has(i)||percent<gate)continue
      this.sent.add(i)
      if(percent>gate+.035)continue
      const line=i===1&&t.course.route==='free'?'雪坡上的路旗越来越稀。点海拔查看当前位置。':radio[i]
      this.push(t,'营地电台',line,true)
    }
  }
  message(t:Trek){
    const last=this.lastTransmission
    return last&&t.body.time>=last.at&&t.body.time-last.at<5?last.text:''
  }
  markup(t:Trek){
    const stations=t.course.mission==='climb'?stationTitles.map((title,i)=>
      `<li class="${t.body.samples&(1<<i)?'collected':''}">${title}</li>`).join(''):''
    return panel('本局日志',`${stations?`<ul class="stations">${stations}</ul>`:''}
      <ol class="logbook">${this.entries.map(entry=>`<li><span>${mmss(entry.at)} · ${entry.metres} m</span><b>${escape(entry.title)}</b><p>${escape(entry.text)}</p></li>`).join('')}</ol>`)
  }
}
