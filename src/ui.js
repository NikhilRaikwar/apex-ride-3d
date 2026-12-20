import {riderPositions,proximityLabel} from './proximity.js'

const paths={
  trophy:'M6 3h12v6a6 6 0 0 1-12 0ZM6 5H2v2a5 5 0 0 0 5 5M18 5h4v2a5 5 0 0 1-5 5M12 15v5M7 21h10',
  pin:'M19 10c0 6-7 12-7 12S5 16 5 10a7 7 0 1 1 14 0Z M14.4 10a2.4 2.4 0 1 1-4.8 0 2.4 2.4 0 1 1 4.8 0',
  flag:'M4 22V4l6-2 6 2 5-2v12l-5 2-6-2-6 2 M10 2v12m6-10v12M4 10l6-2 6 2 5-2',
  mountain:'M2 20 9 5l5 9 4-6 5 12Z M6 12l3 1 2-3',
  sound:'M3 9h4l5-4v14l-5-4H3Z M16 8q4 4 0 8 M19 5q7 7 0 14',
  quiet:'M3 9h4l5-4v14l-5-4H3Z M16 10l5 5m0-5-5 5',
  expand:'M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6',
  settings:'M4 6h5m4 0h7M4 12h10m4 0h2M4 18h2m4 0h10 M9 4h4v4H9zM14 10h4v4h-4zM6 16h4v4H6z',
  left:'M14 5l-7 7 7 7',right:'M9 5l7 7-7 7',arrow:'M3 12h18m-8-8 8 8-8 8',
  close:'M5 5l14 14M5 19 19 5',pause:'M8 5v14m8-14v14',
  map:'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2Z M9 3v16m6-14v16',
  camera:'M2 7h5l2-3h6l2 3h5v13H2ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  aperture:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20ZM7 4l9 12M17 4l-7 13M22 12H8M17 21 8 9M7 21l7-13M2 12h14',
  uturn:'M19 20v-9a7 7 0 0 0-14 0v6m-4-4 4 4 4-4',
  users:'M12 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M1 20q1-6 7-6t7 6M16 5a3 3 0 0 1 0 6M17 14q5 0 6 6',
  link:'M10 13a5 5 0 0 1 1-6l3-3a5 5 0 1 1 7 7l-2 2 M14 11a5 5 0 0 1-1 6l-3 3a5 5 0 1 1-7-7l2-2',
  mic:'M9 5a3 3 0 1 1 6 0v6a3 3 0 0 1-6 0ZM5 11a7 7 0 1 0 14 0M12 18v4',
  muted:'M10 3a3 3 0 0 1 5 2v5M9 9v2a3 3 0 0 0 4 3M5 11a7 7 0 0 0 12 5M19 11v1M12 18v4M3 3l18 18'
}
export const icon=key=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[key]+'"/></svg>'
document.querySelectorAll('[data-icon]').forEach(i=>i.innerHTML=icon(i.dataset.icon))

export const $=id=>document.getElementById(id)
export const clock=ms=>{
  const sec=Math.max(0,ms)/1000
  return String(Math.floor(sec/60)).padStart(2,'0')+':'+String(Math.floor(sec%60)).padStart(2,'0')+'.'+String(Math.floor(sec*100)%100).padStart(2,'0')
}
export const km=m=>(m/1000).toFixed(2)+' km'
export const region=id=>({manali:'Himachal Pradesh, India',shimla:'Himachal Pradesh, India','big-sur':'California, USA',misaka:'Yamanashi, Japan',gpx:'GPX route'}[id]||'Custom ride')
export const el=(type,name,txt)=>{const v=document.createElement(type);if(name)v.className=name;if(txt)v.textContent=txt;return v}
export function dot(color){let d=el('i','dot');d.style.setProperty('--paint',color);return d}
let noticeTimer
export function toast(text){
  clearTimeout(noticeTimer)
  const t=$('toast')
  if($('panel').open)$('panel').append(t)
  else document.body.append(t)
  t.textContent=text;t.hidden=false
  noticeTimer=setTimeout(()=>t.hidden=true,4200)
}
export function outline(canvas,route){
  const c=canvas.getContext('2d')
  const pts=route.points,x=pts.map(p=>p[0]),z=pts.map(p=>p[2])
  const minX=Math.min(...x),minZ=Math.min(...z)
  const w=Math.max(...x)-minX,h=Math.max(...z)-minZ
  const k=Math.min((canvas.width-24)/(w||1),(canvas.height-24)/(h||1))
  c.lineWidth=5;c.strokeStyle='#d6ff39';c.lineCap='round'
  c.beginPath()
  pts.forEach(([a,,b])=>c.lineTo((a-minX-w*.5)*k+canvas.width*.5,(b-minZ-h*.5)*k+canvas.height*.5))
  c.stroke()
}
export function miniMap(road,bikes){
  const c=$('map').getContext('2d'),me=bikes[0],{p,r,f}=road.frame(me.s)
    const dir=me.dir
  c.clearRect(0,0,414,414)
  c.save();c.translate(207,207)
  c.fillStyle='#061319bc';c.strokeStyle='#f3fdff66';c.lineWidth=2
  c.beginPath();c.arc(0,0,201,0,Math.PI*2);c.fill();c.stroke();c.clip()
  c.translate(0,66)
  function project(v){
    v.sub(p)
      return [v.dot(r)*dir*1.47,-v.dot(f)*dir*1.47]
  }
  c.lineJoin='round';c.lineCap='round'
  c.beginPath()
  for(let s=Math.max(0,me.s-360);s<Math.min(road.length,me.s+360);s+=5)c.lineTo(...project(road.at(s)))
  c.strokeStyle='#748089';c.lineWidth=24;c.stroke()
  c.strokeStyle='#f9fbfe';c.lineWidth=12;c.stroke()
  const positions=riderPositions(me,bikes.slice(1))
  for(const {rider:q,gap} of positions){
    let [x,y]=project(road.at(q.s,q.d))
    let angle
    // Keep distant riders on the rim even when the route bends out of view.
    if(Math.hypot(x,y+66)>175||Math.abs(gap)>115){
      x=Math.max(-85,Math.min(85,(q.d-me.d)*8))
      y=-66-(gap>=0?1:-1)*Math.sqrt(175**2-x*x)
      angle=gap>=0?0:Math.PI
    }else{
      const ahead=project(road.at(q.s+(q.dir||1)*2,q.d))
      angle=Math.atan2(ahead[0]-x,-(ahead[1]-y))
    }
    c.save();c.translate(x,y);c.rotate(angle)
    c.fillStyle=q.color;c.lineWidth=3;c.strokeStyle='#182027'
    c.beginPath();c.moveTo(0,-12);c.lineTo(-8,8);c.lineTo(0,4);c.lineTo(8,8);c.closePath()
    c.fill();c.stroke();c.restore()
  }
  c.beginPath();c.moveTo(0,-29);c.lineTo(-18,19);c.lineTo(0,12);c.lineTo(18,19);c.closePath()
  c.fillStyle='#d6ff39';c.fill();c.strokeStyle='#0c161a';c.lineWidth=4;c.stroke()
  c.restore()
  const label=$('riderProximity'),message=proximityLabel(positions)
  label.hidden=!message
  if(label.textContent!==message)label.textContent=message
}
