import { btn, icon, mmss, num, round, select } from './icons.ts'
import { drills, modes, routesCN, type Mode, type Setup, type Trek } from '../play/game.ts'
import { catalogue, isGear, items, levels, total, type Item } from '../play/gear.ts'
import type { Difficulty } from '../host/journal.ts'
import { countBits } from '../../shared/route.ts'
import { suits } from '../play/colors.ts'

export const colorNames=['朱砂红','琥珀黄','深海蓝','松石绿','绛紫','月白','靛蓝','岩灰']
export function home(setup:Setup, muted:boolean, canResume:boolean){
  const {route,mode,pack}=setup
  return `<section class="lobby">
    <header class="topbar">
      <div class="brand">${icon('ridge',32)}<b>珠峰远征</b><span>8848.86 M</span></div>
      <nav class="top-actions">
        ${btn('board','排行','cup','top-action','aria-label="排行榜"')}
        ${btn('journal','手册','journal','top-action','aria-label="远征手册"')}
        ${btn('saves','存档','save','top-action','aria-label="存档"')}
        ${round('mute',muted?'打开声音':'静音',muted?'mute':'volume')}
        ${round('settings','设置','settings')}
      </nav>
    </header>
    <div class="lobby-main">
      <div class="wordmark"><h1><img alt="雪线之上" src="./art/wordmark.webp" draggable="false"></h1>
        <div class="subtitle"><i></i>珠 穆 朗 玛 峰<span>·</span>高 山 生 存<i></i></div>
      </div>
      <div class="launch">
        <div class="tabs modes" aria-label="出发方式">${(Object.keys(modes) as Mode[]).map(id=>select('mode:'+id,modes[id],id===mode)).join('')}</div>
        <div class="plan-row">
          <button type="button" class="plan" data-cmd="${mode==='practice'?'drills':'route'}">${icon('route',22)}<span>${mode==='practice'?drills[setup.drill]:mode==='daily'?'今日北坡':routesCN[route]}</span>${icon('down',15)}</button>
          <button type="button" class="plan" data-cmd="gear">${icon('pack',21)}<span>装备 <em>${num(total(pack).grams/1000)} kg</em></span>${icon('right',15)}</button>
        </div>
        <div class="departures">
          <button class="primary go" data-cmd="start"><span>${mode==='practice'?'进入练习':mode==='recovery'?'开始回收':'开始远征'}</span>${icon('arrow',25)}</button>
          ${btn('online','联机组队','group','secondary')}
        </div>
        ${canResume?btn('resume:auto','继续上次远征','play','continue'):''}
      </div>
    </div>
    <footer class="lobby-footer">${btn('safety','安全提示','alert','quiet')}<span>虚拟攀登，请勿模仿</span></footer>
  </section>`
}
export function titlebar(title:string,action='back',right=''){
  return `<header class="titlebar">${round(action,'返回','back')}<h2>${title}</h2><div class="tail">${right}</div></header>`
}
export function specimen(id:Item) {
  const i=items.indexOf(id)
  return `<i class="specimen" style="--sx:${i%4*100/3}%;--sy:${Math.floor(i/4)*100/3}%" aria-hidden="true"></i>`
}
export function gear(setup:Setup,tab:number,preview=false) {
  const level=levels[setup.level]
  const sum=total(setup.pack)
  const group=tab===1?items.slice(0,8):tab===2?items.slice(8):items
  const options=(Object.keys(levels) as Difficulty[]).map(id=>select('level:'+id,levels[id].title,id===setup.level)).join('')
  const cells=group.map(id=>{
    const [name,price,g,hint]=catalogue[id]
    const count=setup.pack[id]
    const image=specimen(id)
    const plus=round('add:'+id,'增加'+name,'plus')
    const minus=round('remove:'+id,'减少'+name,'minus')
    const disabled=id==='air'&&setup.level==='alpine'
    return `<article class="item ${count?'owned':''}" title="${hint}">
      <button class="item-face" data-cmd="detail:${id}" aria-label="查看${name}详情">${image}<b>${name}</b><small>¥${num(price)} · ${g/1000} kg</small></button>
      ${disabled?'<div class="tag">无氧队禁用</div>':isGear(id)?btn('toggle:'+id,count?'已装备':'装备',count?'check':'plus','wear'):`<div class="count">${minus}<b>${count}</b>${plus}</div>`}
    </article>`
  }).join('')
  return `<section class="loadout ${preview?'full-model':''}">
    <div class="model-window" data-look>
      ${titlebar('行前装备',preview?'shrink':'home')}
      <footer class="colors">${suits.slice(0,4).map((color,i)=>`<button class="swatch${i===setup.color?' active':''}" style="--s:${color}" aria-label="${colorNames[i]}" data-cmd="color:${i}">${i===setup.color?icon('check',16):''}</button>`).join('')}
        ${round(preview?'shrink':'expand',preview?'返回装备':'全身试穿','fit')}
      </footer>
    </div>
    <section class="outfitter">
      <div class="limits">
        <div><small>剩余预算</small><strong>¥${num(level.cash-sum.price)}</strong><em>/ ${num(level.cash)}</em></div>
        <div><small>总负重</small><strong>${num(sum.grams/1000)}</strong><em>/ ${level.kg} kg</em></div>
      </div>
      <div class="tabs levels" aria-label="队伍">${options}</div>
      <div class="catalog">
        <div class="category">${['全部','穿戴','补给'].map((label,i)=>select('category:'+i,label,tab===i)).join('')}
          ${btn('reset-pack','推荐配装','rotate','reset')}
        </div>
        <div class="inventory">${cells}</div>
      </div>
      <div class="pay"><div><small>已选 ${sum.count} 件</small><strong>¥${num(sum.price)}</strong></div>${btn('clear-pack','清空',undefined,'quiet')}${btn('start','确认出发','arrow','primary')}</div>
    </section>
  </section>`
}
export function outcome(run:Trek, scoreState:string, hosted:boolean) {
  const b=run.body, ok=b.outcome==='safe'
  const reason=ok?(run.mode==='practice'?'练习完成':run.course.mission==='recovery'?'回收成功':'登顶归来'):b.outcome==='retreated'?'平安折返':b.notice==='timeout'?'风暴封山':'远征中止'
  const extras=run.course.mission==='recovery'?'回收仪器':'观测站'
  const amount=countBits(run.course.mission==='recovery'?b.caches:b.samples)
  return `<section class="result">
    <div class="result-card">
      <div class="kicker">${icon('ridge',24)} ${routesCN[run.course.route]}　/　${run.online?'联机':''}${modes[run.mode]}</div>
      <h2>${reason}</h2>
      <strong class="alt-result">${num(b.top)} <em>m</em></strong>
      <p>本次最高海拔</p>
      <div class="recap">
        <div><b>${mmss(b.time)}</b><small>行程时间</small></div>
        <div><b>${amount}</b><small>${extras}</small></div>
        <div><b>${num(run.points)}</b><small>远征积分</small></div>
      </div>
      <p id="score-state">${scoreState}</p>
      <nav>${btn('home','返回营地','home','secondary')}${run.ranked&&hosted?btn('submit','提交成绩','cup','primary'):run.online?btn('online-again','再次组队','group','primary'):btn('again','再次出发','rotate','primary')}</nav>
    </div>
  </section>`
}
