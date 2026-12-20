import { advance, pilot } from './road.js'
import { followTraffic } from './driving.js'
import { trafficAt } from './traffic-state.js'
import {resolveFalls,resolveBikeContacts,kickNearby} from './crash.js'

const HZ = 90
const DT = 1 / HZ
const MAX_CATCH_UP = HZ * 2

// Physics reads snapshots, never the render-rate-dependent visual smoothing.
// Keep receipt times off the network objects, which are also used by the UI.
function remoteBikes(sim, others, elapsedMs) {
  sim.received ??= new WeakMap()
  return others.map(rider => {
    const state = rider.target ?? rider
    if (!sim.received.has(state)) sim.received.set(state, elapsedMs)
    return {
      s: state.s, d: state.d, done: rider.done,
      origin: state.s, speed: state.speed ?? 0,
      at: state.elapsedMs ?? sim.received.get(state),
    }
  })
}

// Use the crossing fraction of the last tick, not the time the next frame
// was displayed. advance stops the player's bike at the finish line.
function crossingTime(tick, remaining, speed) {
  const fraction = speed > 0 ? Math.min(1, remaining / (speed * DT)) : 1
  return (tick - 1 + fraction) * 1000 / HZ
}

// elapsedMs comes from the race epoch, with solo pauses already subtracted.
// One sim per start. All physics uses identical steps, even after a slow frame.
export function stepRide(sim, elapsedMs, me, road, controls, others = [], cruise = false, multiplayer = false, cars = [], onStep, assist={}, liveTraffic=false) {
  const target = Math.floor(elapsedMs * HZ / 1000 + 1e-9)
  if (me.done || !Number.isSafeInteger(target) || target <= sim.ticks) return

  // Count long stalls against the clock but never replay minutes of stale input.
  sim.ticks = Math.max(sim.ticks, target - MAX_CATCH_UP)
  const bikes = multiplayer ? remoteBikes(sim, others, elapsedMs) : others
  const traffic = cruise ? cars.map(car => ({ ...car })) : []
  while (sim.ticks < target && !me.done) {
    const ms = ++sim.ticks * 1000 / HZ
    for (let i = 0; i < bikes.length; i++) {
      const rival = bikes[i]
      if (rival.done) continue
      if (multiplayer) {
        // Backtrack within a slow frame. Limit prediction during packet loss.
        const age = Math.max(-2, Math.min(.15, (ms - rival.at) / 1000))
        rival.s = Math.max(0, Math.min(road.length, rival.origin + rival.speed * age))
      } else {
        const previousS = rival.s
        pilot(rival, i, road, DT)
        if (rival.done) rival.time = crossingTime(sim.ticks, road.length - previousS, rival.v)
        else if (!cruise) onStep?.(previousS, rival, true)
      }
    }

    const previousS = me.s, speed = me.v
    if(liveTraffic){
      me.kickCooldown=Math.max(0,(me.kickCooldown||0)-DT)
      if(controls.kick&&!me.kickCooldown&&!me.fall){
        me.kickCooldown=1.2
        if(!multiplayer)kickNearby(me,bikes)
      }
    }
    advance(me, road, controls, DT, liveTraffic?[]:bikes, cruise)
    if (me.done) me.time = crossingTime(sim.ticks, road.length - previousS, speed)
    else if (!multiplayer && !cruise) onStep?.(previousS, me, false)
    if(liveTraffic){
      const carsNow=trafficAt(road,me.s,ms/1000,12)
      if(multiplayer){
        const copies=bikes.map(b=>({...b}))
        resolveFalls([me,...copies],carsNow)
        resolveBikeContacts([me,...copies],road.length)
      }else{
        resolveFalls([me,...bikes],carsNow)
        resolveBikeContacts([me,...bikes],road.length)
      }
      if(cruise&&!me.fall&&(assist.steer||assist.brake))followTraffic(me,carsNow,controls,DT,assist)
    }else if (cruise) {
      // The scene supplies traffic sampled at the end of this render frame.
      for (let i = 0; i < cars.length; i++) {
        traffic[i].s = cars[i].s + cars[i].speed * (ms - elapsedMs) / 1000
      }
      followTraffic(me, traffic, controls, DT, assist)
    }
  }
}
