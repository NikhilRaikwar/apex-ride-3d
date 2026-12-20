// Course distance stays meaningful even around bends and switchbacks.
export function riderPositions(me, others) {
  const dir = me.dir || 1
  return others.filter(q => !q.done && Number.isFinite(q.s) && Number.isFinite(q.d))
    .map(q => ({ rider: q, gap: (q.s - me.s) * dir, offset: q.d - me.d }))
    .sort((a, b) => Math.abs(a.gap) - Math.abs(b.gap))
}

// The same reach is used by the room simulation and the touch HUD.
export function nearbyKickTarget(me, others) {
  if (me.fall > 0 || me.done || (me.v ?? Math.abs(me.speed || 0)) <= 3) return null
  return riderPositions(me, others).find(({ rider, gap, offset }) =>
    !(rider.fall > 0) && Math.abs(gap) < 3.2 && Math.abs(offset) < 1.8)?.rider ?? null
}

export function proximityLabel(positions) {
  if (!positions.length) return ''
  const first = positions.find(p => p.gap > 1) ?? positions[0]
  const direction = first.gap > 1 ? '↑ Ahead' : first.gap < -1 ? '↓ Behind' : '↔ Beside'
  return `${direction} · ${first.rider.name || 'Rider'} · ${Math.round(Math.abs(first.gap))} m`
}
