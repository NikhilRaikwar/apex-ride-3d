const points = [10, 7, 5, 3, 2, 1]

function validate(names) {
  if (!Array.isArray(names) || names.length !== points.length ||
      new Set(names).size !== points.length ||
      Array.from(names).some(name => typeof name !== 'string' || !name.trim())) {
    throw new TypeError('Expected six distinct rider names.')
  }
}

function compare(a, b) {
  if (a.points !== b.points) return b.points - a.points
  for (let i = 0; i < points.length; i++) {
    if (a.places[i] !== b.places[i]) return b.places[i] - a.places[i]
  }
  // The points scale decreases strictly with finishing position.
  return b.last - a.last
}

export class Cup {
  #riders
  #round = 0

  constructor(names) {
    validate(names)
    this.#riders = new Map(names.map(name => [name, {
      name, points: 0, last: 0, places: points.map(() => 0)
    }]))
  }

  get round() { return this.#round }
  get totalRounds() { return 4 }
  get complete() { return this.round === this.totalRounds }

  finish(order) {
    if (this.complete) throw new Error('This cup is already complete.')
    validate(order)
    if (order.some(name => !this.#riders.has(name))) {
      throw new RangeError('The finishing order must match the cup roster.')
    }
    order.forEach((name, i) => {
      const rider = this.#riders.get(name)
      rider.last = points[i]
      rider.points += points[i]
      rider.places[i]++
    })
    this.#round++
    return this.standings()
  }

  standings() {
    return [...this.#riders.values()].sort(compare)
      .map(({name, points, last}) => ({name, points, last}))
  }
}
