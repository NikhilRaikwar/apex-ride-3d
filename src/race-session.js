import { Road,newRider,advance,turnAround } from './road.js'
import { prepareManali } from './real-terrain.js'
import { followTraffic } from './driving.js'
import { trafficAt } from './traffic-state.js'
import {resolveFalls,resolveBikeContacts,kickNearby} from './crash.js'

// The room clock advances every rider on the same 90 Hz simulation.
export class RaceSession {
  constructor(route,ids,startAt,mode='race',weather='auto') {
    this.road=new Road(prepareManali(route))
    this.startAt=startAt
    this.mode=mode
    this.weather=weather
    this.ticks=0
    this.players=new Map(ids.map((id,i)=>[id,{
      rider:newRider(i),controls:{gas:false,brake:false,steer:0}
    }]))
  }
  join(id){
    if(this.players.has(id))return
    const anchor=[...this.players.values()][0]?.rider
    const rider=newRider(this.players.size)
    if(anchor&&this.mode==='ride'){rider.s=anchor.s;rider.d=anchor.d>0?-1.58:1.58}
    this.players.set(id,{rider,controls:{gas:false,brake:false,steer:0}})
  }
  reverse(id){
    const r=this.players.get(id)?.rider
    if(this.mode==='ride'&&r&&!r.fall)turnAround(r)
  }
  input(id,value) {
    const p=this.players.get(id)
    if(!p||!value)return
    p.controls={gas:value.gas===true,brake:value.brake===true,kick:value.kick===true,
      steerAssist:value.steerAssist===true,brakeAssist:value.brakeAssist===true,
      steer:Math.max(-1,Math.min(1,Number(value.steer)||0))}
  }
  step(now) {
    const target=Math.max(0,Math.floor((now-this.startAt)*.09))
    this.ticks=Math.max(this.ticks,target-180)
    const all=[...this.players.values()].map(p=>p.rider)
    while(this.ticks<target){
      const tick=++this.ticks
      for(const p of this.players.values()){
        const r=p.rider
        if(r.done)continue
        r.kickCooldown=Math.max(0,(r.kickCooldown||0)-1/90)
        if(p.controls.kick&&r.kickCooldown===0&&!r.fall){r.kickCooldown=1.2;kickNearby(r,all.filter(x=>x!==r))}
        advance(r,this.road,{...p.controls,snow:this.weather==='snow'},1/90,[],this.mode==='ride')
        if(this.mode==='ride'&&!r.fall)followTraffic(r,trafficAt(this.road,r.s,tick/90,12),p.controls,1/90,
          {steer:p.controls.steerAssist,brake:p.controls.brakeAssist})
        if(r.done)r.time=tick*1000/90
      }
      resolveFalls(all,all.flatMap(r=>trafficAt(this.road,r.s,tick/90,12)))
      resolveBikeContacts(all,this.road.length)
    }
  }
  state(id) {
    const r=this.players.get(id)?.rider
    if(!r)return null
    const {s,d,speed,lean,dir,v,skidding,gravel,done,time,bump,fall,fallSide,crashSpeed,kickCooldown,kickSide}=r
    return {s,d,speed,lean,dir,v,skidding,gravel,done,time,bump,fall:fall||0,fallSide:fallSide||1,crashSpeed:crashSpeed||0,kickCooldown:kickCooldown||0,kickSide:kickSide||1}
  }
}
