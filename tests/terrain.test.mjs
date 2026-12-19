import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Road } from '../src/road.js'
import { corridor } from '../src/land.js'
import { profileSamples,applyProfile } from '../terrain-profile.mjs'

test('terrain triangles cannot cover a hairpin even when all vertices are outside',()=>{
  const road=new Road({points:[[0,0,0],[0,3,-100],[9,4,-115],[20,4,-100],[20,2,0]]})
  const c=corridor(road)
  assert.equal(c.intersects(-30,-50,50,-50,30,-75,6.48),true)
  assert.equal(c.intersects(100,-10,130,-10,120,-35,6.48),false)
  assert.equal(c.near({x:0,z:-50},2),true)
})

test('terrain profile selects open fields for low relief and retains sampled grades',()=>{
  const gps=[[78,23],[78.03,23.01]]
  assert.equal(profileSamples(gps).length,60)
  const route={points:[[0,0,0],[100,0,0],[200,0,0]]}
  applyProfile(route,Array.from({length:60},(_,i)=>400+Math.floor(i/3)*.3))
  assert.equal(route.terrain,'plains')
  assert.ok(route.points[2][1]>0)
  applyProfile(route,Array.from({length:60},(_,i)=>i%3===1?400:550))
  assert.equal(route.terrain,'hills')
})
