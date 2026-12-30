import { btn, icon, mmss, num, round, select, type SymbolName } from './icons.ts'
import { drills, modes, routesCN, suitOpen, suitUnlock, type Net, type Setup, type Trek, type Track } from '../play/game.ts'
import { catalogue, isGear, issueWithPack, items, levels, total, type Item } from '../play/gear.ts'
import type { Difficulty } from '../host/journal.ts'
import { countBits } from '../../shared/route.ts'
import { suits } from '../play/colors.ts'

export const colorNames=['朱砂红','日照金','冰川蓝','松石绿','雪莲粉','月白','极光紫','岩灰']
const cards:Record<Track,[string,string,SymbolName]>={
  solo:['单人挑战','独自登顶，或挑一项练习','walk'],team:['联机攀登','与山友结伴，二至四人','group'],evac:['风暴撤离','抢回记录仪，赶在封山前','radio'],
}
const nets:Record<Net,string>={match:'自动匹配',host:'好友房间',join:'输入房间号',alone:'单人'}
const soloModes=['classic','quick','daily','relics','practice'] as const
export function home(setup:Setup, muted:boolean, canResume:boolean){
  const {route,mode,pack,track,net}=setup
  const options=track==='solo'?soloModes.map(id=>select('mode:'+id,modes[id],id===mode)):
    (track==='evac'?['alone','match','host','join'] as const:['match','host','join'] as const).map(id=>select('net:'+id,nets[id],id===net))
  const go=track==='solo'?(mode==='practice'?'进入练习':'开始攀登'):net==='alone'?'开始撤离':net==='match'?'寻找队友':net==='host'?'创建房间':'加入队伍'
  const note=track!=='solo'?(track==='team'?'统一远征装备，仅显示队员编号。':'一百一十五秒后封山，带回至少一台记录仪。'):
    mode==='practice'?drills[setup.drill]+'。不计排名，不占存档。':mode==='quick'?'从二号营地出发，直奔峰顶。不计排名。':mode==='daily'?'北京时间零点更新，所有人同一场天气。':
    mode==='relics'?'不赶时间，沿路找齐九处档案。':route==='free'?'没有固定路绳，自己选择雪坡。':'从大本营出发，登顶后返回'+(route==='south'?' C2。':'北坳 C1。')
  return `<section class="lobby">
    <header class="mast">
      <div class="logo"><h1><img alt="珠穆朗玛峰 8848" src="./art/wordmark.webp" draggable="false"></h1>
        <p>${route==='south'?'尼泊尔南坡':route==='free'?'珠峰雪原':'中国北坡'} · 北纬 27°59′　东经 86°55′</p></div>
      <div class="mast-side">
        <nav class="top-actions">
          ${btn('panorama','全景地图','map','top-action','aria-label="全景地图"')}${btn('archive','山史档案','journal','top-action','aria-label="山史档案"')}
          ${btn('board','榜单','cup','top-action','aria-label="排行榜"')}${btn('album','相册','camera','top-action','aria-label="远征相册"')}
          ${btn('saves','存档','save','top-action','aria-label="存档"')}${btn('settings','设置','settings','top-action','aria-label="设置"')}
          ${round('mute',muted?'打开声音':'静音',muted?'mute':'volume')}
        </nav>
        <div class="routes tabs" aria-label="路线">${(['north','south','free'] as const).map(id=>`<button type="button" data-cmd="route:${id}" class="choice${id===route?' selected':''}" aria-pressed="${id===route}">${icon(id==='north'?'ridge':id==='south'?'route':'north',19)}<span>${routesCN[id]}</span></button>`).join('')}</div>
      </div>
    </header>
    <div class="launch">
      <div class="cards">${(Object.keys(cards) as Track[]).map(id=>`<button type="button" class="card${id===track?' selected':''}" data-cmd="track:${id}" aria-pressed="${id===track}">
        <img src="./art/card-${id}.webp" alt="" draggable="false">${id===track?`<i class="picked">${icon('check',16)}</i>`:''}<b>${cards[id][0]}</b><small>${icon(cards[id][2],15)}${cards[id][1]}</small></button>`).join('')}</div>
      <div class="start">
        <div class="ways"><div class="tabs modes" aria-label="玩法">${options.join('')}</div><p class="note">${note}</p></div>
        <div class="departures">
          ${canResume&&track==='solo'?btn('resume:auto','继续上次','play','secondary continue'):''}
          ${track==='solo'&&mode!=='practice'?btn('gear','行前筹备 <em>'+num(total(pack).grams/1000)+' kg</em>','pack','secondary prep'):mode==='practice'&&track==='solo'?btn('drills','更换练习','flag','secondary prep'):''}
          <button class="primary go" data-cmd="depart">${go}</button>
        </div>
      </div>
      <footer>${btn('safety','本游戏仅供体验，并非真实登山场景。高海拔攀登极度危险，请勿模仿。','alert','quiet')}</footer>
    </div>
  </section>`
}
export function specimen(id:Item) {
  const i=items.indexOf(id)
  return `<i class="specimen" style="--sx:${i%4*100/3}%;--sy:${Math.floor(i/4)*100/3}%" aria-hidden="true"></i>`
}
const shelves:[string,SymbolName,Item[]][]=[
  ['全部','bag',items],['极寒防护','coat',['coat','boots','mittens','goggles']],['技术装备','axe',['crampons','axe','light']],
  ['补给燃料','food',['air','water','food','fuel','cells']],['急救露营','tent',['tent','warmers','medicine']],
]
export function gear(setup:Setup,tab:number,preview=false,earned=0) {
  const level=levels[setup.level], sum=total(setup.pack), risk=issueWithPack(setup.pack)
  const worn=items.filter(isGear)
  const cells=shelves[tab][2].map(id=>{
    const [name,price,g,hint]=catalogue[id], count=setup.pack[id], disabled=id==='air'&&setup.level==='alpine'
    return `<article class="item ${count?'owned':''}">
      <button class="item-face" data-cmd="detail:${id}" aria-label="查看${name}详情"><span class="mass">${g/1000} kg</span>${specimen(id)}<b>${name}</b><small>${hint}</small></button>
      <div class="deal"><em>¥${num(price)}</em>${disabled?'<span class="tag">无氧队禁用</span>':isGear(id)?btn('toggle:'+id,count?'已穿戴':'穿戴',count?'check':'plus','wear'):
        `<div class="count">${round('remove:'+id,'减少'+name,'minus')}<b>${count}</b>${round('add:'+id,'增加'+name,'plus')}</div>`}</div>
    </article>`
  }).join('')
  return `<section class="loadout ${preview?'full-model':''}">
    <header class="shopbar">${round(preview?'shrink':'home','返回','back')}<h2>装备商店</h2>
      <div class="purse">${icon('coin',21)}<span><small>剩余预算</small><b>¥${num(level.cash-sum.price)}</b> <em>/ ¥${num(level.cash)}</em></span></div>
      <div class="purse load">${icon('pack',21)}<span><small>背包负重</small><b>${num(sum.grams/1000)}</b> <em>/ ${level.kg} kg</em><i style="--p:${Math.min(1,sum.grams/level.kg/1000)}"></i></span></div>
    </header>
    <div class="model-window" data-look>
      <div class="colors" aria-label="羽绒服配色">${suits.map((color,i)=>{const open=suitOpen(earned,i);return `<button class="swatch${i===setup.color?' active':''}${open?'':' locked'}" style="--s:${color}" title="${colorNames[i]}${open?'':' · '+suitUnlock[i][1]}" aria-label="${colorNames[i]}${open?'':'，未解锁，'+suitUnlock[i][1]}" data-cmd="color:${i}">${i===setup.color?icon('check',15):open?'':icon('lock',13)}</button>`}).join('')}</div>
      ${round(preview?'shrink':'expand',preview?'返回装备':'全身试穿','fit','expand')}
      <div class="worn"><span>已穿戴 ${worn.filter(id=>setup.pack[id]).length}/${worn.length}</span><div>${worn.map(id=>`<i class="${setup.pack[id]?'on':''}">${specimen(id)}</i>`).join('')}</div></div>
    </div>
    <section class="outfitter">
      <div class="tabs levels" aria-label="队伍">${(Object.keys(levels) as Difficulty[]).map(id=>select('level:'+id,levels[id].title,id===setup.level)).join('')}</div>
      <p class="level-note">${level.detail}</p>
      <div class="category tabs">${shelves.map(([label,pic],i)=>`<button type="button" class="choice${tab===i?' selected':''}" aria-pressed="${tab===i}" data-cmd="category:${i}">${icon(pic,17)}<span>${label}</span></button>`).join('')}</div>
      <div class="catalog"><div class="quick">${btn('reset-pack','一键配装','pack','light')}<span>按队伍推荐清单配齐</span>${btn('clear-pack','清空',undefined,'quiet')}</div><div class="inventory">${cells}</div></div>
      <div class="pay"><div class="bill">${icon('bag',22)}<span><small>已选 ${sum.count} 件</small><strong>¥${num(sum.price)}</strong></span></div><span class="risk ${risk?'bad':''}">${icon(risk?'alert':'check',16)}${risk||'关键装备齐备'}</span>${btn('start','开始攀登',undefined,'primary')}</div>
    </section>
  </section>`
}
export function outcome(run:Trek, scoreState:string, hosted:boolean) {
  const b=run.body, ok=b.outcome==='safe'
  const reason=ok?(run.mode==='practice'?'练习完成':run.mode==='relics'?'档案收齐':run.course.mission==='recovery'?'回收成功':'登顶归来'):b.outcome==='retreated'?'平安折返':b.notice==='timeout'?'风暴封山':'远征中止'
  const extras=run.course.mission==='recovery'?'回收仪器':'接通中继'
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
        ${run.course.mission==='climb'&&run.mode!=='practice'?`<div><b>${countBits(b.archives)}</b><small>山史档案</small></div>`:''}
        <div><b>${num(run.points)}</b><small>远征积分</small></div>
      </div>
      <p id="score-state">${scoreState}</p>
      <nav>${btn('home','返回营地','home','secondary')}${run.ranked&&hosted?btn('submit','提交成绩','cup','primary'):run.online?btn('online-again','再次组队','group','primary'):btn('again','再次出发','rotate','primary')}</nav>
    </div>
  </section>`
}
