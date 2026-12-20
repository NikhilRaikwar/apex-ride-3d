// Shared dimensions for the Manali tunnel and its weather shelter.
export function tunnelSpan(road){
  const start=Math.min(820,road.length*.32)
  return {start,end:start+66,width:6.25,height:7.3}
}

export function tunnelShelter(road){
  if(road.route.id!=='manali')return ()=>false
  const {start,end,width,height}=tunnelSpan(road),segments=[]
  let previous=road.at(start)
  for(let s=start+3;s<=end;s+=3){
    const next=road.at(s),dx=next.x-previous.x,dz=next.z-previous.z
    segments.push({x:previous.x,y:previous.y,z:previous.z,dx,dy:next.y-previous.y,dz,inv:1/(dx*dx+dz*dz)})
    previous=next
  }
  const minX=Math.min(...segments.map(s=>s.x))-width-4,maxX=Math.max(...segments.map(s=>s.x))+width+4
  const minZ=Math.min(...segments.map(s=>s.z))-width-4,maxZ=Math.max(...segments.map(s=>s.z))+width+4
  return (x,y,z)=>{
    if(x<minX||x>maxX||z<minZ||z>maxZ)return false
    for(const s of segments){
      const t=((x-s.x)*s.dx+(z-s.z)*s.dz)*s.inv
      if(t<0||t>1)continue
      const lateral=Math.hypot(x-s.x-t*s.dx,z-s.z-t*s.dz)
      if(lateral>=width)continue
      const h=y-s.y-t*s.dy
      if(h>-.5&&h<height*Math.sqrt(1-(lateral/width)**2))return true
    }
    return false
  }
}
