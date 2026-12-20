import {test} from 'node:test'
import assert from 'node:assert/strict'
import {followTraffic} from '../src/driving.js'
import {newRider} from '../src/road.js'
import {RiderSnapshots} from '../src/snapshots.js'
import {trafficAt} from '../src/traffic-state.js'
import {resolveCarContacts} from '../src/collision.js'

test('manual traffic does not steer or brake before impact',()=>{
  const p={...newRider(),s:30,d:0,v:35,speed:35}
  const car={s:40,d:0,speed:12,length:4,width:1.9}
  followTraffic(p,[car],{steer:0},1/90)
  assert.equal(p.v,35);assert.equal(p.d,0)
  car.s=31
  followTraffic(p,[car],{steer:0},1/90)
  resolveCarContacts([p],[car])
  assert.ok(p.v<35);assert.equal(p.bump,1)
})
test('traffic assists are independent and manual steering takes priority',()=>{
  const p={...newRider(),s:30,d:0,v:35,speed:35}
  const ahead={s:40,d:0,speed:12,length:4,width:1.9}
  followTraffic(p,[ahead],{},1/90,{brake:true})
  assert.ok(p.v<35);assert.equal(p.d,0)
  const oncoming={...ahead,s:38,speed:-12}
  followTraffic(p,[oncoming],{steer:1},1/90,{steer:true})
  assert.equal(p.d,0)
  followTraffic(p,[oncoming],{steer:0},1/90,{steer:true})
  assert.notEqual(p.d,0)
})
test('remote poses interpolate and cap extrapolation',()=>{
  const b=new RiderSnapshots(),state={s:10,d:0,speed:20,lean:0,yaw:.2,dir:1}
  b.push(state,100);b.push({...state,s:12,d:2,yaw:.6},200)
  assert.equal(b.sample(240).s,11)
  assert.equal(b.sample(240).yaw,.4)
  assert.equal(b.sample(1000).s,14)
  b.push({...state,s:13,done:true},1100)
  assert.equal(b.sample(1500).s,13)
})
test('traffic positions use the shared clock and include both directions',()=>{
  const road={length:4000,route:{id:'manali'}}
  const a=trafficAt(road,200,12),b=trafficAt(road,200,12)
  assert.deepEqual(a,b)
  assert.ok(a.some(c=>c.speed>0)&&a.some(c=>c.speed<0))
  assert.notDeepEqual(a,trafficAt(road,200,13))
})
