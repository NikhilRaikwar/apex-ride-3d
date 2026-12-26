import {LIMIT} from './road.js'

function impact(rider,closing,side){
  if((rider.hit||0)>0||closing<2.5)return
  rider.v=Math.max(0,rider.v-Math.min(18,closing*.52))
  rider.speed=rider.v*(rider.dir||1)
  rider.side=(rider.side||0)+side*Math.min(5,1.2+closing*.11)
  rider.bump=1;rider.hit=.62;rider.trafficHint='Impact'
}

export function resolveCarContacts(riders,cars=[]){
  for(const rider of riders){
    if(rider.done)continue
    for(const car of cars){
      const ds=rider.s-car.s,dd=rider.d-car.d
      if(Math.abs(ds)>=car.length*.5+1.1||Math.abs(dd)>=car.width*.5+.49)continue
      const relative=Math.abs((rider.speed||0)-(car.speed||0))
      if((rider.hit||0)>0)continue
      const side=Math.sign(dd)||Math.sign(rider.side)||1
      impact(rider,Math.max(5,relative),side)
      break
    }
  }
}

export function resolveBikeContacts(riders,roadLength=Infinity){
  for(let i=0;i<riders.length;i++)for(let j=i+1;j<riders.length;j++){
    const a=riders[i],b=riders[j]
    if(a.done||b.done)continue
    const ds=a.s-b.s,dd=a.d-b.d,length=2.15,width=1.02
    if(Math.abs(ds)>=length||Math.abs(dd)>=width)continue
    const required=width*Math.sqrt(1-(ds/length)**2)
    if(Math.abs(dd)>=required)continue
    const side=Math.sign(dd)||(i%2?1:-1)
    const push=(required-Math.abs(dd))*.5+.002
    a.d=Math.max(-LIMIT,Math.min(LIMIT,a.d+side*push))
    b.d=Math.max(-LIMIT,Math.min(LIMIT,b.d-side*push))
    const relative=Math.abs((a.speed||0)-(b.speed||0))
    const closing=(Math.abs(a.speed||0)>=Math.abs(b.speed||0)?a:b)
    impact(closing,Math.max(5,relative),closing===a?side:-side)
    const trailing=closing===a?b:a
    if(trailing.hit<=0){trailing.bump=Math.max(trailing.bump||0,.5);trailing.hit=.62}
    if(Math.abs(a.d-b.d)<required-.015){
      const longitudinal=Math.sign(ds)||(i%2?1:-1)
      const needed=length*Math.sqrt(Math.max(0,1-((a.d-b.d)/width)**2))
      // At the edge there may be no room sideways. Ease the trailing bike
      // back without pushing the leading bike through the finish gate.
      const shift=Math.min(.18,Math.max(0,needed-Math.abs(ds))+.002)
      const trailing=longitudinal>0?b:a
      trailing.s=Math.max(0,Math.min(roadLength,trailing.s-shift))
    }
    a.bump=Math.max(a.bump||0,.3);b.bump=Math.max(b.bump||0,.3)
  }
}
