import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fall,advanceFall,resolveFalls,kickNearby} from '../src/crash.js'
import {newRider} from '../src/road.js'
import {validWeather} from '../src/weather-presets.js'
import {RaceSession} from '../src/race-session.js'

test('impact falls, slides and recovers after a timed remount',()=>{
  const r={...newRider(),s:20,d:0,v:30,speed:30}
  resolveFalls([r],[{s:20,d:0,speed:10,length:4,width:2}])
  assert.equal(r.fall,2.8);assert.equal(r.v,0)
  const start=r.s
  for(let i=0;i<300;i++)advanceFall(r,1/90)
  assert.equal(r.fall,0);assert.ok(r.s>start)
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
