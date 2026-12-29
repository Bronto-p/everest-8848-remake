import { equipment, gearBit, type Gear, type Supplies } from '../../shared/trek.ts'
import type { Difficulty } from '../host/journal.ts'

type Supply = keyof Supplies
export type Item = Gear | Supply
export type Pack = Record<Item, number>
export const levels: Record<Difficulty,{title:string;cash:number;kg:number;detail:string}> = {
  standard:{title:'向导队',cash:92000,kg:26,detail:'充足物资，适合首次远征'},
  light:{title:'轻装队',cash:71000,kg:18,detail:'少带补给，控制节奏'},
  alpine:{title:'无氧队',cash:57000,kg:14,detail:'全程不携带氧气瓶'},
}
export const catalogue: Record<Item, [string,number,number,string]> = {
  coat:['高山连体服',15100,1950,'锁住体温，抵御风雪'],
  boots:['双层高山靴',8800,1820,'在陡坡上稳定步速'],
  goggles:['冰川雪镜',2530,180,'保护视野，减轻雪盲'],
  crampons:['钢齿冰爪',3100,940,'加快陡坡攀升'],
  light:['头灯',1650,190,'照亮近处的风雪'],
  tent:['双层帐篷',5400,1950,'消耗燃气就地休整'],
  axe:['技术冰镐',3960,720,'辅助越过冰裂隙'],
  mittens:['防寒手套',1900,240,'减少低温造成的热量损失'],
  air:['复合氧气瓶',6200,2700,'供氧 100% · 含首瓶'],
  water:['保温水壶',420,720,'水分 +43 · 略微回温'],
  food:['高能口粮',550,380,'饱食 +46 · 体力 +26'],
  fuel:['炉头燃气',780,380,'扎营休整一次'],
  warmers:['暖贴',360,120,'升温并持续保暖 65 秒'],
  medicine:['急救包',1200,200,'恢复健康 35 点'],
}
export const items=Object.keys(catalogue) as Item[]
export const isGear = (id:Item):id is Gear => (equipment as readonly string[]).includes(id)
export const kitMask = (pack:Pack) => equipment.reduce((n,k)=>n|(pack[k]?gearBit(k):0),0)
export function supplies(pack:Pack): Supplies {
  const {air,water,food,fuel,warmers,medicine}=pack
  return {air,water,food,fuel,warmers,medicine}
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
    air:3,water:3,food:3,fuel:2,warmers:2,medicine:1}
  if(level==='light')return {...standard,air:2,water:2,food:2,fuel:1,warmers:1}
  if(level==='alpine')return {...standard,air:0,water:2,food:2,fuel:2,warmers:2,medicine:2}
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
