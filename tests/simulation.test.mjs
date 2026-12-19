import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newRider, Road } from '../src/road.js'
import { routes } from '../src/routes.js'
import { stepRide } from '../src/simulation.js'

const gas = { gas: true, steer: 0 }
const road = new Road(routes[0])
const straight = new Road({ points: [[0,0,0], [0,0,-1500], [0,0,-3000]] })
const rates = [10,20,30,60,144]

function race(fps, drops = false) {
  const sim = { ticks: 0 }, me = newRider(4), pack = [0,1,2,3,5].map(newRider)
  for (let frame = 1; frame <= 200 * fps && !me.done; frame++) {
    if (drops && frame % (fps * 2) > fps / 2) continue
    stepRide(sim, frame * 1000 / fps, me, road, gas, pack)
  }
  assert.ok(me.done && me.time > 0)
  assert.ok(pack.some(bot => bot.done && bot.time < me.time))
  return { ticks: sim.ticks, me, pack }
}

test('race and bot finish times agree at 10, 20, 30, 60 and 144 FPS and after dropped frames', () => {
  const baseline = race(90)
  for (const fps of rates) assert.deepEqual(race(fps), baseline)
  assert.deepEqual(race(30, true), baseline)
})

test('accelerating, boosting, braking and steering have identical results across refresh rates', () => {
  function ride(fps) {
    const sim = { ticks: 0 }, me = newRider()
    const snapshots = []
    for (let second = 0; second < 30; second++) {
      const controls = { ...gas, boost: second >= 22, brake: second === 26, steer: second === 28 ? 1 : 0 }
      for (let frame = 1; frame <= fps; frame++) {
        stepRide(sim, second * 1000 + frame * 1000 / fps, me, straight, controls)
      }
      snapshots.push({ ...me })
    }
    assert.equal(sim.ticks, 30 * 90)
    return snapshots
  }
  const reference = ride(90)
  for (const fps of rates) assert.deepEqual(ride(fps), reference)
})

test('duplicate, early and invalid frames cannot add distance, and long stalls still count toward results', () => {
  const sim = { ticks: 0 }, me = newRider()
  for (const time of [-500, 0, 10, NaN, Infinity]) stepRide(sim, time, me, straight, gas)
  assert.equal(sim.ticks, 0)
  stepRide(sim, 2000, me, straight, gas)
  const start = { ...me }
  for (const time of [0, 1999, 2000, 2001]) stepRide(sim, time, me, straight, gas)
  assert.deepEqual(me, start)
  stepRide(sim, 4000, start, straight, gas)
  const stalled = { ticks: 180 }
  stepRide(stalled, 64000, me, straight, gas)
  assert.deepEqual(me, start)
  assert.equal(stalled.ticks, 64 * 90)
  for (let i = 5; i < 100 && !me.done; i++) {
    stepRide(sim, i * 1000, start, straight, gas)
    stepRide(stalled, (i + 60) * 1000, me, straight, gas)
  }
  assert.ok(Math.abs(me.time - start.time - 60000) < 1e-6)
})

test('multiplayer physics uses the received state without moving a remote rider or the visible cars', () => {
  const sim = { ticks: 0 }, me = { ...newRider(), v: 30 }
  const target = Object.freeze({ s: me.s + 9, d: me.d, speed: 30, elapsedMs: 0 })
  const other = Object.freeze({ ...newRider(1), target })
  const cars = [Object.freeze({ s: 25, d: me.d, width: 1.92, length: 4.1, speed: 13 })]
  stepRide(sim, 100, me, straight, gas, [other], true, true, cars)
  assert.ok(me.draft)
  assert.equal(me.trafficHint, 'Steer to pass')
})

test('solo obstacle checks run at physics frequency for each bike', () => {
  const sim = { ticks: 0 }, me = newRider(4), bot = newRider()
  const calls = []
  stepRide(sim, 100, me, straight, gas, [bot], false, false, [], (s, bike, ai) => {
    assert.ok(bike.s > s)
    assert.equal(bike, ai ? bot : me)
    calls.push(ai)
  })
  assert.equal(calls.length, 18)
  assert.equal(calls.filter(Boolean).length, 9)
})
