import { equipment, gearBit, type Gear, type Supplies } from '../../shared/trek.ts'
import type { Difficulty } from '../host/journal.ts'

type Supply = keyof Supplies
export type Item = Gear | Supply
export type Pack = Record<Item, number>
export const levels: Record<Difficulty,{title:string;cash:number;kg:number;detail:string}> = {
  standard:{title:'商业标准队',cash:92000,kg:26,detail:'向导带队，瓶装氧气充足。推荐初次远征。'},
  light:{title:'硬核自主队',cash:66000,kg:19.5,detail:'没有向导补给，每一件装备都要自己背。'},
  alpine:{title:'无氧阿式',cash:58000,kg:13.5,detail:'不带氧气瓶，轻装快攻，血氧随时告急。'},
}
export const catalogue: Record<Item, [string,number,number,string]> = {
  coat:['连体羽绒服',15100,1950,'锁住体温，抵御风雪'],
  boots:['双层高山靴',8800,1820,'在陡坡上稳定步速'],
  goggles:['防雪盲镜',2530,180,'保护视野，减轻雪盲'],
  crampons:['十二齿冰爪',3100,940,'加快陡坡攀升'],
  light:['极寒头灯',1650,190,'照亮近处的风雪'],
  tent:['防风帐篷',5400,1750,'消耗燃气就地休整'],
  axe:['技术冰镐',3960,720,'辅助越过冰裂隙'],
  mittens:['羽绒连指手套',1900,240,'减少低温造成的热量损失'],
  air:['高压氧气瓶',5600,2500,'供氧 100% · 含首瓶'],
  water:['保温水壶',420,620,'水分 +43 · 略微回温'],
  food:['高能口粮',550,300,'饱食 +46 · 体力 +26'],
  fuel:['炉头燃气',780,380,'扎营休整一次'],
  warmers:['暖贴',360,120,'升温并持续保暖 65 秒'],
  medicine:['急救包',1200,200,'恢复健康 35 点'],
  cells:['低温电池',480,90,'头灯电量充满'],
}
export const items=Object.keys(catalogue) as Item[]
export const isGear = (id:Item):id is Gear => (equipment as readonly string[]).includes(id)
export const kitMask = (pack:Pack) => equipment.reduce((n,k)=>n|(pack[k]?gearBit(k):0),0)
export function supplies(pack:Pack): Supplies {
  const {air,water,food,fuel,warmers,medicine,cells}=pack
  return {air,water,food,fuel,warmers,medicine,cells}
}
export function total(pack:Pack) {
  let grams=0, price=0, count=0
  for(const k of items){
    grams+=pack[k]*catalogue[k][2];price+=pack[k]*catalogue[k][1];count+=pack[k]
  }
  return {grams,price,count}
}
export function preset(level:Difficulty):Pack{
  const standard:Pack={coat:1,boots:1,goggles:1,crampons:1,light:1,tent:1,axe:1,mittens:1,
    air:4,water:4,food:5,fuel:3,warmers:3,medicine:2,cells:2}
  if(level==='light')return {...standard,air:2,water:3,food:3,fuel:2,warmers:2,medicine:1,cells:1}
  if(level==='alpine')return {...standard,air:0,water:3,food:3,fuel:2,warmers:2,medicine:2,cells:1}
  return standard
}
export function adjust(pack:Pack, item:Item, change:1|-1, level:Difficulty){
  if(item==='air'&&level==='alpine')return '无氧队不能携带氧气瓶'
  const n=pack[item]+change
  if(n<0||n>(isGear(item)?1:9))return '已到数量上限'
  const next={...pack,[item]:n}
  const cost=total(next)
  if(cost.price>levels[level].cash)return '超出预算'
  if(cost.grams>levels[level].kg*1000)return '背包超重'
  pack[item]=n
  return ''
}
export function issueWithPack(pack:Pack) {
  if(!pack.coat||!pack.boots||!pack.mittens)return '缺少防寒装备，长时间暴露会失温'
  if(!pack.food||!pack.water)return '补给不足，途中可能耗尽体力'
  if(!pack.crampons||!pack.axe)return '缺少冰雪装备，穿越冰川会更困难'
  return ''
}
