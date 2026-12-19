import test from 'node:test'
import assert from 'node:assert/strict'
import { Cup } from '../src/cup.js'

const names = ['You', 'A', 'B', 'C', 'D', 'E']

test('cup awards four rounds and keeps independent snapshots', () => {
  const roster = [...names]
  const cup = new Cup(roster)
  roster.reverse()
  assert.equal(cup.round, 0)
  assert.equal(cup.totalRounds, 4)
  assert.equal(cup.complete, false)
  assert.deepEqual(cup.standings(), names.map(name => ({name, points: 0, last: 0})))
  for (let round = 1; round <= 4; round++) {
    cup.finish(names)
    assert.equal(cup.round, round)
    assert.equal(cup.complete, round === 4)
    assert.deepEqual(cup.standings(), [10,7,5,3,2,1].map((last,i) =>
      ({name:names[i], points:last*round, last})))
    cup.standings()[0].points = -1
  }
  assert.throws(() => cup.finish(names), /complete/)
  assert.equal(cup.standings()[0].points, 40)
})

test('ties favor wins, then lower podium counts, then latest finish', () => {
  for (const [order,winner] of [
    [['C','D','A','E','You','B'], 'You'], // 10+2 beats 7+5
    [['C','D','B','A','E','You'], 'A'],  // 7+3 beats 5+5
    [['B','A','You','C','D','E'], 'B']   // 5+10 beats 10+5
  ]) {
    const cup = new Cup(names)
    cup.finish(names)
    cup.finish(order)
    const rows = cup.standings()
    const other = winner === 'You' ? 'A' : winner === 'A' ? 'B' : 'You'
    const tied = rows.filter(row => [winner,other].includes(row.name))
    assert.equal(tied[0].points, tied[1].points)
    assert.equal(tied[0].name, winner)
  }
})

test('bad input never credits a partial round', () => {
  const cup = new Cup(names)
  cup.finish(names)
  const before = cup.standings()
  for (const bad of [null, names.slice(1), [...names, 'F'], new Array(6),
    ...['You', '  ', 7, null].map(v => [...names.slice(0,5),v])]) {
    assert.throws(() => new Cup(bad))
    assert.throws(() => cup.finish(bad))
  }
  assert.throws(() => cup.finish([...names.slice(0,5),'F']), /roster/)
  assert.equal(cup.round, 1)
  assert.deepEqual(cup.standings(), before)
})
