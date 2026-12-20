// Keep the free ride relaxed. Pace a car ahead until the rider steers out
// to pass. For oncoming traffic, guide the bike into the open lane.
export function followTraffic(rider, cars, controls, dt, assist={}) {
  rider.trafficHint=''
  if (!cars.length) return
  for (const car of cars) {
    const gap=(car.s-rider.s)*rider.dir
    const clearance=car.length*.5+1.22
    if (gap < -clearance) continue
    const lateral=Math.abs(car.d-rider.d)
    const lane=car.width*.5+.57
    const ahead=car.speed*rider.dir
    // A collision requires overlapping footprints. Assistance is optional.
    if (Math.abs(car.s-rider.s)<clearance && lateral<lane && rider.hit<=0) {
      rider.v*=.62
      rider.speed=rider.v*rider.dir
      rider.bump=1; rider.hit=.7
      rider.side=(Math.sign(rider.d-car.d)||Math.sign(controls.steer)||1)*3
      rider.trafficHint='Impact'
    }
    if (ahead>0) {
      if(!assist.brake)continue
      if (gap<0 || lateral>=lane) continue
      const safe=Math.max(0, gap-clearance-3)
      const target=ahead+Math.min(safe*.82,Math.sqrt(22*safe))
      if (rider.v>target) {
        rider.v=Math.max(target, rider.v-22*dt)
        if(gap<clearance+1)rider.v=Math.min(rider.v,ahead)
        rider.speed=rider.v*rider.dir
        rider.trafficHint='Steer to pass'
      }
    } else if (assist.steer && Math.abs(controls.steer||0)<.1 && gap<Math.max(12,(rider.v-ahead)*.88) && lateral<lane+.2) {
      const side=(Math.abs(rider.d)>Math.abs(car.d)+.26 ? Math.sign(car.d) : -Math.sign(car.d))||
        (rider.d>=0?1:-1)
      const target=car.d+side*(lane+.18)
      const amount=Math.min(1,dt*6)
      rider.d+=(target-rider.d)*amount
      rider.side+=(side*1.7-rider.side)*amount
      if(gap<clearance+1 && Math.abs(rider.d-car.d)<lane)rider.d=car.d+side*lane
      if(rider.v>0)rider.trafficHint='Oncoming vehicle'
    }
  }
}

export function roadNotice(rider,road) {
  if(rider.done || rider.v<4)return ''
  if(rider.trafficHint)return rider.trafficHint
  if(rider.gravel)return 'Shoulder'
  if(rider.skidding)return 'Grip lost'
  if(rider.v<23)return ''
  let curve=0
  for(const t of [.48,.8,1.12,1.44]){
    const bend=road.bend(rider.s+rider.dir*rider.v*t)*rider.dir
    if(Math.abs(bend)>Math.abs(curve))curve=bend
  }
  if(Math.abs(curve)*rider.v*rider.v>23)return curve>0?'Brake  ↱':'↰  Brake'
  return ''
}
