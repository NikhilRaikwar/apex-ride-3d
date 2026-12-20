import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fall,advanceFall,resolveFalls,resolveBikeContacts,kickNearby,crashPose,CRASH_DURATION} from '../src/crash.js'
import {newRider,Road,advance,LIMIT} from '../src/road.js'
import {validWeather} from '../src/weather-presets.js'
import {RaceSession} from '../src/race-session.js'

test('impact falls, slides and recovers after a timed remount',()=>{
  const r={...newRider(),s:20,d:0,v:30,speed:30}
  resolveFalls([r],[{s:20,d:0,speed:10,length:4,width:2}])
  assert.equal(r.fall,CRASH_DURATION);assert.ok(r.v>0&&r.v<30)
  const start=r.s
  for(let i=0;i<400;i++)advanceFall(r,1/90)
  assert.equal(r.fall,0);assert.ok(r.s>start)
})

test('a fast sideways rail impact falls, and a finished race stays at the line',()=>{
  const road=new Road({id:'test',points:[[0,0,0],[0,0,-100]]})
  const r={...newRider(),s:30,d:LIMIT-.001,v:30,speed:30,side:4}
  advance(r,road,{gas:true,steer:1},1/90)
  assert.ok(r.fall>0)
  const finished={...newRider(),s:road.length-.01,v:10,speed:10}
  advance(finished,road,{gas:true},1/90)
  assert.ok(finished.done);assert.equal(finished.s,road.length)
  const end=finished.s
  advance(finished,road,{gas:true},1/90)
  assert.equal(finished.s,end)
})

test('crash poses separate the rider and bike, then return to the seat',()=>{
  const initial=crashPose(CRASH_DURATION,30),air=crashPose(CRASH_DURATION-.4,30)
  const slide=crashPose(CRASH_DURATION-1.5,30),end=crashPose(0,30)
  assert.equal(Math.abs(initial.bikeRoll),0)
  assert.ok(air.riderY>initial.riderY)
  assert.ok(Math.abs(slide.bikeRoll)>1&&slide.riderY<.4&&slide.riderX>0)
  assert.equal(Math.abs(end.bikeRoll),0);assert.equal(end.riderY,.91)
})

test('crash slides stay on the course',()=>{
  const r={...newRider(),s:99,v:35,speed:35}
  fall(r,1);advanceFall(r,.5,100)
  assert.equal(r.s,100)
})

test('bike contact separates riders without a fall',()=>{
  const a={...newRider(),s:20,d:0,v:12,speed:12}
  const b={...newRider(),s:21,d:0,v:0,speed:0}
  resolveFalls([a,b]);resolveBikeContacts([a,b])
  assert.ok(!a.fall&&!b.fall);assert.ok(Math.abs(a.d-b.d)>.8)
  assert.equal(a.v,12);assert.equal(b.v,0)
})
test('nearby kick requires a cooldown and only affects a nearby rider',()=>{
  const a={...newRider(),s:10,d:0,v:20,kickCooldown:1}
  const b={...newRider(),s:10.5,d:1,v:20}
  kickNearby(a,[b]);assert.ok(b.fall>0);assert.ok(!a.fall)
  const far={...newRider(),s:100}
  kickNearby(a,[far]);assert.ok(!far.fall)
})
test('weather falls back to automatic for unknown presets',()=>{
  assert.equal(validWeather('snow'),'snow')
  assert.equal(validWeather('unknown'),'auto')
})
test('free ride joins and reverses on the shared clock',()=>{
  const route={id:'test',points:[[0,0,0],[0,0,-500]]}
  const room=new RaceSession(route,['a'],1000,'ride','snow')
  room.input('a',{gas:true});room.step(2000)
  room.join('b');assert.equal(room.state('b').s,room.state('a').s)
  room.reverse('a');assert.equal(room.state('a').dir,-1)
  assert.equal(room.weather,'snow')
})
