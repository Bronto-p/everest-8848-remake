import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { adjust, items, levels, preset, total } from '../src/play/gear.ts'
import { courseFor, standardSetup, Trek, preserveAuto, recordMilestones } from '../src/play/game.ts'
import { Ground } from '../src/scene/ground.ts'
import { beijingDay, Journal } from '../src/host/journal.ts'
import { CROSSINGS, LENGTH, homeOf, routes, SUMMIT } from '../shared/route.ts'
import { rest } from '../shared/trek.ts'

test('all expedition presets are legal, rejecting extra gear never changes a pack', () => {
  for(const level of ['standard','light','alpine'] as const){
    const p=preset(level), budget=levels[level]
    assert.ok(total(p).grams<=budget.kg*1000&&total(p).price<=budget.cash)
    for(const item of items){
      const copy={...p}
      while(!adjust(copy,item,1,level))assert.ok(copy[item]<=9)
      const before={...copy}
      assert.ok(adjust(copy,item,1,level))
      assert.deepEqual(copy,before)
      assert.ok(total(copy).price<=budget.cash&&total(copy).grams<=budget.kg*1000)
    }
  }
  const heavy=preset('standard')
  let why=''
  for(let i=0;i<9&&!why;i++)why=adjust(heavy,'water',1,'standard')
  assert.equal(why,'背包超重')
  assert.ok(adjust(preset('alpine'),'air',1,'alpine'))
})

test('every practice scenario can finish but never saves or qualifies for the public board',()=>{
  for(let drill=0;drill<7;drill++){
    const t=new Trek({...standardSetup(),mode:'practice',drill})
    assert.ok(!t.saveable)
    for(let i=0;i<2200&&t.body.outcome==='active';i++){
      if(t.prompt)t.act(t.prompt)
      t.update({...rest(),rope:true,fast:true,forward:t.body.returning?-1:1},.05)
    }
    assert.equal(t.body.outcome,'safe')
    assert.equal(t.ranked,false)
    assert.equal(t.points,0)
  }
})

test('daily weather uses the same Beijing date and route, independent of selected route',()=>{
  const options={...standardSetup(),mode:'daily' as const}
  const daily=courseFor(options)
  assert.deepEqual(daily,courseFor({...options,route:'south'}))
  assert.equal(daily.seed,Number(beijingDay().replaceAll('-','')))
  assert.equal(new Trek(options).board,3)
})

test('a summit stops motion to show the view and a restored run cannot submit',()=>{
  const t=new Trek(standardSetup())
  const move={...rest(),forward:1}
  t.body.s=LENGTH.north-.01
  t.update(move,.02)
  assert.equal(t.body.top,SUMMIT)
  assert.equal(t.body.outcome,'active')
  const other=Trek.resume(t.snapshot())
  assert.equal(other.restored,true)
  for(let i=0;i<60;i++)other.update({...move,forward:-1},.05)
  assert.equal(other.body.s,LENGTH.north)
  other.body.s=homeOf(other.course)+.11
  for(let i=0;i<9;i++)other.update({...move,forward:-1},.05)
  assert.equal(other.body.outcome,'safe')
  assert.equal(other.ranked,false)
  assert.equal(t.body.outcome,'active')
})

test('terrain and paired bridge anchors cover every route with finite positions',()=>{
  const data=readFileSync('public/art/massif.bin')
  const map=new Uint16Array(data.buffer,data.byteOffset,data.length/2)
  for(const route of routes){
    const ground=new Ground(map,route)
    let prev=ground.position(0)
    for(let s=1;s<=LENGTH[route];s++){
      const point=ground.position(s)
      assert.ok(point.toArray().every(Number.isFinite))
      assert.ok(point.distanceTo(prev)<2.8,route+' at '+s)
      prev=point
    }
    if(route!=='free') for(const crossing of CROSSINGS[route]){
      const s=crossing*LENGTH[route]
      assert.ok(ground.position(s).y - ground.position(s,0,0,false).y>5)
    }
  }
})

for (const useManual of [true,false]) {
  test('the next '+(useManual?'manual restore':'offline run')+' preserves the current auto slot',()=>{
    const data=new Map<string,string>()
    const journal=new Journal({getItem:key=>data.get(key)??null,setItem:(key,value)=>{data.set(key,value)}})
    const current=new Trek(standardSetup())
    current.body.s=700
    current.body.time=156
    journal.checkpoint('auto',current.snapshot())
    journal.connect({})
    const next=new Trek(standardSetup())
    next.body.s=50
    journal.checkpoint('one',next.snapshot())
    const incoming=useManual?Trek.resume(journal.load('one')!):new Trek(standardSetup())
    preserveAuto(journal,incoming)
    journal.checkpoint('auto',incoming.snapshot())
    assert.equal(journal.load('previous')?.body.s,700)
    preserveAuto(journal,Trek.resume(journal.load('auto')!))
    assert.equal(journal.load('previous')?.body.s,700)
  })
}

test('online events are awarded from authoritative snapshots',()=>{
  const j=new Journal()
  const t=new Trek(standardSetup())
  const high={...t.body,s:1400,notice:'camp' as const,noticeAt:194}
  recordMilestones(j,high,t.course,t.body)
  assert.equal(j.medals,1<<9)
  recordMilestones(j,{...high,notice:'summit',summit:true,returning:true},t.course,high)
  assert.equal(j.medals,1+(1<<9))
})

for(const resume of [false,true]){
  test((resume?'continuing the confirmed run':'starting a new run')+' preserves a conflicting offline run when full',async()=>{
    const memory=new Map<string,string>()
    const local={getItem:(key:string)=>memory.get(key)??null,setItem:(key:string,v:string)=>{memory.set(key,v)}}
    const remote:Record<string,string>={}
    const sdk={getCloudStorage:async()=>({...remote}),setCloudStorage:async(v:Record<string,string>)=>{Object.assign(remote,v)}}
    const j=new Journal(local)
    j.connect(sdk)
    const slots=['auto','one','two','three','previous'] as const
    slots.forEach((slot,i)=>{
      const t=new Trek(standardSetup())
      t.course.seed=i+1
      j.checkpoint(slot,t.snapshot())
    })
    await j.sync()
    const before={...remote}
    const other=new Journal(local)
    const interrupted=new Trek(standardSetup())
    interrupted.course.seed=88
    other.checkpoint('auto',interrupted.snapshot())
    other.connect(sdk)
    assert.equal(await other.sync(),'conflict')
    const incoming=resume?Trek.resume(other.load('auto')!):new Trek(standardSetup())
    preserveAuto(other,incoming)
    assert.equal(incoming.autosave,false)
    assert.equal(await other.sync(),'conflict')
    assert.deepEqual(remote,before)
    const reopen=new Journal(local)
    reopen.connect(sdk)
    assert.equal(await reopen.sync(),'conflict')
    reopen.checkpoint('three',null)
    assert.equal(await reopen.sync(),'synced')
    assert.deepEqual([reopen.load('auto')?.course.seed,reopen.load('three')?.course.seed].sort(),[1,88])
  })
}

test('a cloud auto slot arriving during the fly-in is preserved before the first frame writes', async()=>{
  const remote:Record<string,string>={}
  const api={getCloudStorage:async()=>({...remote}),setCloudStorage:async(v:Record<string,string>)=>{Object.assign(remote,v)}}
  const old=new Journal()
  old.connect(api)
  const a=new Trek(standardSetup());a.course.seed=42
  old.checkpoint('auto',a.snapshot())
  await old.sync()
  const app=new Journal()
  app.connect(api)
  const flight=new Trek(standardSetup());flight.course.seed=78
  preserveAuto(app,flight)
  await app.sync()
  assert.equal(app.load('auto')?.course.seed,42)
  assert.equal(flight.remember(app),true)
  assert.equal(app.load('previous')?.course.seed,42)
  await app.sync()
  assert.equal(JSON.parse(remote.ridge1_previous).data.course.seed,42)
  assert.equal(JSON.parse(remote.ridge1_auto).data.course.seed,78)
})

test('repeated unconfirmed starts cannot cycle out both pending records',()=>{
  const app=new Journal()
  app.connect({})
  const a=new Trek(standardSetup()), b=new Trek(standardSetup()), c=new Trek(standardSetup())
  a.course.seed=11;b.course.seed=22;c.course.seed=33
  app.checkpoint('auto',a.snapshot())
  preserveAuto(app,b)
  assert.ok(b.remember(app))
  preserveAuto(app,c)
  assert.equal(c.remember(app),false)
  assert.equal(app.load('auto')?.course.seed,22)
  assert.equal(app.load('previous')?.course.seed,11)
})

test('all shelter occupants recover progressively and cannot move or spend fuel twice',()=>{
  const t=new Trek(standardSetup())
  Object.assign(t.body,{temperature:33,health:50,stamina:10,s:411})
  t.act('camp')
  const fuel=t.body.stock.fuel
  t.act('camp')
  assert.equal(t.body.stock.fuel,fuel)
  for(let i=0;i<50;i++)t.update({...rest(),forward:1},.05)
  assert.equal(t.body.s,411)
  assert.ok(t.body.health>56&&t.body.health<59)
  assert.ok(t.body.stamina>59&&t.body.stamina<61)
  for(let i=0;i<52;i++)t.update(rest(),.05)
  assert.equal(t.body.shelterUntil,undefined)
  assert.ok(t.body.temperature>=36.9)
})

test('reduced terrain grids retain the complete perimeter, without holes or reversed faces',async()=>{
  const {coarseFaces}=await import('../src/scene/terrain.ts')
  for(const stride of [2,4]){
    const width=83,left=6,right=72,start=2,end=85
    const faces=coarseFaces(width,left,right,start,end,stride)
    const vertices=new Set(faces)
    for(let i=left;i<=right;i++){
      assert.ok(vertices.has(i+start*width))
      assert.ok(vertices.has(i+end*width))
    }
    for(let j=start;j<=end;j++){
      assert.ok(vertices.has(left+j*width))
      assert.ok(vertices.has(right+j*width))
    }
    let sum=0
    for(let i=0;i<faces.length;i+=3){
      const a=faces[i],b=faces[i+1],c=faces[i+2]
      const area=((b%width-a%width)*(Math.floor(c/width)-Math.floor(a/width))-(c%width-a%width)*(Math.floor(b/width)-Math.floor(a/width)))/2
      assert.ok(area>0)
      sum+=area
    }
    assert.equal(sum,(right-left)*(end-start))
  }
})
