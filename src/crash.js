import { nearbyKickTarget } from './proximity.js'

// Timed arcade falls. All race riders are resolved together on the room clock.
export function fall(r,side=1){
  if(r.fall>0||r.done)return
  r.fall=2.8;r.fallSide=side||1;r.slide=Math.min(13,r.v*.28)
  r.v=r.speed=r.side=0;r.bump=1;r.hit=1
}
export function advanceFall(r,dt){
  if(!(r.fall>0))return false
  r.fall=Math.max(0,r.fall-dt)
  r.s+=r.dir*(r.slide||0)*dt
  r.slide=Math.max(0,(r.slide||0)-dt*7)
  r.speed=r.v=0;r.bump=r.fall>0?1:0
  if(!r.fall){r.hit=.9;r.side=0;r.lean=0}
  return true
}
export function resolveFalls(riders,cars=[]){
  for(let i=0;i<riders.length;i++){
    const a=riders[i]
    if(a.done||a.fall>0)continue
    for(const car of cars){
      if(Math.abs(a.speed-car.speed)>2&&Math.abs(a.s-car.s)<car.length*.5+1.1&&Math.abs(a.d-car.d)<car.width*.5+.49){
        fall(a,Math.sign(a.d-car.d)||1);break
      }
    }
    for(let j=i+1;j<riders.length;j++){
      const b=riders[j]
      if(a.fall>0||b.fall>0||b.done)continue
      if(Math.abs(a.s-b.s)<2.05&&Math.abs(a.d-b.d)<.88&&Math.max(a.v||0,b.v||0)>2){
        const side=Math.sign(a.d-b.d)||1
        fall(a,side);fall(b,-side)
      }
    }
  }
}
export function kickNearby(r,others){
  if(!r.kickCooldown||r.kickCooldown<=0)return
  const q=nearbyKickTarget(r,others)
  if(q){
    r.kickSide=Math.sign(q.d-r.d)||1
    fall(q,r.kickSide)
  }
}
