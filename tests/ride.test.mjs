import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Road, LIMIT, newRider, turnAround, advance, pilot } from '../src/road.js'
import { routes } from '../src/routes.js'

const straight = new Road({ points: [[0,0,0], [0,0,-250], [0,0,-500]] })
const dt = 1 / 90
const gas = { gas: true, steer: 0, brake: false, boost: false }

test('every built-in course can be finished by a human-controlled bike and a rival', () => {
  for (const route of routes) {
    const road = new Road(route)
    const rider = newRider(4), rival = newRider(0)
    for (let i = 0; i < 300 / dt && !(rider.done && rival.done); i++) {
      const steer = Math.max(-1, Math.min(1, -rider.d * .75))
      advance(rider, road, { ...gas, steer }, dt, [rival])
      pilot(rival, 0, road, dt)
      assert.ok(Math.abs(rider.d) <= LIMIT)
    }
    assert.ok(rider.done && rival.done, route.id)
    assert.equal(rider.s, road.length)
    assert.equal(rider.speed, 0)
    const {f,r} = road.frame(road.length / 2)
    assert.ok(Math.abs(f.dot(r)) < 1e-6)
  }
})

test('road rides stop at the ends and turn only when requested', () => {
  const rider={...newRider(),s:straight.length-.01,v:20}
  advance(rider,straight,gas,dt,[],true)
  assert.equal(rider.dir,1)
  assert.equal(rider.v,0)
  advance(rider,straight,gas,dt,[],true)
  assert.equal(rider.speed,0)
  turnAround(rider)
  advance(rider,straight,gas,dt,[],true)
  assert.ok(rider.speed<0)
  turnAround(rider)
  assert.equal(rider.dir,1)
  assert.equal(rider.v,0)
})

test('races stay finished at the route end instead of turning back into another lap',()=>{
  const rider={...newRider(),s:straight.length-.02,v:30}
  advance(rider,straight,gas,dt)
  assert.equal(rider.done,true)
  assert.equal(rider.dir,1)
  assert.equal(rider.s,straight.length)
  assert.equal(rider.speed,0)
  turnAround(rider)
  assert.equal(rider.dir,1)
  for(let i=0;i<90;i++)advance(rider,straight,gas,dt)
  assert.equal(rider.done,true)
  assert.equal(rider.dir,1)
  assert.equal(rider.s,straight.length)
})

test('manual steering changes heading while throttle alone does not',()=>{
  const rider={...newRider(),v:25}
  const startD=rider.d
  for(let i=0;i<30;i++)advance(rider,straight,{...gas,gas:false,steer:1},dt)
  assert.ok(rider.yaw>0)
  assert.ok(rider.d>startD)
})

test('braking overrides throttle and boost inputs have no effect', () => {
  const rider = { ...newRider(), v: 24 }
  const plain={...rider}
  advance(rider,straight,{...gas,boost:true},dt)
  advance(plain,straight,gas,dt)
  assert.deepEqual(rider,plain)
  const speed=rider.v
  advance(rider, straight, { ...gas, boost: true, brake: true }, dt)
  assert.ok(rider.v<speed)
})

test('a rear-end collision slows a racer, but friends can pass through in free ride', () => {
  const racer = { ...newRider(), v: 24 }
  const tourist = { ...racer }
  const other = { ...racer, s: racer.s + 1 }
  advance(racer, straight, gas, dt, [other])
  advance(tourist, straight, gas, dt, [other], true)
  assert.ok(racer.bump > 0 && racer.v < tourist.v)
  assert.equal(tourist.bump, 0)
})

test('wheel-to-wheel riders stay separated during a bump cooldown', () => {
  const rider = { ...newRider(), v: 26, d: .09, hit: .3 }
  const rival = { ...newRider(), d: 0 }
  for (let i = 0; i < 20; i++) {
    rival.s = rider.s
    advance(rider, straight, { ...gas, steer: -1 }, dt, [rival])
    assert.ok(rider.d - rival.d >= 1)
  }
})

test('grade affects acceleration in either direction and braking wins over full throttle', () => {
  const hill = new Road({ points: [[0,0,0], [0,25,-250], [0,50,-500]] })
  const uphill = { ...newRider(), s: 225, v: 22 }
  const level = { ...uphill }, downhill = { ...uphill, dir: -1 }
  const braking = { ...downhill }, brakingOnly = { ...braking }
  for (let i = 0; i < 90; i++) {
    advance(uphill, hill, gas, dt)
    advance(level, straight, gas, dt)
    advance(downhill, hill, gas, dt)
    advance(braking, hill, { ...gas, brake: true, boost: true }, dt)
    advance(brakingOnly, hill, { ...gas, gas: false, brake: true }, dt)
  }
  assert.ok(uphill.v < level.v && level.v < downhill.v)
  assert.ok(braking.v < 10)
  assert.equal(braking.v, brakingOnly.v)
})

test('higher-speed steering near a sharp bend exceeds grip sooner', () => {
  const turn = new Road({ points: [[0,0,0], [0,0,-90], [60,0,-150]] })
  const fast = { ...newRider(), v: 50, s: 30, d: 0 }
  const slow = { ...fast, v: 18 }
  fast.s=slow.s=90
  advance(fast, turn, { ...gas, steer: 1 }, dt)
  advance(slow, turn, { ...gas, steer: 1 }, dt)
  assert.ok(fast.skidding && !slow.skidding)
  assert.ok(Math.abs(fast.side)>Math.abs(slow.side))
})

test('throttle alone does not automatically steer the bike around a bend',()=>{
  const turn=new Road({points:[[0,0,0],[0,0,-100],[80,0,-190],[160,0,-280]]})
  const rider={...newRider(),s:70,v:35}
  for(let i=0;i<90;i++)advance(rider,turn,{...gas,gas:false},dt)
  assert.ok(Math.abs(rider.d)>.5)
})

test('a rider squeezed against either barrier falls behind without jumping across a rival', () => {
  for (const sign of [-1, 1]) {
    const rider = { ...newRider(), v: 34, d: sign * (LIMIT - .05) }
    const rival = { ...newRider(), s: rider.s + 2.25, d: sign * (LIMIT - .25) }
    const before = rider.d
    advance(rider, straight, gas, dt, [rival])
    assert.ok(Math.abs(rider.d - before) < .1)
    assert.ok(rider.s < rival.s && rider.bump > 0)
    assert.ok(Math.hypot((rider.s - rival.s) / 2.2, (rider.d - rival.d) / 1.04) >= .999)
  }
})

test('a faster rival glances past a stationary bike instead of pushing it along the road', () => {
  const rider = { ...newRider(), s: 50 }
  const rival = { ...newRider(), s: 44 }
  for (let i = 0; i < 90; i++) {
    rival.s += 35 * dt
    advance(rider, straight, { ...gas, gas: false }, dt, [rival])
    assert.ok(Math.hypot((rider.s - rival.s) / 2.2, (rider.d - rival.d) / 1.04) >= .999)
  }
  assert.ok(rider.s < 60 && rider.v === 0)
})

test('steering through bends can beat the pack on each route, while throttle-only drifts off course', () => {
  for (const route of routes) {
    const road = new Road(route)
    const rider = newRider(4), passive = newRider(4)
    const bots = [0,1,2,3,5].map(newRider)
    for (let i = 0; i < 300 / dt && !rider.done; i++) {
      bots.forEach((bot, j) => pilot(bot, j, road, dt))
      const maxRate=Math.min(.9,rider.v*.024)
      const routeRate=road.bend(rider.s+rider.dir*3)*rider.dir*rider.v*Math.cos(rider.yaw||0)
      const targetYaw=Math.max(-.35,Math.min(.35,-rider.d*.12))
      const correction=(targetYaw-(rider.yaw||0))*1.4
      const steer=maxRate?(routeRate+correction)/maxRate:0
      advance(rider, road, { ...gas, steer }, dt, bots)
      advance(passive, road, gas, dt, bots)
    }
    assert.ok(rider.done && !passive.done, route.id)
  }
})
