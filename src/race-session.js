import { Road,newRider,advance } from './road.js'
import { prepareManali } from './real-terrain.js'
import { followTraffic } from './driving.js'
import { trafficAt } from './traffic-state.js'

// The room clock advances every rider on the same 90 Hz simulation.
export class RaceSession {
  constructor(route,ids,startAt) {
    this.road=new Road(prepareManali(route))
    this.startAt=startAt
    this.ticks=0
    this.players=new Map(ids.map((id,i)=>[id,{
      rider:newRider(i),controls:{gas:false,brake:false,steer:0}
    }]))
  }
  input(id,value) {
    const p=this.players.get(id)
    if(!p||!value)return
    p.controls={gas:value.gas===true,brake:value.brake===true,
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
        advance(r,this.road,p.controls,1/90,all.filter(x=>x!==r))
        if(!r.done)followTraffic(r,trafficAt(this.road,r.s,tick/90,12),p.controls,1/90)
        if(r.done)r.time=tick*1000/90
      }
    }
  }
  state(id) {
    const r=this.players.get(id)?.rider
    if(!r)return null
    const {s,d,speed,lean,dir,v,skidding,gravel,done,time,bump}=r
    return {s,d,speed,lean,dir,v,skidding,gravel,done,time,bump}
  }
}
