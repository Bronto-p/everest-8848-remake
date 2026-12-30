import { icon, num, round, select } from './icons.ts'
import { archives, waypoints } from '../play/lore.ts'
import { stationTitles, type Trek } from '../play/game.ts'
import { ARCHIVES, BASE, CROSSINGS, LENGTH, STATIONS, SUMMIT, altitude, type Route } from '../../shared/route.ts'

export type Layer='route'|'relic'|'radio'
export interface Stop {name:string;at:number;note:string;x:number;done:boolean}
export function stops(t:Trek,layer:Layer,known:number):Stop[]{
  const r=t.course.route,b=t.body
  if(layer==='relic')return ARCHIVES.map(([at,x],i)=>{
    const open=Boolean((known|b.archives)&(1<<i))
    return {name:open?archives[i][0]:'未发现的档案',at,x,note:open?archives[i][1]+'。'+archives[i][2]:'在路旁的石堆上找到铭牌，就能读到这段往事。',done:open}
  })
  if(layer==='radio')return STATIONS.map((at,i)=>({name:stationTitles[r][i],at,x:-2,note:b.samples&(1<<i)?'信号已接通。':'尚未接通。靠近天线后调频三次。',done:Boolean(b.samples&(1<<i))}))
  return waypoints[r].map(([name,at,note])=>({name,at,note,x:0,done:b.top>=altitude(t.course,at*LENGTH[r])-1}))
}
const dot=(x:number,y:number,cls:string)=>`<path class="dot ${cls}" d="M${x.toFixed(1)} ${y.toFixed(1)}h.01"/>`
/** Elevation profile. The curve is the same height data the climb uses. */
export function profile(route:Route,here:number,marks:{at:number;name?:string;done?:boolean}[],active=-1,w=640,h=120,labels=false){
  const pad=labels?26:8, X=(t:number)=>(labels?40:4)+t*(w-(labels?58:8)), Y=(t:number)=>h-pad-(t**1.12*.86+.05+.018*Math.sin(t*41)+.012*Math.sin(t*97))*(h-pad-10)
  const pts=Array.from({length:97},(_,i)=>X(i/96).toFixed(1)+' '+Y(i/96).toFixed(1)).join('L')
  const risk=[...CROSSINGS[route].map(c=>[c-.012,c+.012]),[.515,.56],[.86,.93]].map(([a,b])=>
    `<path class="risk" d="M${Array.from({length:7},(_,i)=>{const t=a+(b-a)*i/6;return X(t).toFixed(1)+' '+Y(t).toFixed(1)}).join('L')}"/>`).join('')
  const grid=labels?[6000,7000,8000].map(m=>{const y=Y((m-BASE)/(SUMMIT-BASE));return `<path class="grid" d="M${X(0)} ${y}H${X(1)}"/><text class="${m===8000?'death':''}" x="2" y="${y+4}">${m}</text>`}).join(''):''
  return `<svg class="profile" viewBox="0 0 ${w} ${h}" preserveAspectRatio="${labels?'xMidYMid meet':'none'}" aria-hidden="true"><path class="mass" d="M${X(0)} ${h-pad}L${pts}L${X(1)} ${h-pad}Z"/>${grid}<path class="line" d="M${pts}"/>${risk}
    ${marks.map((m,i)=>`<path class="tick" d="M${X(m.at)} ${Y(m.at)}V${h-pad}"/>${dot(X(m.at),Y(m.at),i===active?'active':m.done?'done':'')}${labels&&m.name?`<text class="name" text-anchor="middle" x="${X(m.at)}" y="${h-7}">${m.name}</text>`:''}`).join('')}
    ${dot(X(here),Y(here),'here')}${dot(X(here),Y(here),'pin')}</svg>`
}
export function mapOverlay(t:Trek,layer:Layer,active:number,satellite:boolean,known:number){
  const list=stops(t,layer,known), stop=list[active]
  const tabs=([['route','路线'],['relic','史迹'],['radio','电台']] as const).map(([id,name])=>select('layer:'+id,name,id===layer)).join('')
  return `<section class="map" data-look>
    <header>${round('back','关闭地图','back')}<h3>${t.course.route==='south'?'南坡全景':'北坡全景'}</h3><div class="tabs">${tabs}</div></header>
    <div id="map-labels">${list.map((s,i)=>`<button type="button" class="spot ${i===active?'active':''} ${s.done?'done':''}" data-cmd="stop:${i}" data-at="${s.at}" data-x="${s.x}"><b>${s.name}</b><small>${num(Math.round(altitude(t.course,s.at*LENGTH[t.course.route])))} m</small></button>`).join('')}
      <i class="me" data-at="${t.body.s/LENGTH[t.course.route]}" data-x="${t.body.x}">${icon('flag',15)}我</i></div>
    <div class="map-controls">${round('satellite',satellite?'立体视角':'卫星俯视','layers',satellite?'active':'')}${round('zoom-in','放大','plus')}${round('zoom-out','缩小','minus')}${round('map-center','全程','focus')}</div>
    <footer>${round('stop-prev','上一处','left')}
      <div class="stop"><b>${stop.name}</b><em>${num(Math.round(altitude(t.course,stop.at*LENGTH[t.course.route])))} m</em><small>${active+1} / ${list.length}</small><p>${stop.note}</p></div>
      ${round('stop-next','下一处','right')}
      ${profile(t.course.route,t.body.s/LENGTH[t.course.route],list,active)}
    </footer>
  </section>`
}
/** Pin labels to the terrain, dropping those that would collide. */
export function placeLabels(project:(at:number,x:number)=>{x:number;y:number;visible:boolean}){
  const box=document.getElementById('map-labels')
  if(!box)return
  const W=box.clientWidth,H=box.clientHeight,used:[number,number,number,number][]=[]
  const nodes=[...box.children] as HTMLElement[]
  const order=[...nodes.filter(n=>n.classList.contains('active')),...nodes.filter(n=>n.classList.contains('me')),...nodes.filter(n=>!n.matches('.active,.me'))]
  const clash=(l:number,t:number,r:number,b:number)=>used.some(([a,c,d,e])=>l<d+4&&r>a-4&&t<e+3&&b>c-3)
  for(const n of order){
    const p=project(Number(n.dataset.at),Number(n.dataset.x)), x=p.x*W, y=p.y*H, w=n.offsetWidth||90, h=n.offsetHeight||34
    const me=n.classList.contains('me'), first=nodes.indexOf(n)%2?1:-1
    let left=0,top=me?y+12:y-h/2,free=false
    for(const side of me?[0]:[first,-first]){
      left=me?x-w/2:side<0?x-w-18:x+18
      n.classList.toggle('right',side>0)
      free=left>4&&left+w<W-(me?4:52)&&!clash(left,top,left+w,top+h)
      if(free)break
    }
    const show=p.visible&&(free||me||n.classList.contains('active'))&&y>(x<430?58:24)&&y<H-60
    n.style.visibility=show?'visible':'hidden'
    if(show){used.push([left,top,left+w,top+h]);used.push([x-5,y-5,x+5,y+5])}
    n.style.transform=`translate(${Math.round(left)}px,${Math.round(top)}px)`
  }
}
