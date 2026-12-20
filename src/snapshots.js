// Render a short history behind receipt time to smooth uneven packet arrivals.
// The simulation continues to read the latest authoritative state.
export class RiderSnapshots {
  constructor(){ this.frames=[] }
  push(state,now){
    if(!state || !['s','d','speed','lean'].every(k=>Number.isFinite(state[k])))return
    const frame={...state,at:now}
    const last=this.frames.at(-1)
    if(last && now<=last.at)this.frames[this.frames.length-1]=frame
    else this.frames.push(frame)
    if(this.frames.length>12)this.frames.shift()
  }
  sample(now){
    const frames=this.frames
    if(!frames.length)return null
    const time=now-90
    if(time<=frames[0].at)return frames[0]
    for(let i=1;i<frames.length;i++){
      const a=frames[i-1],b=frames[i]
      if(time>b.at)continue
      const t=(time-a.at)/(b.at-a.at)
      const out={...b}
      for(const k of ['s','d','speed','lean','yaw'])if(Number.isFinite(a[k])&&Number.isFinite(b[k]))out[k]=a[k]+(b[k]-a[k])*t
      return out
    }
    const last=frames.at(-1)
    return {...last,s:last.s+(last.done?0:last.speed)*Math.min(.10,Math.max(0,(time-last.at)/1000))}
  }
}
