import './style.css'
import { World } from './world.js'
import { RideAudio,gear } from './audio.js'
import { newRider,turnAround } from './road.js'
import { stepRide } from './simulation.js'
import { TiltSteering } from './tilt.js'
import { routes,findRoute,findDestination,importGPX } from './routes.js'
import { Network } from './network.js'
import { RiderSnapshots } from './snapshots.js'
import {validWeather} from './weather-presets.js'
import { ClipRecorder } from './recorder.js'
import { installToolbar,bindTouch } from './controls.js'
import { Cup } from './cup.js'
import { roadNotice } from './driving.js'
import {nearbyKickTarget} from './proximity.js'
import { $,icon,el,dot,km,region,clock,toast,outline,miniMap } from './ui.js'

const panel=$('panel')
const audio=new RideAudio()
const clip=new ClipRecorder($('game'),audio,$('record'),toast)
const net=new Network(onEvent)
const paints=['#ff4827','#d6ff39','#36bafc','#f1f2ec','#b093ff']
const keys=new Set(),pointers=new Map()
const show=(id,on=true)=>$(id).hidden=!on
const text=(id,str)=>{if($(id).textContent!==str)$(id).textContent=str}
const act=(id,fn)=>$(id).onclick=fn
$('weather').onchange=()=>{if(world)world.weatherPreset=validWeather($('weather').value)}
const tilt=new TiltSteering(toast)
$('tilt').onchange=async e=>{
  e.target.checked=await tilt.enable(e.target.checked)
  show('calibrate',tilt.enabled)
}
act('calibrate',()=>{tilt.reset();toast('Hold your phone in your riding position.')})
const crew=['Arjun','Vega','Mira','Kai','Ari']
const routeList=[...routes]
let world,route=routes[0],mode='ride',color=paints[0],sound=true,playing=false,hidden=false
let riders=[],me,epoch=0,soloPause=0,lastBeep=-1,lastUI=0,lastFrame=0
let tournament=null,schedule=[],cupSelected=false
let finishShown=false
let sim={ticks:0}
let kickQueued=false
$('touch').addEventListener('pointerdown',e=>{
  if(e.target.closest('[data-control="KeyK"]'))kickQueued=true
})
const wakeTools=installToolbar(()=>playing)
const releaseTouch=bindTouch(pointers)
if(!document.fullscreenEnabled)$('fullscreen').hidden=true
let dragging=null,activeSheet=null,loadingRoute=false
const profile=()=>({color,name:$('name').value.trim()||'Rider'})
function clearControls(){keys.clear();kickQueued=false;releaseTouch();dragging=null;if(world)world.yaw=0}
function openPage(id,sticky=false){
  clearControls()
  activeSheet=id
  for(const section of panel.querySelectorAll('section'))section.hidden=section.id!==id
  panel.querySelector('.close').hidden=sticky
  if(!panel.open)panel.showModal()
  panel.scrollTop=0
}
function closePage(force=false){
  if(!force&&['lobbyPage','resultPage'].includes(activeSheet))return
  if(soloPause){epoch+=Date.now()-soloPause;soloPause=0}
  if(activeSheet==='socialPage'&&!net.me)net.leave()
  activeSheet=null
  if(panel.open)panel.close()
  wakeTools()
  clearControls()
}
panel.oncancel=e=>{e.preventDefault();closePage()}
panel.querySelector('.close').onclick=()=>closePage()
panel.onclick=e=>{if(e.target===panel)closePage()}
function setMode(which){
  cupSelected=which==='cup'
  mode=cupSelected?'race':which
  if(cupSelected&&!routes.includes(route))setRoute(routes[0])
  for(const id of ['race','ride','cup']){
    $(id).classList.toggle('selected',id===which)
    $(id).setAttribute('aria-pressed',String(id===which))
  }
  show('friends',!cupSelected);show('cupInfo',cupSelected)
  text('modeInfo',cupSelected?'Start here and earn points on all four roads.':mode==='race'?'Race to the finish against five rivals.':'Cruise at your pace. Stop and turn around anytime.')
  $('play').firstElementChild.textContent=cupSelected?'Start cup':mode==='race'?'Start race':'Start ride'
}
function setRoute(r){
  if(!r)return
  if(cupSelected&&!routes.includes(r))setMode('race')
  world.setRoute(r)
  route=r
  const [name,road]=r.id==='custom'?(r.name.includes(' · ')?r.name.split(' · '):['My road',r.name]):
    r.id==='gpx'?['GPX ride',r.name]:r.name.split(' · ')
  text('title',name)
  $('title').classList.toggle('long',name.length>9)
  text('region',region(r.id))
  text('roadName',road||'Custom road')
  $('roadName').title=r.name
  text('roadLength',km(world.road.length))
  text('location',name)
  text('credit',r.source||'© OpenStreetMap contributors · OSRM')
  clearControls()
}
function cycle(step){
  const list=cupSelected?routes:routeList
  setRoute(list[(list.indexOf(route)+list.length+step)%list.length])
}
function openRoutes(){
  $('tracks').replaceChildren()
  $('routeError').textContent=''
  for(const item of routeList){
    const b=el('button',item===route?'active':'')
    const map=el('canvas');map.width=155;map.height=108
    outline(map,item)
    const label=el('span','',item.name)
    label.append(el('small','',region(item.id)+' · '+km(item.distance)))
    const arrow=el('i');arrow.innerHTML=icon('right')
    b.append(map,label,arrow)
    b.onclick=()=>{setRoute(item);closePage()}
    $('tracks').append(b)
  }
  openPage('routePage')
}
async function custom(request){
  if(loadingRoute)return
  loadingRoute=true;text('routeError','Preparing road…')
  $('place').querySelector('button').disabled=true
  $('destinationForm').querySelector('button').disabled=true
  try{
    const found=await request()
    if(activeSheet!=='routePage')return
    routeList.splice(routes.length,1,found)
    setRoute(found);closePage();toast('Custom road ready')
  }catch(e){text('routeError',e.message)}
  finally{
    loadingRoute=false;$('place').querySelector('button').disabled=false
    $('destinationForm').querySelector('button').disabled=false
  }
}
$('destinationForm').onsubmit=e=>{e.preventDefault();custom(()=>findDestination($('destination').value.trim()))}
for(const b of document.querySelectorAll('[data-place]'))b.onclick=()=>{
  $('destination').value=b.dataset.place
  $('destinationForm').requestSubmit()
}
$('place').onsubmit=e=>{e.preventDefault();custom(()=>findRoute($('from').value,$('to').value))}
$('gpx').onchange=e=>{
  const file=e.target.files[0];if(file)custom(()=>importGPX(file))
  e.target.value=''
}
act('prev',()=>cycle(-1));act('next',()=>cycle(1))
act('routesBtn',openRoutes);act('credit',openRoutes)
act('race',()=>setMode('race'));act('ride',()=>setMode('ride'))
act('cup',()=>setMode('cup'))
for(const [i,paint] of paints.entries()){
  const b=el('button')
  b.style.setProperty('--paint',paint)
  b.setAttribute('aria-label',['Vermilion','Lime','Sky blue','Pearl white','Violet'][i])
  b.onclick=()=>{
    color=paint
    document.querySelectorAll('#swatches button').forEach(n=>n.setAttribute('aria-pressed',String(n===b)))
    if(me)me.color=paint
  }
  $('swatches').append(b)
}
$('swatches').firstElementChild.click()

function gameUI(){
  document.body.classList.toggle('riding',playing)
  for(const id of ['menu','paint','footer','shade']) show(id,!playing)
  show('top',!hidden)
  document.querySelector('#top .brand').hidden=playing
  show('help',!playing);show('pause',playing)
  show('voice',false)
  show('hud',playing&&!hidden)
  show('progress',mode==='race')
  show('reverse',mode==='ride')
  show('round',!!tournament)
  if(tournament)text('round','Round '+(tournament.round+1)+' / '+tournament.totalRounds)
  show('roadAlert',false)
  wakeTools()
}
function home(){
  finishShown=false
  clip.stop()
  closePage(true)
  playing=hidden=false
  tournament=null
  me={...newRider(),...profile(),id:'local',s:12,d:0}
  riders=[me];world.cameraId=0
  gameUI();show('countdown',false)
  audio.update(0,false,false,false)
}
function leave(){
  const online=!!net.me
  net.leave()
  if(!online)home()
}
for(const button of document.querySelectorAll('.exit'))button.onclick=leave
function start(room){
  finishShown=false
  clip.stop()
  closePage(true);clearControls()
  playing=true;hidden=false;lastBeep=-1;lastUI=0
  epoch=room?.startAt||Date.now()+(mode==='race'?3000:0)
  sim={ticks:Math.max(0,Math.floor((Date.now()-epoch)*90/1000))}
  if(cupSelected&&!room&&!tournament){
    tournament=new Cup(['You',...crew])
    const first=routes.indexOf(route)
    schedule=routes.slice(first).concat(routes.slice(0,first))
  }
  if(room){
    me={...newRider(room.players.findIndex(p=>p.id===net.me)),...room.players.find(p=>p.id===net.me)}
    if(me.state)Object.assign(me,me.state,{v:Math.abs(me.state.speed),dir:me.state.dir??(me.state.speed<0?-1:1)})
    riders=[me];syncOthers()
  }else{
    me={...newRider(mode==='race'?4:0),...profile(),id:'local'}
    riders=[me]
    const liveries=[...paints.filter(p=>p!==color),'#ffae13']
    if(mode==='race')crew.forEach((name,i)=>riders.push({...newRider(i<4?i:5),id:name,name,color:liveries[i]}))
  }
  gameUI()
  if(sound)audio.enable(true)
}
act('play',()=>start())
function finishBoard(){
  if(finishShown)return
  finishShown=true
  clip.stop()
  text('resultLabel','Race finished')
  show('personalBest',false)
  let order=net.room?net.room.results.map(r=>({...r,name:net.room.players.find(p=>p.id===r.id)?.name||'Rider'})):
    riders.filter(r=>r.done).sort((a,b)=>a.time-b.time)
  const place=order.findIndex(p=>p.id===me.id)
  text('resultTitle',place===0?'Victory':place>0?'Finished #'+(place+1):'Finished')
  text('resultTime',route.name+' · '+clock(order[place]?.time??me.time??0))
  $('results').replaceChildren()
  if(!net.room&&routes.includes(route)){
    try{
      const key='apex.best.v1.'+route.id
      const previous=Number(localStorage.getItem(key))||Infinity
      if(me.time<previous)localStorage.setItem(key,String(me.time))
      text('personalBest',(me.time<previous?'New best  ':'Personal best  ')+clock(Math.min(me.time,previous)))
      show('personalBest')
    }catch{ /* Private browsing can disable local storage. */ }
  }
  if(tournament){
    // Freeze riders still on the road in their track order when you finish.
    const ranked=order.concat(riders.filter(r=>!r.done).sort((a,b)=>b.s-a.s))
    const standings=tournament.finish(ranked.map(r=>r===me?'You':r.name))
    const rank=standings.findIndex(r=>r.name==='You')+1
    text('resultLabel',tournament.complete?'Final standings':'Cup standings · Round '+tournament.round+' of 4')
    text('resultTitle',tournament.complete?(rank===1?'Cup champion':'Cup place #'+rank):'Round place #'+(place+1))
    standings.forEach((r,i)=>{
      const row=el('div',r.name==='You'?'mine':'',(i+1)+'.  '+r.name)
      row.append(el('strong','','+'+r.last+'   ·   '+r.points+' pts'))
      $('results').append(row)
    })
    show('again')
    text('again',tournament.complete?'Race a new cup':'Next · '+schedule[tournament.round].name)
    openPage('resultPage',true)
    return
  }
  order.forEach((r,i)=>{
    const row=el('div','',(i+1)+'   '+r.name)
    row.append(el('strong','',clock(r.time)));$('results').append(row)
  })
  show('again',!net.me||net.room.host===net.me)
  text('again',net.me?'Return room to lobby':'Race again')
  openPage('resultPage',true)
}
act('again',()=>{
  if(net.me)return net.lobby()
  if(tournament){
    const n=tournament.complete?0:tournament.round
    if(tournament.complete)tournament=null
    setRoute(schedule[n])
  }
  start()
})
function settings(){
  if(panel.open)return
  $('weather').disabled=!!net.me
  clip.stop()
  if(playing&&!net.me)soloPause=Date.now()
  text('settingsTitle',playing?(net.me?'Ride controls':'Paused'):'Controls')
  text('resume',playing?'Resume':'Back')
  show('restart',playing&&!net.me)
  show('settingsVoice',!!net.me)
  $('settingsPage').querySelector('.exit').hidden=!playing
  openPage('settingsPage')
}
act('resume',()=>closePage());act('restart',()=>start())
act('pause',settings);act('help',settings)
$('quality').onchange=e=>world.setQuality(e.target.value)
act('sound',()=>{
  sound=!sound;audio.enable(sound)
  $('sound').innerHTML=icon(sound?'sound':'quiet')
  $('sound').setAttribute('aria-label','Turn game sound '+(sound?'off':'on'))
})
act('fullscreen',async()=>{
  try{
    if(document.fullscreenElement)await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  }catch{toast('Fullscreen unavailable in this browser.')}
})
act('camera',()=>world.cameraId=({0:1,1:2,2:4,4:0})[world.cameraId]??0)
act('photo',()=>{world.capture=true})
act('reverse',()=>{if(mode==='ride'&&Date.now()>=epoch){if(net.me)net.reverse();else turnAround(me)}})
function social(){
  text('hostSetup',route.name+' · '+(mode==='race'?'Race':'Free ride')+' · '+km(world.road.length))
  openPage('socialPage')
}
act('friends',social)
act('host',()=>net.create(profile(),{mode,route,weather:validWeather($('weather').value)}))
$('joinForm').onsubmit=e=>{e.preventDefault();net.join($('code').value,profile())}
act('start',()=>net.start())
act('share',async()=>{
  const url=location.origin+'/?room='+net.room.code
  try{
    await navigator.clipboard.writeText(url)
    toast(location.hostname==='localhost'||location.hostname==='127.0.0.1'?'Local invite copied. Friends need the server’s shared address.':'Invite copied')
  }catch{toast('Room '+net.room.code+' · Share this server address and code.')}
})
for(const id of ['voice','lobbyVoice','settingsVoice'])act(id,()=>net.toggleVoice())
function voiceUI(){
  const enabled=net.voiceEnabled
  for(const id of ['voice','lobbyVoice','settingsVoice']){
    $(id).classList.toggle('live',enabled)
    $(id).innerHTML=icon(enabled?'mic':'muted')+(id==='voice'?'':enabled?'Experimental voice on':'Experimental voice off')
    $(id).setAttribute('aria-pressed',String(enabled))
  }
}
function lobby(){
  const room=net.room
  const host=room.host===net.me
  text('roomID',room.code)
  text('lobbyTitle',(mode==='race'?'Race':'Free ride')+' · '+route.name)
  $('roster').replaceChildren()
  for(const p of room.players){
    const row=el('div')
    row.append(dot(p.color),el('span','',p.name+(p.id===net.me?' (you)':'')),el('strong','',!p.connected?'Offline':p.id===room.host?'Host':''))
    if(p.id!==net.me&&p.voice){
      const b=el('button')
      const muted=net.muted.has(p.id)
      b.innerHTML=icon(muted?'quiet':'sound')
      b.title=muted?'Unmute rider':'Mute rider'
      b.onclick=()=>{net.setMuted(p.id,!muted);lobby()}
      row.append(b)
    }
    $('roster').append(row)
  }
  show('start',host)
  text('roomHint',host?'Share the room code.':'Waiting for the host to start…')
  voiceUI()
  if(activeSheet!=='lobbyPage')openPage('lobbyPage',true)
}
function syncOthers(){
  const room=net.room
  if(!room)return
  const others=[]
  room.players.forEach((p,i)=>{
    if(p.id===net.me||!p.connected)return
    let old=riders.find(r=>r.id===p.id)
    const q=old||{...newRider(i),...p,...p.state}
    Object.assign(q,{id:p.id,name:p.name,color:p.color})
    if(p.state)receiveRider(q,p.state)
    q.done=room.results.some(r=>r.id===q.id)
    others.push(q)
  })
  riders=[me,...others]
}
function receiveRider(q,state){
  q.target=state
  q.snapshots??=new RiderSnapshots()
  q.snapshots.push(state,performance.now())
}
function onEvent(e){
  if(e.type==='voice'){voiceUI();if(e.message)toast(e.message);return}
  if(e.type==='error'){toast(e.message);return}
  if(e.type==='left'){home();if(e.message)toast(e.message);return}
  if(e.type==='raceFrame'){
    for(const {id,state} of e.states){
      const q=riders.find(r=>r.id===id)
      if(q&&state)receiveRider(q,state)
    }
    return
  }
  if(e.type==='state'){
    const q=riders.find(r=>r.id===e.id)
    if(q)receiveRider(q,e.state)
    return
  }
  if(e.type!=='room')return
  const room=e.room
  if(room.settings?.weather){
    world.weatherPreset=validWeather(room.settings.weather)
    $('weather').value=world.weatherPreset
  }
  if(room.phase==='lobby'){
    if(playing||activeSheet!=='lobbyPage'){
      setMode(room.settings.mode)
      const r=room.settings.route
      setRoute(routeList.find(v=>JSON.stringify(v.points)===JSON.stringify(r.points))||r)
      home()
    }
    lobby()
  }else{
    if(!playing)start(room)
    syncOthers()
    if(room.results.some(p=>p.id===me.id)){
      me.done=true
      finishBoard()
    }
  }
}
voiceUI()
function pressed(...codes){
  return codes.some(k=>keys.has(k)||Array.from(pointers.values()).includes(k))
}
function controls(){
  const brake=pressed('KeyS','ArrowDown')
  return {gas:!brake&&(pressed('KeyW','ArrowUp')||($('autoGas').checked&&!panel.open)),brake,kick:kickQueued||pressed('KeyK'),snow:world?.weatherPreset==='snow',
    steer:(Number(pressed('KeyD','ArrowRight'))-Number(pressed('KeyA','ArrowLeft')))||(tilt.enabled?tilt.value:0)}
}
window.addEventListener('keydown',e=>{
  if(panel.open||!world?.road||e.metaKey||e.ctrlKey||e.altKey)return
  if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code))e.preventDefault()
  keys.add(e.code)
  if(e.code==='KeyK'&&!e.repeat)kickQueued=true
  if(e.repeat)return
  if(e.code==='KeyF')$('fullscreen').click()
  if(e.code==='KeyM')$('sound').click()
  if(!playing){
    if(e.code==='ArrowLeft')cycle(-1)
    if(e.code==='ArrowRight')cycle(1)
    if(e.code==='Enter'&&document.activeElement.tagName!=='BUTTON')start()
    return
  }
  if(e.code==='KeyC')$('camera').click()
  if(e.code==='KeyP')$('photo').click()
  if(e.code==='KeyR')clip.toggle()
  if(e.code==='KeyU'&&mode==='ride')$('reverse').click()
  if(e.code==='KeyH'){hidden=!hidden;gameUI()}
  if(e.code==='Escape'){e.preventDefault();settings()}
})
window.addEventListener('keyup',e=>keys.delete(e.code))
window.addEventListener('blur',clearControls)
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&playing&&!net.me&&!panel.open)settings()
})
$('game').onpointerdown=e=>{
  if(playing){
    if(hidden){hidden=false;gameUI()}
    dragging=e.clientX;e.target.setPointerCapture(e.pointerId)
  }
}
$('game').onpointermove=e=>{if(dragging!=null)world.yaw=(dragging-e.clientX)*.008}
$('game').onlostpointercapture=()=>dragging=null

function hud(elapsed,time){
  const sorted=[...riders].sort((a,b)=>(b.target?.s??b.s)-(a.target?.s??a.s))
  text('status',mode==='race'?'Position '+(sorted.indexOf(me)+1)+' / '+riders.length:'Free ride')
  text('raceTime',clock(elapsed))
  text('dist',km(mode==='ride'&&me.dir<0?me.s:world.road.length-me.s)+(mode==='ride'?' to route end':' left'))
  text('speed',Math.round(me.v*3.6)+'')
  text('gear',me.v<.2?'N':String(gear(me.v)))
  text('draft',me.fall?'REMOUNTING':mode==='ride'?(me.gravel?'OFF ROAD':''): '')
  const hint=mode==='ride'?'':roadNotice(me,world.road)
  show('roadAlert',!!hint)
  if(hint)text('roadAlert',hint)
  document.querySelector('#progress>div').style.width=me.s/world.road.length*100+'%'
  show('tip',elapsed<6000)
  if(time-lastUI>110){
    lastUI=time;miniMap(world.road,riders)
    const list=$('leaderboard')
    list.replaceChildren()
    for(const [i,p] of sorted.entries()){
      if(mode==='ride'&&riders.length===1)break
      const row=el('div',p===me?'me':'')
      row.append(dot(p.color),el('span','',(mode==='race'?(i+1)+'. ':'')+(p===me?'You':p.name)))
      list.append(row)
    }
  }
}
function tick(time){
  const dt=Math.min(.20,Math.max(0,(time-lastFrame)/1000))
  lastFrame=time
  const c=controls()
  const elapsed=(soloPause||Date.now())-epoch
  const rolling=playing&&!soloPause&&elapsed>=0&&!me.done
  const cars=world.roadTraffic(me.s,playing?Math.max(0,elapsed/1000):null)
  if(playing){
    const count=Math.max(0,Math.ceil(-elapsed/1000))
    const announce=mode==='race'||!!net.me
    show('countdown',announce&&elapsed<740&&!me.done)
    if(announce&&count!==lastBeep&&elapsed<740){
      text('countdown',count?String(count):'GO!')
      if(sound)audio.beep(!count)
      lastBeep=count
    }
    if(rolling&&net.me){
      if(net.input({...c,steerAssist:mode==='ride'&&$('steerAssist').checked,
        brakeAssist:mode==='ride'&&$('brakeAssist').checked}))kickQueued=false
      // Race positions come from the room simulation.
      if(me.target){
        const target=me.target
        const pose=me.snapshots?.sample(performance.now())||target
        for(const key of ['s','d','speed','lean'])me[key]=pose[key]
        for(const key of ['v','dir','skidding','gravel','time','bump','fall','fallSide','crashSpeed','kickCooldown','kickSide'])
          me[key]=pose[key]??0
        if(target.done&&!me.done){me.done=true;audio.finish()}
      }
    }else if(rolling){
      const others=riders.slice(1)
      const previousTick=sim.ticks
      stepRide(sim,elapsed,me,world.road,c,others,mode==='ride',!!net.me,cars,undefined,
        {steer:$('steerAssist').checked,brake:$('brakeAssist').checked},true)
      if(sim.ticks!==previousTick)kickQueued=false
      if(net.me)net.sendState(me)
      if(me.done){
        audio.finish()
        if(net.me)net.finish()
        else finishBoard()
      }
    }
    if(net.me)for(const q of riders.slice(1)){
      const pose=q.snapshots?.sample(performance.now())
      if(!pose)continue
      for(const key of ['s','d','speed','lean'])q[key]=pose[key]
      q.fall=pose.fall||0;q.fallSide=pose.fallSide||1
      q.crashSpeed=pose.crashSpeed||0
      q.kickCooldown=pose.kickCooldown||0
      q.kickSide=pose.kickSide||1
      q.dir=pose.dir??(pose.speed<0?-1:1)
    }
    const kickButton=$('mobileKick')
    const near=rolling&&!!nearbyKickTarget(me,riders.slice(1))
    kickButton.hidden=!near
    kickButton.disabled=!!me.kickCooldown
    if(!hidden)hud(elapsed,time)
  }
  if(dragging==null)world.yaw*=Math.exp(-7*dt)
  const distance=world.land.falls?Math.min(...world.land.falls.map(s=>Math.abs(me.s-s))):
    Math.abs((me.s+234)%560-280)
  const water=world.land.falls?Math.max(.12,1-distance/75):
    !['big-sur','misaka'].includes(route.id)&&distance<27?.92:.22
  audio.update(me.v,c.gas,c.brake,rolling,water)
  world.draw(riders,!playing,dt,c.brake,pressed('Space'),hidden)
  requestAnimationFrame(tick)
}

async function init(){
  world=new World($('game'))
  $('quality').value=world.quality
  await world.init(route)
  setMode(mode);setRoute(route);home()
  tick(performance.now());show('loading',false)
  const invite=new URLSearchParams(location.search).get('room')
  if(invite){$('code').value=invite.slice(0,5);social()}
}
init().catch(err=>{
  console.error(err)
  $('loading').querySelector('p').textContent='Could not start 3D. Check WebGL 2 and reload. '+err.message
})
