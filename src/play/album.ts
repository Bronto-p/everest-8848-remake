import type { Route } from '../../shared/route.ts'

export interface Photograph {
  taken:number
  route:Route
  altitude:number
  elapsed:number
  place:string
  jpeg:Blob
}
const limit=12
const store='photos'
function openAlbum(){
  return new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open('snowline-photos',1)
    request.onupgradeneeded=()=>request.result.createObjectStore(store,{keyPath:'taken'})
    request.onsuccess=()=>resolve(request.result)
    request.onerror=()=>reject(request.error)
    request.onblocked=()=>reject(new Error('blocked'))
  })
}
export function picture(canvas:HTMLCanvasElement){
  const image=document.createElement('canvas')
  const ratio=Math.min(1,1536/Math.max(canvas.width,canvas.height))
  image.width=Math.round(canvas.width*ratio)
  image.height=Math.round(canvas.height*ratio)
  const ctx=image.getContext('2d')
  if(!ctx||!image.width||!image.height)throw Error('empty picture')
  ctx.drawImage(canvas,0,0,image.width,image.height)
  return new Promise<Blob>((resolve,reject)=>image.toBlob(blob=>blob?resolve(blob):reject(Error('No JPEG encoder')),'image/jpeg',.9))
}

export class Album {
  private db?:Promise<IDBDatabase>
  private transient=new Map<number,Photograph>()
  private urls:string[]=[]
  temporary=false
  private connection(){
    if(this.db)return this.db
    const pending=openAlbum()
    this.db=pending
    const reset=()=>{if(this.db===pending)this.db=undefined}
    void pending.then(db=>{
      db.onclose=reset
      db.onversionchange=()=>{db.close();reset()}
    },reset)
    return pending
  }
  private async access<T>(mode:IDBTransactionMode,action:(table:IDBObjectStore)=>IDBRequest<T>) {
    const db=await this.connection()
    return new Promise<T>((resolve,reject)=>{
      const tx=db.transaction(store,mode)
      const request=action(tx.objectStore(store))
      tx.oncomplete=()=>resolve(request.result)
      tx.onabort=()=>reject(tx.error??new Error('storage failed'))
    })
  }
  async list(){
    let data:Photograph[]=[]
    try {
      data=await this.access<Photograph[]>('readonly',table=>table.getAll())
      this.temporary=this.transient.size>0
    }
    catch { this.temporary=true }
    const all=[...this.transient.values(),...data].filter(photo=>photo&&photo.jpeg instanceof Blob&&Number.isFinite(photo.taken))
    return all.sort((a,b)=>b.taken-a.taken)
  }
  async save(photo:Photograph) {
    if((await this.list()).length>=limit)return 'full'
    try {
      await this.access('readwrite',table=>table.add(photo))
      return 'saved'
    }catch{
      this.transient.set(photo.taken,photo)
      this.temporary=true
      return 'temporary'
    }
  }
  async remove(time:number) {
    if(this.transient.delete(time))return
    await this.access('readwrite',table=>table.delete(time))
  }
  url(photo:Photograph) {
    const url=URL.createObjectURL(photo.jpeg)
    this.urls.push(url)
    return url
  }
  clearUrls() {
    for(const url of this.urls)URL.revokeObjectURL(url)
    this.urls=[]
  }
}
