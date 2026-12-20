// Shared road-space traffic positions, evaluated on the simulation clock.
export function trafficAt(road,s,seconds,range=390){
  const lane=road.route.id==='big-sur'?1:-1
  const run=road.length+114,count=Math.max(1,Math.round(run/430)),step=run/count
  const wrap=n=>((n%run)+run)%run
  const active=[]
  for(const dir of [-1,1]){
    const speed=dir>0?13.15:-15.6
    const shift=(dir>0?.42:.68)*step+speed*seconds
    for(let i=0;i<count;i++){
      const along=wrap(shift+i*step)-56
      if(Math.abs(along-s)>range)continue
      const kind=(i+(dir>0?0:1))%3,van=kind===1
      active.push({s:along,d:dir*lane*2.47,speed,length:van?4.75:4.1,width:1.92,kind,shift,dir})
    }
  }
  return active
}
