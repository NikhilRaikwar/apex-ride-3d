import {test} from 'node:test'
import assert from 'node:assert/strict'
import {riderPositions,nearbyKickTarget,proximityLabel} from '../src/proximity.js'
import {resolveFalls,resolveBikeContacts,kickNearby} from '../src/crash.js'
import {newRider} from '../src/road.js'
import {RaceSession} from '../src/race-session.js'

test('map order follows the rider heading along the road, including distant riders',()=>{
  const me={s:100,d:0,dir:1}
  const ahead={s:350,d:2,name:'A'},behind={s:90,d:0,name:'B'}
  const positions=riderPositions(me,[ahead,behind,{s:120,d:0,done:true}])
  assert.deepEqual(positions.map(p=>p.gap),[-10,250])
  assert.match(proximityLabel(positions),/Ahead.*A.*250 m/)
  assert.equal(riderPositions({...me,dir:-1},[ahead])[0].gap,-250)
})

test('kick reach matches the mobile prompt and a parked rider can fall',()=>{
  const a={...newRider(),s:20,d:0,v:12,speed:12,kickCooldown:1}
  const b={...newRider(),s:22,d:1.6,name:'Parked'}
  assert.equal(nearbyKickTarget(a,[b]),b)
  assert.equal(nearbyKickTarget({...a,v:0},[b]),null)
  kickNearby(a,[b]);assert.ok(b.fall>0)
  assert.equal(nearbyKickTarget(a,[b]),null)
})

test('a moving rider touching a stationary rider does not cause a fall',()=>{
  const a={...newRider(),s:20,d:0,v:12,speed:12}
  const b={...newRider(),s:21,d:0,v:0,speed:0}
  resolveFalls([a,b]);resolveBikeContacts([a,b]);assert.ok(!a.fall&&!b.fall)
})

test('each multiplayer rider accelerates independently from their own controls',()=>{
  const route={id:'test',points:[[0,0,0],[0,0,-1000]]}
  const room=new RaceSession(route,['a','b','c','d'],1000)
  room.input('a',{gas:true});room.input('b',{brake:true})
  room.input('c',{gas:true});room.input('d',{})
  room.step(3000)
  const [a,b,c,d]=['a','b','c','d'].map(id=>room.state(id))
  assert.ok(a.v>10&&c.v>10);assert.equal(b.v,0);assert.equal(d.v,0)
  assert.ok(a.s>b.s&&c.s>d.s)
})
