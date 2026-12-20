import {test} from 'node:test'
import assert from 'node:assert/strict'
import {newRider} from '../src/road.js'
import {resolveBikeContacts,resolveCarContacts} from '../src/collision.js'

test('car contact slows the rider and gives a bump without a fall',()=>{
  const rider={...newRider(),s:20,d:0,v:35,speed:35}
  const car={s:20,d:0,speed:12,length:4,width:1.9}
  resolveCarContacts([rider],[car])
  assert.ok(rider.v<35)
  assert.equal(rider.bump,1)
  assert.equal(rider.hit,.62)
  assert.equal('fall' in rider,false)
})

test('bike contact separates riders and slows the faster rider without a fall',()=>{
  const faster={...newRider(),s:20,d:0,v:24,speed:24}
  const slower={...newRider(1),s:21,d:.4,v:15,speed:15}
  resolveBikeContacts([faster,slower],100)
  assert.ok(faster.v<24)
  assert.notEqual(faster.d,slower.d)
  assert.ok(faster.bump>0&&slower.bump>0)
  assert.equal('fall' in faster,false)
  assert.equal('fall' in slower,false)
})
