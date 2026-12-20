import { nearbyKickTarget } from './proximity.js'

export const CRASH_DURATION=3.4
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n))
const smooth=(a,b,n)=>{const t=clamp((n-a)/(b-a),0,1);return t*t*(3-2*t)}

// Preserve impact momentum for the slide while controls are locked.
export function fall(r,side=1,impactSpeed=Math.abs(r.v||0),travelDir=r.dir||1){
  if(r.fall>0||r.done)return
  r.fall=CRASH_DURATION;r.fallSide=side||1
  r.crashSpeed=clamp(impactSpeed,3,55)
  r.slide=Math.min(27,r.crashSpeed*.68)
  r.slideDir=travelDir||1
  r.slideSide=r.fallSide*Math.min(3.2,.8+r.crashSpeed*.055)
  r.v=r.slide;r.speed=r.slideDir*r.slide;r.side=0;r.bump=1;r.hit=1
}

export function advanceFall(r,dt,roadLength=Infinity){
  if(!(r.fall>0))return false
  const t=Math.min(dt,r.fall)
  r.fall=Math.max(0,r.fall-t)
  r.s=clamp(r.s+(r.slideDir||r.dir||1)*(r.slide||0)*t,0,roadLength)
  r.d=clamp(r.d+(r.slideSide||0)*t,-4.84,4.84)
  r.slide=Math.max(0,(r.slide||0)-t*9.5)
  r.slideSide=(r.slideSide||0)*Math.exp(-5*t)
  r.v=r.slide;r.speed=(r.slideDir||r.dir||1)*r.slide;r.bump=r.fall>0?1:0
  if(r.fall<1e-8){r.fall=0;r.hit=.9;r.side=0;r.lean=0;r.crashSpeed=0}
  return true
}

// Root-space poses for the bike and the rider, with a short airborne phase,
// a ground slide and a gradual remount. The two bodies move independently.
export function crashPose(fallTime,speed,side=1){
  const age=clamp(CRASH_DURATION-fallTime,0,CRASH_DURATION)
  const recovery=1-smooth(2.35,CRASH_DURATION,age)
  const roll=smooth(0,.65,age)*recovery
  const flight=.68+Math.min(.25,speed*.005)
  const airborne=clamp(age/flight,0,1)
  const lift=4*airborne*(1-airborne)*Math.min(.92,.32+speed*.019)
  const bounce=age>flight&&age<flight+.32?Math.sin((age-flight)/.32*Math.PI)*.13:0
  const slide=smooth(0,flight,age)*recovery
  return {
    bikeRoll:-side*1.24*roll,
    bikePitch:-Math.min(.32,speed*.012)*Math.sin(Math.PI*clamp(age/.72,0,1)),
    riderX:side*Math.min(1.45,.35+speed*.045)*slide,
    riderY:.91-.64*slide+lift+bounce,
    riderZ:.324-Math.min(2.5,speed*.095)*slide,
    riderRoll:-side*1.34*slide,
    riderPitch:-Math.min(.75,speed*.025)*Math.sin(Math.PI*airborne)-.18*slide
  }
}

// Cars and rails cause falls. Other motorcycles only make contact.
export function resolveFalls(riders,cars=[]){
  for(const a of riders){
    if(a.done||a.fall>0)continue
    for(const car of cars){
      if(Math.abs(a.speed-car.speed)>2&&Math.abs(a.s-car.s)<car.length*.5+1.1&&Math.abs(a.d-car.d)<car.width*.5+.49){
        const speed=Math.max(a.v||0,Math.abs(car.speed)*.55)
        fall(a,Math.sign(a.d-car.d)||Math.sign(a.side)||1,speed,a.v>1?a.dir:Math.sign(car.speed)||a.dir)
        break
      }
    }
  }
}

// Resolve overlapping bike footprints without ejecting either rider.
export function resolveBikeContacts(riders,roadLength=Infinity){
  for(let i=0;i<riders.length;i++)for(let j=i+1;j<riders.length;j++){
    const a=riders[i],b=riders[j]
    if(a.done||b.done||a.fall>0||b.fall>0)continue
    const ds=a.s-b.s,dd=a.d-b.d
    const width=1.02, length=2.15
    if(Math.abs(ds)>=length||Math.abs(dd)>=width)continue
    const required=width*Math.sqrt(1-(ds/length)**2)
    if(Math.abs(dd)>=required)continue
    const side=Math.sign(dd)||(i%2?1:-1)
    const push=(required-Math.abs(dd))*.5+.002
    const ad=clamp(a.d+side*push,-4.84,4.84),bd=clamp(b.d-side*push,-4.84,4.84)
    a.d=ad;b.d=bd
    if(Math.abs(a.d-b.d)<required-.015){
      const longitudinal=Math.sign(ds)||(i%2?1:-1)
      const needed=length*Math.sqrt(Math.max(0,1-((a.d-b.d)/width)**2))
      const shift=(needed-Math.abs(ds))*.5+.002
      a.s=clamp(a.s+longitudinal*shift,0,roadLength)
      b.s=clamp(b.s-longitudinal*shift,0,roadLength)
    }
    a.bump=Math.max(a.bump||0,.3);b.bump=Math.max(b.bump||0,.3)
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
