import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { gear } from './audio.js'

// Coordinates are in metres, looking down -Z. The contact patches lie on Y=0.
const FRONT = [0, .315, -.737]
const REAR = [0, .325, .746]
const HIPS = [0, .91, .324]
const NECK = [0, 1.302, -.116]
const STEER = [0, .894, -.505]
const TAU = Math.PI * 2
const sides = [-1, 1]
const { sin, cos, pow, abs } = Math
const vec = p => new THREE.Vector3(...p.slice(0, 3))
const curved = (a, exponent) => Math.sign(a) * pow(abs(a), exponent)
const mix = THREE.MathUtils.lerp

// The accent is filled in after batching, so friends can reuse the same meshes.
const accent = -1
const ink = 0x101319, rubber = 0x202329, leather = 0x202530, armor = 0x353c47
const silver = 0xc7d0d7, steel = 0x737e89, gunmetal = 0x404854
const ivory = 0xf7f6e8, gold = 0xe6a446, glass = 0x182d41
const finishes = {
  satin: [.66, .05], paint: [.24, .32], alloy: [.32, .78], glass: [.145, .67],
  lamp: [.24, .18, 0xfff8e1, 3.2], stop: [.26, .16, 0xff0910, 1.35],
}

// Build in one coordinate system. Each moving part becomes one mesh per finish.
function workshop() {
  const parts = new Map()
  let group
  function part(name) {
    if (!parts.has(name)) parts.set(name, new Map())
    group = parts.get(name)
  }
  function add(material, tint, geometry) {
    geometry.deleteAttribute('uv')
    const colors = new Float32Array(geometry.attributes.position.count * 3)
    const color = tint === accent ? new THREE.Color(-1, 0, 0) : new THREE.Color(tint)
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i)
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    if (!group.has(material)) group.set(material, [])
    group.get(material).push(geometry)
  }
  function surface(m, c, nu, nv, point, circular = false) {
    const vertices = [], indices = []
    const stride = circular ? nu : nu + 1
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i < stride; i++) {
        vertices.push(...point(i / nu, j / nv, j))
        if (i >= nu || j === nv) continue
        const a = j * stride + i, b = j * stride + ((i + 1) % stride)
        indices.push(a, b, b + stride, a, b + stride, a + stride)
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
    g.setIndex(indices)
    g.computeVertexNormals()
    add(m, c, g)
  }
  function solid(m, c, geometry, at, rotation) {
    if (rotation) geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rotation)))
    add(m, c, geometry.translate(...at))
  }
  function oval(m, c, at, size, rotation, n = 12, rows = 7) {
    solid(m, c, new THREE.SphereGeometry(1, n, rows).scale(...size), at, rotation)
  }
  function block(m, c, at, size, rotation) {
    solid(m, c, new THREE.BoxGeometry(...size), at, rotation)
  }
  function rod(m, c, start, end, r, r2 = r, n = 10) {
    const a = vec(start), b = vec(end), dir = b.clone().sub(a)
    const g = new THREE.CylinderGeometry(r2, r, dir.length(), n)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()))
    add(m, c, g.translate(...a.lerp(b, .5).toArray()))
  }
  // Sweep an elliptical section along a bent path, keeping adjacent rings aligned.
  function sweep(m, c, path, n = 10, up = [1, 0, 0]) {
    let axis = vec(up)
    const frames = path.map((p, j) => {
      const dir = vec(path[Math.min(j + 1, path.length - 1)]).sub(vec(path[Math.max(0, j - 1)])).normalize()
      axis = axis.clone().addScaledVector(dir, -axis.dot(dir)).normalize()
      const across = dir.clone().cross(axis)
      return [vec(p), axis.clone().multiplyScalar(p[3]), across.multiplyScalar(p[4] ?? p[3])]
    })
    surface(m, c, n, path.length - 1, (u, v, j) => {
      const [p, a, b] = frames[j]
      return p.clone().addScaledVector(a, cos(TAU * u)).addScaledVector(b, sin(TAU * u)).toArray()
    }, true)
  }
  // Bodywork stations are [z, height, width radius, height radius, x offset].
  function fairing(m, c, rows, exponent = .74, n = 16) {
    surface(m, c, n, rows.length - 1, (u, v, j) => {
      const [z, y, rx, ry, x = 0] = rows[j]
      return [x + rx * curved(cos(TAU * u), exponent), y + ry * curved(sin(TAU * u), exponent), z]
    }, true)
  }
  function panel(m, c, points, ridge = 0) {
    const center = points.reduce((v, p) => v.add(vec(p)), new THREE.Vector3()).divideScalar(points.length)
    center.x += ridge
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute([...center.toArray(), ...points.flat()], 3))
    g.setIndex(points.flatMap((p, i) => [0, i + 1, (i + 1) % points.length + 1]))
    g.computeVertexNormals()
    add(m, c, g)
  }
  function finish() {
    const template = new Map()
    for (const [name, batches] of parts) {
      const meshes = []
      for (const [finish, geometries] of batches) {
        const geometry = mergeGeometries(geometries)
        const colors = geometry.attributes.color.array
        const dyed = []
        for (let i = 0; i < colors.length; i += 3) if (colors[i] < 0) dyed.push(i)
        meshes.push({ geometry, finish, dyed })
      }
      template.set(name, meshes)
    }
    return template
  }
  return { part, surface, oval, block, rod, sweep, fairing, panel, finish }
}

function wheel(w, front) {
  const { part, surface, rod, panel } = w
  const [, y, z] = front ? FRONT : REAR
  const width = front ? .071 : .107
  const rim = .224
  part(front ? 'frontWheel' : 'rearWheel')
  const polar = (x, r, a) => [x, y + r * cos(a), z + r * sin(a)]
  function lathe(m, c, profile, segments = 44) {
    surface(m, c, segments, profile.length - 1, (u, v, j) => polar(...profile[j], u * TAU), true)
  }
  function tire(t) {
    return [width * sin(t), rim + .017 + (y - rim - .017) * cos(t)]
  }
  lathe('satin', rubber, Array.from({ length: 13 }, (_, i) => tire((i - 6) * .292)), 56)
  lathe('alloy', gunmetal, [[-width, rim], [-width, rim + .009], [width, rim + .009],
    [width, rim], [width * .79, .203], [-width * .79, .203], [-width, rim]])
  for (const s of sides) {
    const edge = s * width
    lathe('paint', accent, [[edge, .225], [edge * .95, .216]])
    lathe('alloy', steel, [[edge * .946, .216], [edge * .92, .213]])
    // Staggered directional grooves follow the crown instead of floating on a cylinder.
    for (let i = 0; i < 24; i++) {
      surface('satin', 0x0c0e11, 1, 5, (u, v) => {
        const t = .055 + v * 1.12 + (i % 2 ? .22 : 0)
        const [x, r] = tire(t)
        const angle = (i + (s > 0 ? .43 : 0)) * TAU / 24 + v * .203 + .034 * sin(v * Math.PI)
        return polar(s * (x + sin(t) * .0015), r + cos(t) * .0015, angle + (u - .5) * (.046 - v * .025))
      })
    }
    for (let i = 0; i < 5; i++) {
      const a = TAU * i / 5
      // Split spokes share a machined, slightly twisted root.
      for (const dir of sides) {
        const p = (r, angle) => polar(s * (.036 - .085 * r), r, a + angle)
        const sweep = dir * .264
        panel('alloy', steel, [p(.038, -.24), p(.098, -.065), p(.209, sweep - .029),
          p(.209, sweep + .03), p(.098, .105), p(.038, .24)], s * .009)
      }
    }
    const disc = front ? .155 : .121
    const hub = s * (front ? .064 : .092)
    const chain = s < 0 && !front
    lathe('alloy', chain ? gunmetal : silver, [[hub, disc - .033], [hub, disc], [hub - s * .006, disc]], 36)
    for (let i = 0; i < 6; i++) {
      const a = TAU * i / 6
      const d = (r, t) => polar(hub - s * .002, r, a + t)
      panel('alloy', gunmetal, [d(.033, -.22), d(disc - .027, .125), d(disc - .027, .34), d(.033, .38)])
      for (let j = 0; j < 3; j++) {
        const angle = a + j * .35
        panel('satin', ink, Array.from({ length: 6 }, (_, k) => polar(hub + s * .0008,
          disc - .014 + .005 * cos(k * TAU / 6), angle + .037 * sin(k * TAU / 6))))
      }
    }
  }
  rod('alloy', gunmetal, [-width, y, z], [width, y, z], .045, .045, 14)
}

function chassis(w) {
  const { part, surface, rod, sweep, block, oval, fairing, panel } = w
  part('chassis')
  // Low-slung inline four, collector and a short upswept titanium exhaust.
  block('satin', ink, [0, .476, -.135], [.333, .387, .365], [-.31, 0, 0])
  block('alloy', gunmetal, [0, .507, -.307], [.372, .284, .065], [-.31, 0, 0])
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * .078
    sweep('alloy', i % 2 ? 0xb5906e : 0xad8959, [[x, .465, -.28, .029], [x, .41, -.34, .029],
      [x, .32, -.343, .029], [x, .24, -.302, .028], [x, .202, -.203, .029], [x * .6, .192, .048, .028]], 8)
  }
  fairing('satin', ink, [[-.385, .31, .01, .01], [-.311, .26, .143, .055],
    [-.174, .219, .172, .088], [.122, .209, .143, .069], [.26, .247, .036, .02]], .63, 12)
  for (const s of sides) {
    const out = (x, y, z) => [s * x, y, z]
    const sidePanel = (m, c, p, ridge = 0) => panel(m, c, p.map(v => out(...v)), ridge * s)
    rod('alloy', gunmetal, out(.11, .401, -.057), out(.202, .401, -.057), .127, .118, 20)
    rod('alloy', steel, out(.201, .401, -.057), out(.208, .401, -.057), .094, .082, 16)
    rod('alloy', gunmetal, out(.206, .401, -.057), out(.211, .401, -.057), .061, .061, 14)
    for (let i = 0; i < 6; i++) {
      const a = i * TAU / 6
      const y = .401 + .104 * cos(a), z = -.057 + .104 * sin(a)
      rod('alloy', silver, out(.198, y, z), out(.205, y, z), .007, .007, 6)
    }
    // Twin-spar frame, adjustable rearsets and a box-section swing arm.
    for (const [a, b, r] of [
      [[.104, .79, -.445], [.159, .456, .153], .033], [[.154, .46, .146], [.142, .77, .304], .026],
      [[.141, .77, .304], [.096, .84, .783], .022], [[.124, .61, .205], [.097, .828, .685], .017],
      [[.144, .405, .129], [.196, .298, .203], .013], [[.141, .406, .266], [.196, .298, .203], .013],
      [[.127, .298, .203], [.242, .298, .203], .014],
    ]) rod('alloy', steel, out(...a), out(...b), r, r, 8)
    fairing('alloy', gunmetal, [[.106, .414, .025, .052, .124 * s], [.228, .415, .03, .068, .134 * s],
      [.515, .383, .022, .05, .139 * s], [.757, .328, .02, .038, .136 * s],
      [.802, .324, .017, .027, .136 * s], [.81, .324, .001, .001, .136 * s]], .36, 8)
    sidePanel('alloy', steel, [[.164, .439, .258], [.163, .42, .51], [.159, .348, .694], [.164, .396, .41]])
    rod('alloy', silver, out(.119, .325, .746), out(.164, .325, .746), .033, .026, 12)
    rod('alloy', ink, out(.16, .325, .746), out(.171, .325, .746), .016, .016, 6)
    sidePanel('paint', accent, [[.147, .298, -.298], [.175, .242, -.172], [.151, .21, .144], [.176, .19, -.168]], .008)
  }
  block('paint', 0xb88632, [.094, .409, .674], [.04, .067, .069], [.42, 0, 0])
  for (const y of [.212, .435]) {
    rod('alloy', 0x79674a, [-.103, y, .746], [-.103, y * .68 + .184, .116], .012, .012, 6)
  }
  // Coil-over shock below the saddle.
  rod('alloy', silver, [0, .423, .377], [0, .737, .224], .034)
  sweep('paint', gold, Array.from({ length: 57 }, (_, i) => [.056 * sin(i * TAU / 8), .465 + i * .004,
    .353 - i * .0019 + .056 * cos(i * TAU / 8), .009]), 5)
  sweep('alloy', 0x9a826a, [[.017, .206, .015, .054], [.092, .206, .211, .057], [.172, .241, .359, .048],
    [.201, .317, .467, .048], [.216, .362, .527, .069]])
  const can = (y, z) => [.211, y, z]
  rod('alloy', steel, can(.325, .455), can(.365, .517), .048, .079, 14)
  rod('alloy', gunmetal, can(.365, .517), can(.509, .74), .079, .074, 14)
  for (const v of [0, .82]) {
    rod('alloy', silver, can(.365 + v * .144, .517 + v * .223), can(.374 + v * .144, .532 + v * .223), .081, .081, 14)
  }
  rod('alloy', silver, can(.509, .74), can(.526, .766), .074, .056, 14)
  rod('satin', 0x08090b, can(.526, .766), can(.528, .769), .047, .047, 14)

  part('tank')
  // A rounded tank pinches in for the rider's knees.
  fairing('paint', accent, [[-.511, .806, .025, .018], [-.46, .83, .117, .09], [-.343, .858, .197, .137],
    [-.223, .86, .219, .156], [-.118, .849, .202, .145], [.016, .827, .172, .103],
    [.129, .791, .124, .057], [.208, .778, .065, .009]], .79, 24)
  rod('alloy', gunmetal, [0, .997, -.217], [0, 1.019, -.217], .056, .049, 20)
  rod('alloy', steel, [0, 1.018, -.217], [0, 1.021, -.217], .037, .037, 16)
  fairing('satin', ink, [[-.52, .794, .116, .021], [-.441, .713, .173, .123],
    [-.231, .656, .201, .153], [.134, .674, .146, .105], [.293, .723, .119, .051]], .67)
  for (const s of sides) {
    const fin = (m, c, pts, ridge = 0) => panel(m, c, pts.map(([x, y, z]) => [x * s, y, z]), ridge * s)
    fin('paint', accent, [[.087, .851, -.516], [.217, .858, -.342], [.211, .765, -.099],
      [.202, .676, -.191], [.181, .53, -.407], [.139, .619, -.491]], .046)
    fin('satin', ink, [[.217, .771, -.394], [.242, .746, -.328], [.223, .728, -.189],
      [.202, .604, -.375]], .01)
    for (let i = 0; i < 3; i++) {
      fin('alloy', steel, [[.234, .736, -.375 + i * .045], [.24, .738, -.354 + i * .045],
        [.222, .648 + i * .019, -.368 + i * .048]])
    }
    fin('paint', ivory, [[.183, .81, -.466], [.246, .779, -.308], [.222, .767, -.136], [.228, .806, -.321]], .008)
    fin('satin', ink, [[.13, .77, .187], [.154, .729, .315], [.119, .81, .697],
      [.114, .865, .601]], .023)
  }
  // Stepped saddle, raised tail and the two canted running lights.
  fairing('satin', leather, [[.033, .834, .033, .024], [.165, .791, .128, .039], [.337, .783, .147, .043],
    [.466, .798, .148, .058], [.57, .861, .138, .046], [.762, .91, .112, .04],
    [.835, .918, .087, .016], [.842, .918, .011, .003]], .66)
  fairing('paint', accent, [[.335, .739, .084, .004], [.5, .795, .154, .072], [.66, .858, .158, .064],
    [.804, .893, .143, .056], [.926, .908, .107, .039], [.969, .925, .064, .007], [.97, .925, .001, .001]], .53)
  fairing('satin', ink, [[.56, .789, .093, .009], [.766, .831, .133, .043],
    [.912, .864, .109, .04], [.961, .883, .086, .03], [.973, .887, .004, .002]], .58)
  for (const s of sides) {
    const tail = (p, r, m, c) => sweep(m, c, p.map(([x, y, z]) => [x * s, y, z, r]), 8, [0, 1, 0])
    tail([[.004, .887, .977], [.049, .891, .973], [.1, .909, .959], [.136, .909, .853]], .016, 'paint', 0x8e0919)
    tail([[.006, .889, .981], [.049, .893, .979], [.1, .91, .967], [.14, .912, .857]], .012, 'stop', 0xff1821)
    tail([[.012, .867, .973], [.052, .871, .971], [.092, .883, .953]], .004, 'stop', 0xff2828)
    rod('satin', ink, [s * .032, .816, .91], [s * .151, .8, .95], .008, .009, 6)
    oval('paint', 0xff8109, [s * .146, .8, .955], [.031, .011, .014], null, 8, 5)
  }
  block('satin', ink, [0, .793, .931], [.057, .025, .19], [.72, 0, 0])
  const plate = (x, y, d) => [x, .746 + .941 * y - .339 * d, 1.01 + .339 * y + .941 * d]
  block('satin', ink, plate(0, 0, 0), [.193, .092, .012], [.346, 0, 0])
  block('paint', ivory, plate(0, 0, .007), [.181, .081, .004], [.346, 0, 0])
  block('paint', 0x21469e, plate(-.082, 0, .01), [.016, .079, .002], [.346, 0, 0])
  lettering(w, 'APEX', .008, 0, .138, .042, ink, (x, y) => plate(x, y, .0105))
  // The exposed hugger follows the rear tire, leaving a gap to the seat.
  surface('satin', armor, 10, 12, (u, v) => {
    const a = -1.34 + 1.46 * v, b = (u - .5) * 2.58, r = .248 + .105 * cos(b)
    return [.124 * sin(b), REAR[1] + r * cos(a), REAR[2] + r * sin(a)]
  })
}

function frontEnd(w) {
  const { part, surface, rod, sweep, block, oval, fairing, panel } = w
  part('steer')
  surface('paint', accent, 12, 14, (u, v) => {
    const a = -1 + 1.94 * v, b = (u - .5) * 2.87, r = .262 + .087 * cos(b)
    return [.083 * sin(b), FRONT[1] + r * cos(a), FRONT[2] + r * sin(a)]
  })
  block('alloy', gunmetal, [0, .832, -.533], [.268, .059, .081], [.377, 0, 0])
  block('alloy', steel, [0, .951, -.478], [.261, .031, .066], [.377, 0, 0])
  rod('alloy', gunmetal, [-.174, 1, -.455], [.174, 1, -.455], .017)
  block('satin', ink, [0, 1.037, -.541], [.168, .089, .03], [-.52, 0, 0])
  block('glass', glass, [0, 1.045, -.525], [.146, .071, .01], [-.52, 0, 0])
  fairing('paint', accent, [[-.828, .758, .002, .002], [-.803, .776, .066, .07],
    [-.732, .821, .14, .112], [-.633, .871, .16, .123], [-.575, .871, .125, .073]], .74)
  fairing('glass', glass, [[-.775, .881, .051, .004], [-.719, .937, .128, .032],
    [-.646, 1.018, .14, .041], [-.578, 1.095, .131, .026], [-.542, 1.128, .114, .003]], .77, 14)
  for (const s of sides) {
    const v = (x, y, z) => [x * s, y, z]
    const fork = y => v(.103, y, -.737 + .399 * (y - .315))
    rod('alloy', steel, v(.067, .315, -.737), v(.138, .315, -.737), .037, .031, 12)
    rod('alloy', ink, v(.126, .315, -.737), v(.142, .315, -.737), .018, .018, 6)
    rod('alloy', silver, fork(.315), fork(.589), .022)
    rod('alloy', gold, fork(.565), fork(.987), .034, .028, 12)
    rod('alloy', ink, fork(.543), fork(.58), .037)
    block('alloy', 0xc65d28, v(.083, .39, -.628), [.046, .103, .055], [.52, 0, 0])
    panel('satin', ink, [v(.092, .363, -.736), v(.106, .449, -.663),
      v(.076, .605, -.708), v(.076, .58, -.806)], s * .022)
    sweep('alloy', steel, [[.099, 1, -.455], [.188, 1.033, -.483],
      [.277, 1.033, -.462], [.39, 1.019, -.431]].map(p => [...v(...p), .015]), 8, [0, 1, 0])
    rod('satin', ink, v(.253, 1.033, -.469), v(.402, 1.014, -.429), .021)
    rod('alloy', silver, v(.251, 1.038, -.523), v(.393, 1.019, -.49), .007, .006, 6)
    block('satin', leather, v(.235, 1.036, -.483), [.043, .055, .084])
    block('paint', s > 0 ? 0xff3921 : 0x586a78, v(.235, 1.065, -.47), [.028, .008, .031])
    block('satin', ink, v(.235, 1.069, -.46), [.028, .004, .004])
    rod('alloy', silver, v(.235, 1.062, -.505), v(.235, 1.065, -.505), .006, .006, 6)
    rod('alloy', gunmetal, v(.25, 1.049, -.505), v(.397, 1.144, -.541), .009, .01, 6)
    oval('satin', ink, v(.409, 1.145, -.539), [.073, .036, .027], [0, s * .19, s * .22], 10, 6)
    oval('glass', 0x86a4bf, v(.412, 1.146, -.526), [.063, .031, .019], [0, s * .19, s * .22], 10, 6)
    // Recessed lenses under a split brow.
    panel('glass', ink, [v(.005, .801, -.833), v(.119, .913, -.76),
      v(.157, .894, -.737), v(.113, .806, -.778), v(.042, .759, -.833)], s * .013)
    sweep('lamp', ivory, [[.016, .807, -.842], [.074, .848, -.809], [.145, .889, -.762]]
      .map(p => [...v(...p), .011]), 8, [0, 1, 0])
    oval('lamp', ivory, v(.068, .8, -.819), [.022, .02, .018], null, 8, 5)
  }
}

// Piecewise strokes follow the contours of the textile rather than a flat decal.
const glyphs = {
  A: [[[0, 0], [.42, 1], [.58, 1], [1, 0]], [[.17, .37], [.84, .37]]],
  P: [[[0, 0], [0, 1], [.8, 1], [1, .83], [1, .6], [.8, .44], [0, .44]]],
  E: [[[1, 1], [0, 1], [0, 0], [1, 0]], [[0, .51], [.78, .51]]],
  X: [[[0, 0], [1, 1]], [[0, 1], [1, 0]]],
  0: [[[0, .15], [0, .85], [.2, 1], [.8, 1], [1, .85], [1, .15], [.8, 0], [.2, 0], [0, .15]]],
  7: [[[0, .8], [0, 1], [1, 1], [.35, 0]]],
}
function lettering(w, text, cx, cy, width, height, color, map) {
  const advance = width / text.length, weight = height * (text === '07' ? .164 : .155)
  const dx = advance * .7
  Array.from(text).forEach((ch, i) => {
    for (const stroke of glyphs[ch]) {
      for (let k = 1; k < stroke.length; k++) {
        const [x, y] = stroke[k - 1], [ex, ey] = stroke[k]
        const a = (ex - x) * dx, b = (ey - y) * height, length = Math.hypot(a, b)
        const px = cx - width * .5 + advance * (i + .15) + x * dx, py = cy + (y - .5) * height
        w.surface('satin', color, Math.ceil(length / .024), 1, (u, v) => {
          const along = u + (u - .5) * weight * .6 / length, across = (v - .5) * weight / length
          const t = py + b * along + a * across
          return map(px + a * along - b * across + (t - cy) * .145, t)
        })
      }
    }
  })
}

// Section interpolation also places badges and vents on the same surface as the shell.
function station(rows, t) {
  let j = 1
  while (j < rows.length - 1 && rows[j][0] < t) j++
  const a = rows[j - 1], b = rows[j]
  return a.map((v, i) => mix(v, b[i], (t - a[0]) / (b[0] - a[0])))
}

function rider(w) {
  const { part, rod, sweep, oval, surface, fairing } = w
  part('body')
  oval('satin', leather, [0, .901, .331], [.173, .115, .14], [.17, 0, 0], 16, 9)
  for (const s of sides) {
      part(s<0?'legLeft':'legRight')
    const p = (x, y, z) => [x * s, y, z]
    const leg = (color, rows) => sweep('satin', color, rows.map(([x, ...r]) => [x * s, ...r]), 12)
    leg(leather, [[.069, .922, .404, .079, .071], [.112, .904, .318, .099, .114],
      [.153, .846, .21, .098, .11], [.18, .783, .116, .089, .101],
      [.194, .694, .027, .075, .084], [.192, .602, -.023, .065, .075], [.192, .564, -.014, .04]])
    leg(leather, [[.192, .625, -.038, .046], [.192, .59, -.019, .073], [.196, .567, .048, .077, .074],
      [.196, .523, .124, .068, .077], [.196, .455, .207, .052, .059], [.196, .378, .273, .043]])
    oval('satin', ink, p(.213, .619, -.025), [.071, .104, .083], [-.48, 0, 0])
    oval('satin', accent, p(.254, .619, -.047), [.041, .079, .062], [-.48, 0, 0])
    oval('satin', armor, p(.277, .613, -.045), [.027, .058, .045], [-.48, 0, 0], 10, 6)
    oval('satin', accent, p(.23, .794, .15), [.038, .065, .132], [-.65, .12 * s, 0])
    // Padded shin, ankle buckles and a sole set directly on the peg.
    leg(ink, [[.193, .507, .123, .067, .081], [.196, .482, .175, .071, .082],
      [.196, .418, .242, .06, .071], [.196, .359, .27, .058]])
    leg(accent, [[.196, .504, .139, .073, .082], [.196, .483, .17, .074, .085]])
    leg(armor, [[.196, .442, .216, .07, .076], [.196, .416, .25, .063, .074]])
    fairing('satin', ink, [[.058, .337, .007, .003, .193 * s], [.076, .338, .053, .031, .193 * s],
      [.164, .354, .061, .046, .193 * s], [.243, .375, .06, .069, .195 * s],
      [.314, .383, .053, .057, .195 * s], [.34, .38, .01, .01, .195 * s]], .65, 12)
    fairing('satin', armor, [[.068, .317, .035, .009, .193 * s], [.11, .31, .062, .013, .193 * s],
      [.242, .316, .062, .013, .195 * s], [.327, .338, .048, .011, .195 * s]], .46, 10)
    rod('alloy', steel, p(.24, .378, .264), p(.258, .378, .264), .027, .023, 9)
  }
  part('rider')
  // Spine tilts forwards from the saddle. The dorsal curve stays legible in chase view.
  const torso = [[-.026, .111, .075], [.012, .151, .113], [.087, .151, .12], [.146, .145, .112],
    [.221, .158, .124], [.303, .18, .136], [.398, .202, .141],
    [.47, .222, .128], [.521, .208, .106], [.557, .145, .092], [.575, .084, .075]]
  const back = (x, t, d) => [x, HIPS[1] + .68 * t + .733 * d, HIPS[2] - .733 * t + .68 * d]
  const jacket = (t, a, pad) => {
    const [, rx, rz] = station(torso, t)
    return back((rx + pad) * curved(sin(a), .83), t, (rz + pad) * curved(cos(a), .82))
  }
  function band(color, from, to, pad = .002) {
    surface('satin', color, 24, 2, (u, v) => jacket(mix(from, to, v), TAU * u, pad), true)
  }
  surface('satin', leather, 24, torso.length - 1, (u, v, j) => jacket(torso[j][0], TAU * u, 0), true)
  band(ink, .04, .107, .005)
  band(accent, .057, .081, .008)
  band(armor, .117, .144)
  band(accent, .452, .526, .004)
  band(ivory, .432, .449, .004)
  for (const s of sides) {
    surface('satin', accent, 5, 9, (u, v) => jacket(.103 + v * .34,
      s * (.865 + .29 * u + .31 * sin(v * Math.PI)), .004))
  }
  const decal = (x, t) => {
    const [, rx, rz] = station(torso, t)
    return back(x, t, .006 + rz * pow(1 - pow(abs(x / rx), 2 / .83), .41))
  }
  lettering(w, 'APEX', 0, .386, .247, .05, ivory, decal)
  lettering(w, '07', 0, .251, .206, .134, ivory, decal)
  rod('satin', ink, [0, 1.212, -.048], [0, 1.354, -.154], .105, .085, 16)
  for (const s of sides) {
    const p = (x, y, z) => [x * s, y, z]
    const sleeve = (color, rows) => sweep('satin', color, rows.map(([x, ...r]) => [s * x, ...r]), 12)
    sleeve(leather, [[.153, 1.254, -.032, .066], [.193, 1.237, -.022, .094, .101],
      [.247, 1.182, .003, .081, .094], [.282, 1.112, .008, .073, .079],
      [.316, 1.046, -.009, .062], [.332, 1.004, -.048, .061], [.332, .999, -.108, .055]])
    oval('satin', accent, p(.219, 1.231, -.016), [.095, .096, .108], [0, 0, .48 * s])
    oval('satin', armor, p(.241, 1.268, -.018), [.076, .065, .091], [0, 0, -.39 * s])
    sleeve(ivory, [[.266, 1.157, .007, .085, .091], [.278, 1.131, .009, .082, .085]])
    oval('satin', armor, p(.322, 1.024, -.024), [.069, .07, .076])
    oval('satin', ink, p(.355, 1.026, -.012), [.045, .063, .053], null, 10, 6)
    // Hands and sleeves stay with the rider when they leave the seat.
    part('rider')
    sleeve(leather, [[.326, 1.008, -.017, .043], [.332, .997, -.074, .063, .065],
      [.337, .999, -.132, .07, .073], [.335, 1.009, -.195, .064],
      [.331, 1.025, -.31, .046], [.325, 1.035, -.399, .043]])
    sleeve(accent, [[.335, 1.019, -.255, .063], [.333, 1.026, -.303, .058], [.331, 1.031, -.351, .051]])
    sleeve(ivory, [[.334, 1.023, -.281, .063], [.333, 1.025, -.298, .061]])
    oval('satin', ink, p(.327, 1.038, -.415), [.057, .046, .078], [-.17, .15 * s, 0])
    oval('satin', armor, p(.327, 1.067, -.424), [.05, .024, .04], null, 10, 5)
    sleeve(armor, [[.331, 1.034, -.351, .049], [.33, 1.035, -.376, .05]])
    sleeve(accent, [[.33, 1.035, -.357, .05], [.33, 1.035, -.363, .051]])
    oval('satin', leather, p(.281, 1.029, -.422), [.021, .027, .043], [.3, s*.31, 0])
    for (let i = 0; i < 4; i++) {
      const x = .29 + .023 * i, z = -.48 + .007 * i
      oval('satin', gunmetal, p(x, 1.082, z+.042), [.011,.01,.019], null, 8, 4)
      rod('satin', leather, p(x, 1.068, z+.041), p(x, 1.047, z), .014, .013, 8)
      rod('satin', ink, p(x, 1.045, z), p(x, 1.002, z + .01), .013, .012, 6)
    }
    part('rider')
  }
}

function helmet(w) {
  const { part, rod, surface, oval, fairing } = w
  part('head')
  // Height, half width, half depth and centerline. The chin guard projects
  // further forward than the crown, with the neck seal tucked into the collar.
  const shell = [[1.299, .061, .089, -.222], [1.309, .105, .137, -.225],
    [1.333, .123, .156, -.222], [1.384, .137, .162, -.214],
    [1.445, .14, .165, -.203], [1.497, .136, .157, -.197],
    [1.536, .12, .138, -.195], [1.569, .09, .102, -.195],
    [1.59, .051, .059, -.194], [1.598, .001, .001, -.194]]
  const helmetPoint = (a, y, pad) => {
    const [, rx, rz, z] = station(shell, y)
    return [(rx + pad) * sin(a), y, z + (rz + pad) * cos(a)]
  }
  function wrap(m, c, start, end, bottom, top, pad, n = 24, ny = 3) {
    surface(m, c, n, ny, (u, v) => helmetPoint(mix(start, end, u), mix(bottom, top, v), pad))
  }
  surface('paint', accent, 28, shell.length - 1, (u, v, j) => helmetPoint(TAU * u, shell[j][0], 0), true)
  wrap('satin', ink, 0, TAU, 1.302, 1.333, .004, 28)
  wrap('paint', leather, 0, TAU, 1.382, 1.462, .004, 28, 4)
  wrap('paint', ivory, 0, TAU, 1.367, 1.379, .004, 28)
  for (const s of sides) {
    for (const [a, b, c] of [[.001, .18, ink], [.222, .32, ivory]]) {
      surface('paint', c, 3, 13, (u, v) => {
        const r = v * 2 - 1
        const y = 1.599 - .136 * r * r
        const [, rx] = station(shell, Math.min(y, 1.598))
        const angle = Math.asin(Math.min(.99, mix(a, b, u) * .139 / Math.max(.001, rx)))
        return helmetPoint(s * (r < 0 ? angle : Math.PI - angle), y, .004)
      })
    }
    rod('alloy', gunmetal, [s * .128, 1.424, -.207], [s * .148, 1.424, -.207], .033, .029, 12)
    rod('alloy', silver, [s * .147, 1.424, -.207], [s * .151, 1.424, -.207], .015, .012, 10)
    oval('satin', ink, [s * .054, 1.556, -.108], [.02, .015, .033], [.54, 0, 0], 8, 5)
  }
  // Curved mirrored face shield and its rubber gasket.
  for (const trim of [true, false]) {
    surface(trim ? 'satin' : 'glass', trim ? ink : 0x305572, 24, 6, (u, v) => {
      const t = u * 2 - 1
      const a = Math.PI + t * (trim ? 1.527 : 1.485)
      const pad = trim ? .006 : .011
      const lower = (trim ? 1.378 : 1.386) + .026 * t * t
      const upper = (trim ? 1.509 : 1.501) - .048 * t * t
      return helmetPoint(a, mix(lower, upper, v), pad)
    })
  }
  oval('satin', ink, [0, 1.347, -.377], [.046, .018, .012], null, 12, 5)
  fairing('paint', ink, [[-.123, 1.507, .114, .019], [-.066, 1.51, .105, .016],
    [-.021, 1.504, .069, .005], [-.019, 1.504, .002, .001]], .7, 12)
  lettering(w, 'APEX', 0, 1.422, .161, .036, ivory, (x, y) => {
    const [, rx] = station(shell, y)
    return helmetPoint(Math.asin(x / (rx + .008)), y, .008)
  })
}

function buildModel() {
  const w = workshop()
  wheel(w, false)
  wheel(w, true)
  chassis(w)
  frontEnd(w)
  rider(w)
  helmet(w)
  return w.finish()
}

let model

// Attach a lit instrument panel to the steering assembly only when a local
// rider enters the helmet camera. One extra draw, no texture work at rest.
function dashboard(steer) {
  const canvas = document.createElement('canvas')
  canvas.width = 320
  canvas.height = 156
  const ctx = canvas.getContext('2d')
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.generateMipmaps = false
  map.minFilter = THREE.LinearFilter
  const material = new THREE.MeshBasicMaterial({map, toneMapped: false})
  material.addEventListener('dispose', () => map.dispose())
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(.145, .07), material)
  screen.rotation.x = -.52
  screen.position.set(0, 1.0485, -.519).sub(vec(STEER))
  steer.add(screen)
  let previous
  return (speed, braking, active) => {
    screen.visible = active
    if (!active) return
    const kmh = Math.round(speed * 3.6), g = gear(speed)
    const key = kmh * 16 + g * 2 + Number(braking)
    if (key === previous) return
    previous = key
    const lime = '#d5ff42'
    ctx.fillStyle = '#07141f'
    ctx.fillRect(0, 0, 320, 156)
    for (let i = 0; i < 30; i++) {
      ctx.fillStyle = i < 1 + kmh * 29/245 ? (i < 24 ? lime : '#ff553e') : '#2e4655'
      ctx.fillRect(10 + i*10, 10, 8, 14)
    }
    ctx.fillStyle = braking ? '#ff553e' : lime
    ctx.fillRect(10, 37, 70, 105)
    ctx.fillStyle = '#07141f'
    ctx.textAlign = 'center'
    ctx.font = 'bold 68px Arial'
    ctx.fillText(g, 45, 113)
    ctx.fillStyle = '#f6fcff'
    ctx.font = 'italic bold 108px Arial'
    ctx.fillText(kmh, 194, 117)
    ctx.fillStyle = '#a3c4cc'
    ctx.font = 'bold 19px Arial'
    ctx.fillText('KM/H', 194, 142)
    map.needsUpdate = true
  }
}

export function createBike(color = '#ff5533') {
  model ??= buildModel()
  const bike = new THREE.Group()
  bike.name = 'APEX 07'
  const dye = new THREE.Color(color)
  const materials = {}
  for (const [name, [roughness, metalness, emissive = 0, emissiveIntensity = 1]] of Object.entries(finishes)) {
    materials[name] = new THREE.MeshStandardMaterial({
      name, vertexColors: true, roughness, metalness, emissive, emissiveIntensity, side: THREE.DoubleSide,
    })
  }
  function mount(name, pivot, parent = bike, origin = [0, 0, 0]) {
    const node = new THREE.Group()
    node.name = name
    node.position.copy(vec(pivot).sub(vec(origin)))
    for (const { geometry, finish, dyed } of model.get(name)) {
      // Share static buffers between bikes. Only team paint varies per rider.
      let g = geometry
      if (dyed.length) {
        g = new THREE.BufferGeometry()
        g.setIndex(geometry.index)
        g.setAttribute('position', geometry.attributes.position)
        g.setAttribute('normal', geometry.attributes.normal)
        const colors = geometry.attributes.color.clone()
        for (const i of dyed) dye.toArray(colors.array, i)
        g.setAttribute('color', colors)
      }
      const mesh = new THREE.Mesh(g, materials[finish])
      mesh.name = name + '-' + finish
      mesh.castShadow = finish !== 'lamp' && finish !== 'stop'
      mesh.receiveShadow = true
      mesh.position.copy(vec(pivot)).negate()
      node.add(mesh)
    }
    parent.add(node)
    return node
  }
  mount('chassis', [0, 0, 0])
  mount('tank', [0, 0, 0])
  const rear = mount('rearWheel', REAR)
  const steer = mount('steer', STEER)
  const front = mount('frontWheel', FRONT, steer, STEER)
  const body = mount('body', HIPS)
  const leftLeg=mount('legLeft',[-.1,.91,.324],body,HIPS)
  const rightLeg=mount('legRight',[.1,.91,.324],body,HIPS)
  const pilot = mount('rider', HIPS, body, HIPS)
  const head = mount('head', NECK, pilot, HIPS)
  let tuck = 0, turn = 0, dip = 0, dash
  bike.userData.update = (speedMetresPerSecond = 0, leanRadians = 0, braking = false, dtSeconds = 1 / 60,kick=0,kickSide=1) => {
    if (!body.visible && !dash && typeof document !== 'undefined') dash = dashboard(steer)
    dash?.(abs(speedMetresPerSecond), braking, !body.visible)
    const distance = speedMetresPerSecond * dtSeconds
    rear.rotation.x = (rear.rotation.x - distance / REAR[1]) % TAU
    front.rotation.x = (front.rotation.x - distance / FRONT[1]) % TAU
    const follow = 1 - Math.exp(-10 * dtSeconds)
    turn += (THREE.MathUtils.clamp(leanRadians, -1, 1) - turn) * follow
    tuck += (Math.min(1, abs(speedMetresPerSecond) / 42) - tuck) * follow
    dip += ((braking ? 1 : 0) - dip) * follow
    steer.rotation.y = turn * (.106 - .069 * tuck)
    body.position.y = HIPS[1] - .011 * dip
    body.rotation.x = -.02 * dip
    leftLeg.rotation.z=kickSide<0?-kick*1.23:0
    rightLeg.rotation.z=kickSide>0?kick*1.23:0
    pilot.rotation.set(-.052 * tuck + .021 * dip, .062 * turn, .077 * turn)
    head.rotation.set(.072 * tuck, .37 * turn, -.41 * turn)
    materials.stop.emissiveIntensity = braking ? 6 : 1.35
  }
  return bike
}
