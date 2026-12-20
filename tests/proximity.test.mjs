import {test} from 'node:test'
import assert from 'node:assert/strict'
import {riderPositions,proximityLabel} from '../src/proximity.js'
import {RaceSession} from '../src/race-session.js'

test('map order follows the rider heading along the road, including distant riders',()=>{
  const me={s:100,d:0,dir:1}
  const ahead={s:350,d:2,name:'A'},behind={s:90,d:0,name:'B'}
  const positions=riderPositions(me,[ahead,behind,{s:120,d:0,done:true}])
  assert.deepEqual(positions.map(p=>p.gap),[-10,250])
  assert.match(proximityLabel(positions),/Ahead.*A.*250 m/)
  assert.equal(riderPositions({...me,dir:-1},[ahead])[0].gap,-250)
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
