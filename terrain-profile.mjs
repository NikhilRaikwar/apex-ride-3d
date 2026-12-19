// Sample the road and both sides to choose a local landscape and road grade.
export function profileSamples(gps,count=20){
  const lengths=[0]
  for(let i=1;i<gps.length;i++){
    const a=gps[i-1],b=gps[i]
    lengths.push(lengths.at(-1)+Math.hypot((b[0]-a[0])*Math.cos(a[1]*Math.PI/180),b[1]-a[1]))
  }
  const total=lengths.at(-1), samples=[]
  let j=1
  for(let i=0;i<count;i++){
    const t=i/(count-1),d=t*total
    while(j<gps.length-1&&lengths[j]<d)j++
    const u=(d-lengths[j-1])/(lengths[j]-lengths[j-1]||1)
    const a=gps[j-1],b=gps[j],lon=a[0]+(b[0]-a[0])*u,lat=a[1]+(b[1]-a[1])*u
    const dx=(b[0]-a[0])*Math.cos(lat*Math.PI/180),dy=b[1]-a[1],len=Math.hypot(dx,dy)||1
    for(const side of [-1,0,1]){
      samples.push([lon-side*dy/len*.0054/Math.cos(lat*Math.PI/180),lat+side*dx/len*.0054])
    }
  }
  return samples
}

export function applyProfile(route,elevation){
  if(!Array.isArray(elevation)||elevation.length!==60||!elevation.every(Number.isFinite))return route
  const relief=[]
  for(let i=0;i<60;i+=3)relief.push(Math.max(...elevation.slice(i,i+3))-Math.min(...elevation.slice(i,i+3)))
  relief.sort((a,b)=>a-b)
  route.terrain=relief[14]<85?'plains':'hills'
  const heights=Array.from({length:20},(_,i)=>elevation[i*3+1])
  const base=heights[0]
  const points=route.points,dist=[0]
  for(let i=1;i<points.length;i++)dist.push(dist.at(-1)+Math.hypot(points[i][0]-points[i-1][0],points[i][2]-points[i-1][2]))
  for(let i=0;i<points.length;i++){
    const x=dist[i]/dist.at(-1)*19,j=Math.min(18,Math.floor(x)),f=x-j
    const y=heights[j]*(1-f)+heights[j+1]*f-base
    const maxRise=i? (dist[i]-dist[i-1])*.15:0
    points[i][1]=i?Math.round(Math.max(points[i-1][1]-maxRise,Math.min(points[i-1][1]+maxRise,y))*100)/100:0
  }
  route.distance=points.slice(1).reduce((sum,p,i)=>sum+Math.hypot(...p.map((v,k)=>v-points[i][k])),0)
  route.source='© OpenStreetMap · OSRM · Copernicus DEM via Open-Meteo'
  return route
}

export async function enrichTerrain(route,gps){
  try{
    const samples=profileSamples(gps)
    const params=new URLSearchParams({longitude:samples.map(p=>p[0].toFixed(5)).join(','),latitude:samples.map(p=>p[1].toFixed(5)).join(',')})
    const response=await fetch('https://api.open-meteo.com/v1/elevation?'+params,{signal:AbortSignal.timeout(5000)})
    if(response.ok)applyProfile(route,(await response.json()).elevation)
  }catch{ /* The road remains playable when elevation is unavailable. */ }
  return route
}
