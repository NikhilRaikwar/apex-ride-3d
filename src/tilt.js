// Optional motion steering. The first reading becomes the neutral position.
export class TiltSteering {
  constructor(onChange){
    this.value=0
    this.enabled=false
    this.onChange=onChange
    this.read=e=>{
      if(e.gamma==null||e.beta==null)return
      const angle=screen.orientation?.angle??window.orientation??0
      const raw=angle===90?e.beta:angle===270||angle===-90?-e.beta:angle===180?-e.gamma:e.gamma
      if(this.neutral==null)this.neutral=raw
      const delta=Math.max(-1,Math.min(1,(raw-this.neutral)/24))
      this.value=Math.abs(delta)<.075?0:Math.sign(delta)*(Math.abs(delta)-.075)/.925
    }
    this.reset=()=>{this.neutral=null;this.value=0}
  }
  async enable(on){
    if(!on){this.disable();return false}
    try{
      if(!('DeviceOrientationEvent' in window))throw Error()
      const D=window.DeviceOrientationEvent
      if(typeof D.requestPermission==='function' && await D.requestPermission()!=='granted')throw Error()
      this.reset()
      window.addEventListener('deviceorientation',this.read)
      window.addEventListener('orientationchange',this.reset)
      this.enabled=true
      return true
    }catch{
      this.onChange('Motion steering is unavailable. Use the touch arrows.')
      this.disable()
      return false
    }
  }
  disable(){
    window.removeEventListener('deviceorientation',this.read)
    window.removeEventListener('orientationchange',this.reset)
    this.enabled=false
    this.reset()
  }
}
