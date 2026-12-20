import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Road} from '../src/road.js'
import {tunnelSpan,tunnelShelter} from '../src/tunnel.js'

test('rain is sheltered inside the tunnel and remains outside its portals',()=>{
  const road=new Road({id:'manali',points:[[0,0,0],[0,0,-1000]]})
  const {start,end}=tunnelSpan(road),sheltered=tunnelShelter(road)
  const inside=road.at((start+end)/2,2),outside=road.at(start-5,0),above=road.at((start+end)/2,0)
  assert.equal(sheltered(inside.x,inside.y+2,inside.z),true)
  assert.equal(sheltered(outside.x,outside.y+2,outside.z),false)
  assert.equal(sheltered(above.x,above.y+10,above.z),false)
})

test('routes without a tunnel do not block weather',()=>{
  const road=new Road({id:'test',points:[[0,0,0],[0,0,-1000]]})
  assert.equal(tunnelShelter(road)(0,2,-350),false)
})
