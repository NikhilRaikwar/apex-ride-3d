import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RaceSession } from '../src/race-session.js'
import { routes } from '../src/routes.js'

test('shared race clock yields identical states regardless of update frequency',()=>{
  function run(hz){
    const race=new RaceSession(routes[0],['a','b'],1000)
    for(let t=0;t<=10000;t+=1000/hz){
      race.input('a',{gas:true,steer:0,boost:true})
      race.input('b',{gas:true,steer:0,boost:true})
      race.step(1000+t)
    }
    race.step(11000)
    return [race.state('a'),race.state('b')]
  }
  const a=run(20),b=run(144)
  for(let i=0;i<2;i++)for(const k of ['s','d','v','lean'])assert.equal(a[i][k],b[i][k])
})

test('extra boost input does not change race physics',()=>{
  const a=new RaceSession(routes[0],['a'],1000)
  const b=new RaceSession(routes[0],['a'],1000)
  for(let t=1000;t<=8000;t+=20){
    a.input('a',{gas:true,steer:0})
    b.input('a',{gas:true,steer:0,boost:true})
    a.step(t);b.step(t)
  }
  assert.deepEqual(a.state('a'),b.state('a'))
  assert.ok(!('boost' in a.state('a')))
})
