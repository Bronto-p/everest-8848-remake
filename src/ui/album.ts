import { btn, icon, mmss, num, round, escape } from './icons.ts'
import { type Album, type Photograph } from '../play/album.ts'
import { routesCN, type Trek } from '../play/game.ts'
import { altitude } from '../../shared/route.ts'

export function viewfinder(t:Trek){
  const h=altitude(t.course,t.body.s)
  return `<section class="viewfinder" data-look>
    <header>${round('back','退出拍摄','back')}<strong>${t.region}　${num(h)} m</strong>${round('view','切换视角','camera')}</header>
    <div class="framing"><i></i><i></i><i></i><i></i></div>
    <footer>${round('album','查看相册','journal')}<button class="shutter" aria-label="拍摄照片" data-cmd="capture"></button>${round('photo-center','回正取景','focus')}</footer>
  </section>`
}
export async function photos(album:Album,area:HTMLElement,expanded:number|null){
  const all=await album.list()
  if(!area.isConnected)return
  album.clearUrls()
  const label=(photo:Photograph)=>escape(routesCN[photo.route]+' · '+photo.place)+'　'+num(photo.altitude)+' m'
  const selected=all.find(photo=>photo.taken===expanded)
  if(selected) {
    area.innerHTML=`<img alt="远征照片" class="print" src="${album.url(selected)}">
      <div class="sync"><b>${label(selected)}</b><small>${mmss(selected.elapsed)}</small></div>
      <div class="sync">${btn('album','全部照片','left')}${btn('remove-shot:'+selected.taken,'删除此照片',undefined,'quiet')}</div>`
  }else if(all.length) {
    area.innerHTML=`<p>本机保存 · ${all.length} / 12　${album.temporary?'部分照片仅在本次打开期间可见。':'不上传到云端。'}</p>
      <div class="contact-sheet">${all.map(photo=>`<button data-cmd="print:${photo.taken}"><img alt="${label(photo)}" src="${album.url(photo)}"><small>${label(photo)}</small></button>`).join('')}</div>`
  }else if(album.temporary) area.innerHTML='<p>暂时无法读取本机相册，请重新打开相册。</p>'
  else area.innerHTML=`<div class="no-images">${icon('camera',42)}<h3>还没有远征照片</h3><p>远征途中打开暂停菜单，选择「拍照」，或按 K 进入取景器。</p></div>`
}
