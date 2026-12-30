import type { Climber } from '../../shared/trek.ts'
import type { CameraMode } from '../scene/world.ts'
import { CUTS } from '../scene/cuts.ts'

const clips=['ridge','drift','boots','breath','iceaxe','approach'] as const
type Clip=typeof clips[number]

export class Soundscape {
  private ctx?:AudioContext
  private bus?:GainNode
  private clips=new Map<Clip,AudioBuffer>()
  private loops=new Map<Clip,{source:AudioBufferSourceNode;gain:GainNode}>()
  private playing=new Set<AudioBufferSourceNode>()
  private muted=false
  private paused=false
  private previousStep=-1
  private phase=0
  private menu=false
  private intro=false
  private opening?:Promise<void>
  private lastHit=-1
  private master=.8
  private music=.6
  private body=true

  enable(){
    if(!window.AudioContext)return
    if(!this.ctx){
      try {
        this.ctx=new AudioContext({latencyHint:'interactive'})
        this.bus=this.ctx.createGain()
        this.bus.connect(this.ctx.destination)
        this.bus.gain.value=this.muted?0:this.master
        this.opening=this.load()
      }catch{return}
    }
    if(this.ctx.state==='suspended')void this.ctx.resume().catch(()=>{})
  }
  private async load() {
    const ctx=this.ctx!
    await Promise.all(clips.map(async key=>{
      try{
        const r=await fetch('./sound/'+key+'.mp3')
        if(!r.ok)return
        const buffer=await ctx.decodeAudioData(await r.arrayBuffer())
        this.clips.set(key,buffer)
        if(key==='ridge'||key==='drift'||key==='breath'){
          const source=ctx.createBufferSource(),gain=ctx.createGain()
          source.buffer=buffer;source.loop=true;gain.gain.value=0
          source.connect(gain);gain.connect(this.bus!)
          source.start()
          this.loops.set(key,{source,gain})
        }
      }catch{ /* audio is optional on restricted embedded webviews */ }
    }))
    this.layer('drift',this.menu?.83*this.music/.6:0)
    this.layer('ridge',this.menu?.24:.82)
  }
  private layer(key:Clip, value:number){
    const node=this.loops.get(key)
    if(node&&this.ctx)node.gain.gain.setTargetAtTime(value,this.ctx.currentTime,.21)
  }
  private play(key:Clip,offset=0,duration?:number,level=1,rate=1){
    const buffer=this.clips.get(key),ctx=this.ctx
    if(!buffer||!ctx||this.muted||this.paused)return
    const source=ctx.createBufferSource(),gain=ctx.createGain()
    source.buffer=buffer
    source.playbackRate.value=rate
    gain.gain.value=level
    source.connect(gain);gain.connect(this.bus!)
    this.playing.add(source)
    source.onended=()=>{this.playing.delete(source);source.disconnect();gain.disconnect()}
    if(duration)source.start(0,offset,duration)
    else source.start(0,offset)
  }
  setMute(muted:boolean){
    this.muted=muted
    if(this.ctx&&this.bus)this.bus.gain.setTargetAtTime(muted||this.paused?0:this.master,this.ctx.currentTime,.045)
  }
  /** Master and music run from 0 to 1. Body covers breathing in the mask. */
  mix(master:number,music:number,body:boolean){
    this.master=master;this.music=music;this.body=body
    this.setMute(this.muted)
    if(this.menu)this.layer('drift',.94*music/.6)
    if(!body)this.layer('breath',0)
  }
  pause(paused:boolean){
    this.paused=paused
    this.setMute(this.muted)
    if(paused&&this.ctx?.state==='running')void this.ctx.suspend().catch(()=>{})
    else if(!paused&&this.ctx?.state==='suspended')void this.ctx.resume().catch(()=>{})
  }
  lobby(active=true){
    this.menu=active
    this.intro=false
    for(const source of this.playing)source.stop()
    this.layer('drift',active?.94*this.music/.6:0)
    this.layer('ridge',active?.31:1.34)
    this.layer('breath',0)
  }
  approach(){
    this.intro=true
    void this.opening?.then(()=>{if(this.intro)this.rotors()})
  }
  /** The recording holds steady after its first four seconds; overlapped takes of that carry the whole film. */
  private rotors(){
    const buffer=this.clips.get('approach'),ctx=this.ctx
    if(!buffer||!ctx||this.muted||this.paused)return
    const t=ctx.currentTime+.03,tone=ctx.createBiquadFilter(),level=ctx.createGain()
    const [,deck,landing,step,walk,end]=CUTS
    tone.type='lowpass'
    // Muffled inside the cabin, open on the ground, falling away as the climber walks off.
    tone.frequency.setValueAtTime(5200,t);tone.frequency.setTargetAtTime(760,t+deck,.05);tone.frequency.setTargetAtTime(9000,t+landing,.05);tone.frequency.setTargetAtTime(1500,t+walk,1.6)
    level.gain.setValueAtTime(.0001,t);level.gain.linearRampToValueAtTime(.62,t+1.2);level.gain.setTargetAtTime(.9,t+deck,.1);level.gain.setTargetAtTime(1.05,t+landing,.5)
    level.gain.setTargetAtTime(.62,t+step,.9);level.gain.setTargetAtTime(.05,t+walk,1.3)
    tone.connect(level);level.connect(this.bus!)
    const from=4.1,take=4.5,lap=.6
    for(let at=0;at<end;at+=take-lap){
      const source=ctx.createBufferSource(),fade=ctx.createGain()
      source.buffer=buffer
      fade.gain.setValueAtTime(.0001,t+at);fade.gain.linearRampToValueAtTime(1,t+at+lap);fade.gain.setValueAtTime(1,t+at+take-lap);fade.gain.linearRampToValueAtTime(.0001,t+at+take)
      source.connect(fade);fade.connect(tone)
      this.playing.add(source)
      source.onended=()=>{this.playing.delete(source);source.disconnect();fade.disconnect()}
      source.start(t+at,from,take)
    }
  }
  tick(p:Climber,camera:CameraMode,wind:number){
    if(!this.ctx||this.paused)return
    if(camera!=='air'&&this.intro){this.lobby(false)}
    if(camera==='air'||camera==='fit')return
    const step=Math.floor(p.s/(p.s>500?2.0:2.33))
    if(step!==this.previousStep){
      if(this.previousStep!==-1&&Math.abs(step-this.previousStep)<4) {
        const offsets=[.27,2.035,3.62]
        this.play('boots',offsets[this.phase++%3],.59,.54,1+Math.sin(p.s)*.085)
      }
      this.previousStep=step
    }
    if(p.notice==='ice'&&p.noticeAt!==this.lastHit){
      this.play('iceaxe',0,undefined,.86)
      this.lastHit=p.noticeAt
    }
    if(this.body)this.layer('breath',camera==='eyes'?Math.max(.12,Math.min(.72,(100-p.spo2)/40)):.1)
    this.layer('ridge',.53+wind*.024)
  }
  click(){
    if(this.muted||this.paused||!this.ctx||!this.bus)return
    const ctx=this.ctx,now=ctx.currentTime
    const tone=ctx.createOscillator(),vol=ctx.createGain()
    tone.type='sine';tone.frequency.setValueAtTime(590,now);tone.frequency.exponentialRampToValueAtTime(198,now+.062)
    vol.gain.setValueAtTime(.043,now);vol.gain.exponentialRampToValueAtTime(.0001,now+.058)
    tone.connect(vol);vol.connect(this.bus);tone.start();tone.stop(now+.065)
  }
}
