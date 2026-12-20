import { Vector3, CatmullRomCurve3, MathUtils } from 'three'
import {advanceFall,fall} from './crash.js'
const { clamp, lerp, damp } = MathUtils
const up = new Vector3(0,1,0)
export const LIMIT = 4.84
export const grid = i => ({s: 12 - 4*Math.floor(i/2), d: i%2 ? 1.58 : -1.58, speed:0, lean:0})

// Metres along the centre line and signed distance right of it. Reuse a
// uniformly sampled spline for road vertices, handling, AI and the camera.
export class Road {
  constructor(route) {
    this.route=route
    const spline=new CatmullRomCurve3(route.points.map(p=>new Vector3(...p)))
    spline.arcLengthDivisions=route.points.length*14
    this.length=spline.getLength()
    const n=Math.ceil(this.length/1.5)
    this.step=this.length/n
    this.samples=spline.getSpacedPoints(n)
    this.tangents=this.samples.map((p,i)=>this.samples[Math.min(n,i+1)].clone().sub(this.samples[Math.max(0,i-1)]).normalize())
    this.bends=this.samples.map((p,i)=>{
      const a=this.tangents[Math.max(0,i-4)], b=this.tangents[Math.min(i+4,n)]
      return (a.x*b.z-a.z*b.x)/(this.step*8)
    })
  }
  frame(s) {
    const u=clamp(s/this.step,0,this.samples.length-1)
    const i=Math.min(Math.floor(u),this.samples.length-2)
    const f=this.tangents[i].clone().lerp(this.tangents[i+1],u-i).normalize()
    const p=this.samples[i].clone().lerp(this.samples[i+1],u-i)
    p.addScaledVector(f,s-clamp(s,0,this.length))
    return {p,f,r:new Vector3().crossVectors(f,up).normalize()}
  }
  at(s,d=0) {
    const {p,r}=this.frame(s)
    return p.addScaledVector(r,d)
  }
  bend(s) {
    const u=clamp(s/this.step,0,this.samples.length-1)
    return lerp(this.bends[Math.floor(u)], this.bends[Math.ceil(u)],u%1)
  }
  grade(s) {
    const u=clamp(s/this.step,0,this.samples.length-1)
    return lerp(this.tangents[Math.floor(u)].y,this.tangents[Math.ceil(u)].y,u%1)
  }
}

export function newRider(index=0){
  return {...grid(index), v:0, side:0, dir:1,
    bump:0, hit:0, draft:false, done:false, gravel:false, skidding:false}
}
export function turnAround(state) {
  state.dir=-state.dir; state.v=state.speed=state.side=state.lean=0
  state.draft=state.skidding=false
}

// Resolve overlapping bike footprints after movement without moving a rider
// sideways through another bike.
function separate(p,others,oldS,oldD,dt) {
  for(let pass=0;pass<2;pass++)for(const rival of others){
    if(!rival||rival.done)continue
    const gap=rival.s-p.s, dx=p.d-rival.d
    if(Math.abs(gap)>=2.2||Math.abs(dx)>=1.04)continue
    const width=1.04*Math.sqrt(1-(gap/2.2)**2)
    if(Math.abs(dx)>=width)continue
    const rear=rival.s>oldS
    const side=Math.sign(oldD-rival.d)||Math.sign(-rival.d)||1
    const clearSide=Math.abs(rival.d+side*1.04)>LIMIT?-side:side
    const off=rival.d+side*width
    if(rear && gap>.4 && Math.abs(dx)<.91 && p.hit<=0 && p.v>4){
      p.v*=.79; p.bump=.55; p.hit=.65
      p.side=4*clearSide
    }
    if(Math.abs(off)<=LIMIT && (Math.abs(gap)<.45||Math.abs(off-oldD)<.14)){
      p.d=off
      if(p.side*side<0)p.side=0
    } else {
      // A quicker bike behind should glance past, not tow us up the course.
      if(!rear && pass===0)p.d=clamp(p.d+clearSide*dt*5,-LIMIT,LIMIT)
      const length=2.2*Math.sqrt(Math.max(0,1-((p.d-rival.d)/1.04)**2))
      p.s=rival.s+(rear?-length:length)
    }
  }
}

// Arcade handling with steering assist, centrifugal drift, braking,
// drafting and a speed penalty on the gravel. Integrate at a fixed step.
export function advance(p,road,controls,dt,others=[],cruise=false){
  if (p.done) return
  if(advanceFall(p,dt,road.length))return
  p.hit=Math.max(0,p.hit-dt)
  p.bump=damp(p.bump,0,8,dt)
  const heading=p.dir
  const corner=road.bend(p.s+heading*3)*heading
  let drafting=false
  for (const rival of others) {
    if (!rival || rival.done) continue
    const gap=(rival.s-p.s)*heading, offset=rival.d-p.d
    if (gap>2 && gap<20 && Math.abs(offset)<1.25 && p.v>12) drafting=true
  }
  p.draft=drafting
  const steer=clamp(controls.steer||0,-1,1)
  const throttle=controls.gas&&!controls.brake
  const turnForce=clamp(corner*p.v*p.v,-95,95)
  const rough=clamp((Math.abs(p.d)-4.14)/.56,0,1)
  p.gravel=rough>.25
  const grip=(cruise?38:21)*(1-.4*rough)*(controls.brake ? .85 : 1)*(controls.snow?.56:1)
  const slip=Math.max(0,Math.abs(turnForce)-grip)
  p.skidding=slip>3
  const drive=throttle?9.75:0
  const drag=1.35+(controls.snow?1.1:0)+.0028*p.v*p.v*(drafting ? .81 : 1)
  const gravelDrag=rough*(1+.008*p.v*p.v)
  const grade=9.81*road.grade(p.s)*heading
  const accel=drive-drag-grade-gravelDrag-Math.min(14,slip*.51)-(controls.brake?13:0)
  if(throttle || p.v>0)p.v=clamp(p.v+accel*dt,0,68)
  const carry=clamp(p.v*.18,0,1)
  const drift=clamp(turnForce*(cruise ? .055 : .21),-5.9,5.9)
  const desiredSide=steer*clamp(3.7+p.v*.075,0,8)-drift
  p.side=damp(p.side,desiredSide*heading*carry,9-rough*2,dt)
  const oldS=p.s,oldD=p.d
  p.s+=heading*p.v*dt
  p.d+=p.side*dt
  if(Math.abs(p.d)>LIMIT){
    const sign=Math.sign(p.d)
    p.d=sign*LIMIT
    if(p.v>5&&Math.abs(p.side)>1.25){fall(p,-sign,p.v,p.dir);return}
    if(p.hit<=0 && p.v>7){p.v*=.76;p.bump=1;p.hit=.68}
    p.side=-sign*3
  }
  if(!cruise && others.length)separate(p,others,oldS,oldD,dt)
  p.lean=damp(p.lean,clamp(Math.atan(turnForce*.043)+steer*.31*carry,-.93,.93),7,dt)
  p.speed=heading*p.v
  if(p.s>=road.length || p.s<=0) {
    p.s=clamp(p.s,0,road.length)
    if(cruise){
      if((p.s===0 && heading<0)||(p.s===road.length && heading>0))turnAround(p)
    } else if(p.s>=road.length){
      p.done=true; p.v=p.speed=0
      p.draft=p.skidding=false
    }
  }
}

export function pilot(bot,i,road,dt){
  if(bot.done) return
  if(advanceFall(bot,dt,road.length))return
  bot.hit=Math.max(0,bot.hit-dt)
  bot.bump=damp(bot.bump,0,8,dt)
  const curve=Math.abs(road.bend(bot.s+24))
  const speed=(43.5+i*1.05+Math.sin(bot.s*.013+i*3)*2.4)/(1+Math.min(.58,curve*10))
  bot.v=damp(bot.v,speed,.215+i*.013,dt)
  bot.d=damp(bot.d,[-3.53,2.04,-2.1,3.53,.62][i%5]+.24*Math.sin(i*2+bot.s*.022),1.45,dt)
  bot.lean=damp(bot.lean,clamp(road.bend(bot.s+3)*bot.v*bot.v*.017,-.86,.86),6,dt)
  bot.speed=bot.v
  bot.s=Math.min(road.length,bot.s+bot.v*dt)
  if(bot.s>=road.length)bot.done=true
}
