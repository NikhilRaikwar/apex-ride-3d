import * as T from 'three'
import { paint } from './materials.js'

const regions = {
  manali: ['Manali', 'Himachal Pradesh', 'NH 3'],
  shimla: ['Shimla', 'Himachal Pradesh', 'NH 205'],
  'big-sur': ['Big Sur', 'Pacific Coast Highway', 'CA 1'],
  misaka: ['Misaka', 'Yamanashi', '137'],
}
const atlasW = 2048, atlasH = 1024
const destination = [6, 6, 864, 324], chevron = [890, 6, 224, 304]
const finish = [6, 346, 2036, 236]
const marker = i => [6 + (i % 20) * 102, 598 + Math.floor(i / 20) * 140, 89, 128]
const accent = '#d6ff39'

// Share a single sign atlas across all road sections. Leave gutters at the
// edges of each label to avoid pulling adjoining colours into its mipmaps.
function signMap(route, length) {
  const coast = route.id === 'big-sur'
  const japan = route.id === 'misaka'
  const [name, region, badge] = regions[route.id] || [route.name.slice(0, 24), 'Mountain Road', '']
  const green = japan ? '#1053a0' : '#006245'
  const ivory = '#fffef0', yellow = '#ffbb08', black = '#10161c'
  const map = paint(atlasW, atlasH, c => {
    function panel(rect, color) {
      const [x, y, w, h] = rect
      c.setTransform(1, 0, 0, 1, x, y)
      c.fillStyle = color
      c.fillRect(-4, -4, w + 8, h + 8)
    }
    function text(str, x, y, size, color, width, style = 'bold', align = 'center') {
      c.font = style + ' ' + size + 'px Arial, sans-serif'
      c.fillStyle = color
      c.textAlign = align
      c.textBaseline = 'middle'
      c.fillText(str, x, y, width)
    }
    function polygon(pairs, color) {
      c.fillStyle = color
      c.beginPath()
      for (const [x, y] of pairs) c.lineTo(x, y)
      c.closePath()
      c.fill()
    }
    panel(destination, green)
    c.strokeStyle = ivory
    c.lineWidth = 9
    c.beginPath()
    c.roundRect(13, 13, 838, 298, 22)
    c.stroke()
    if (badge) {
      const color = coast || japan ? ivory : yellow
      polygon([[45, 86], [218, 86], [218, 190], [132, 235], [45, 190]], color)
      text(badge, 131, 149, 58, coast || japan ? green : black, 155)
    }
    const x = badge ? 250 : 54
    text(name, x, 127, 113, ivory, 444 + 250 - x, 'bold', 'left')
    text(region, x, 234, 50, ivory, 458, 'normal', 'left')
    polygon([[700, 149], [770, 76], [840, 149], [817, 170], [787, 138],
      [787, 245], [753, 245], [753, 138], [723, 170]], ivory)
    for (const px of [34, 830]) for (const py of [36, 288]) {
      c.fillStyle = '#92a89b'
      c.beginPath()
      c.arc(px, py, 5, 0, 2 * Math.PI)
      c.fill()
    }
    panel(chevron, yellow)
    c.lineWidth = 7
    c.strokeStyle = black
    c.strokeRect(8, 8, 208, 288)
    polygon([[23, 24], [111, 24], [202, 152], [111, 280], [23, 280], [116, 152]], black)
    panel(finish, black)
    for (const start of [0, 1682]) {
      for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) {
        c.fillStyle = (j + i) % 2 ? ivory : black
        c.fillRect(start + i * 59, 59 * j, 59, 59)
      }
    }
    for (let i = 0; i < 3; i++) {
      const a = 406 + i * 47
      polygon([[a, 188], [a + 66, 48], [a + 100, 48], [a + 34, 188]], accent)
    }
    text('FINISH', 1006, 128, 201, ivory, 724, 'italic 900')
    text('APEX', 1540, 128, 79, accent, 204, 'italic 900')
    const cap = coast ? green : japan ? '#0855a1' : yellow
    for (let i = 0; i < 60 && (i + 1) * 500 < length; i++) {
      panel(marker(i), ivory)
      c.fillStyle = cap
      c.fillRect(-4, -4, 97, 43)
      text(badge || 'APEX', 44, 21, 22, japan || coast ? ivory : black, 79)
      text(String((i + 1) / 2), 44, 74, 46, black, 83)
      text('km', 44, 111, 23, black, 77)
    }
  })
  map.anisotropy = 4
  return map
}

// Folded W section, in metres measured outwards from the road. The bends in the
// metal alternate between bright sky and dark ground as you pass the barrier.
const profile = [
  [5.61, .435], [5.61, .459], [5.52, .498], [5.52, .538], [5.596, .584],
  [5.596, .611], [5.52, .657], [5.52, .697], [5.61, .736], [5.61, .76],
]
const up = new T.Vector3(0, 1, 0)
const sectionLength = 240

function section(road, start, stop, side, materials, box, paintMetal, plate) {
  const group = new T.Group()
  const props = [], faces = [], uvs = [], beam = [], indices = []
  const matrix = new T.Matrix4()
  const col = new T.Color()
  const local = new T.Vector3()
  function point(s, d, y = 0) {
    const { p, r } = road.frame(s)
    p.addScaledVector(r, d)
    p.y += y
    // Keep roadside furniture vertical on inclines. Local +Z faces the rider.
    matrix.makeBasis(r, up, new T.Vector3(-r.z, 0, r.x)).setPosition(p)
  }
  function block(x, y, z, w, h, depth, rgb) {
    const m = new T.Matrix4().makeScale(w, h, depth).setPosition(x, y, z)
    props.push([m.premultiply(matrix), rgb])
  }
  function panel(rect, w, h, flip = false) {
    block(0, 0, -.037, w + .018, h + .018, .07, 0x808991)
    const [x, y, width, height] = rect
    for (const i of [0, 1, 3, 0, 3, 2]) {
      const u = i % 2, v = i >> 1
      local.set((u - .5) * w, (v - .5) * h, 0).applyMatrix4(matrix)
      faces.push(local.x, local.y, local.z)
      uvs.push((x + (flip ? 1 - u : u) * width) / atlasW, 1 - (y + (1 - v) * height) / atlasH)
    }
  }

  // Short continuous facets track the road curvature and grade without
  // instancing hundreds of individually rotated guardrail segments.
  const railStart = start === 0 ? -16 : start
  const railEnd = stop === road.length ? stop + 16 : stop
  const steps = Math.ceil((railEnd - railStart) / 2)
  const stride = (profile.length - 1) * 2
  for (let i = 0; i <= steps; i++) {
    const { p, r } = road.frame(railStart + (railEnd - railStart) * i / steps)
    for (let j = 0; j < profile.length - 1; j++) {
      const a = beam.length / 3
      for (const [d, h] of [profile[j], profile[j + 1]]) {
        beam.push(p.x + side * d * r.x, p.y + h, p.z + side * d * r.z)
      }
      if (!i) continue
      const b = a - stride
      if (side < 0) indices.push(b, a, b + 1, b + 1, a, a + 1)
      else indices.push(b, b + 1, a, b + 1, a + 1, a)
    }
  }
  const metal = new T.BufferGeometry()
  metal.setAttribute('position', new T.Float32BufferAttribute(beam, 3))
  metal.setIndex(indices)
  metal.computeVertexNormals()
  const rail = new T.Mesh(metal, materials.metal)
  rail.receiveShadow = rail.castShadow = true
  group.add(rail)

  for (let s = railStart; s < railEnd; s += 4) {
    point(s, side * 5.665)
    block(0, .245, 0, .116, .952, .14, 0x778186)
    block(-side * .082, .599, 0, .05, .079, .165, 0x646e75)
    block(-side * .076, .599, 0, .035, .033, .033, 0x424b52)
    if (s % 12 === 0) {
      block(0, .76, 0, .115, .218, .086, 0x252624)
      block(0, .804, .045, .097, .104, .02, 0xff6202)
      block(0, .804, -.045, .097, .104, .02, 0xffdb79)
    }
  }

  if (!start) {
    // Cantilever the board away from the rock face, keeping the single
    // support outside the walking path and the lower edge above riders.
    point(31, -side * 6.38)
    block(0, 1.57, 0, .138, 3.78, .138, 0x616b6e)
    for (const y of [.26, .64, 1.02, 1.4, 1.78, 2.16]) block(0, y, 0, .146, .19, .146, 0xecebe2)
    for (const y of [2.55, 3.25]) block(side * .84, y, 0, 2.68, .063, .122, 0x7b888c)
    point(31, -side * 5.54, 2.90)
    matrix.multiply(new T.Matrix4().makeTranslation(0, 0, .16))
    panel(destination, 3.46, 1.30)
  }
  for (let s = Math.ceil(start / 500) * 500; s < stop; s += 500) {
    if (!s || s >= road.length - 10) continue
    point(s, -side * 6.38, .79)
    block(0, -.59, -.062, .46, .56, .25, 0x33383c)
    panel(marker(s / 500 - 1), .48, .69)
  }

  for (let s = start; s < stop && s < road.length - 12; s += 16) {
    if (s < 58 || Math.abs(s - Math.round(s / 500) * 500) < 4) continue
    const bend = road.bend(s)
    if (Math.abs(bend) < .006) continue
    const outside = -Math.sign(bend)
    point(s, outside * (outside === side ? 5.875 : 6.38), 1.51)
    matrix.multiply(new T.Matrix4().makeRotationY(-outside * .27))
    block(0, -1.02, -.10, .08, 1.98, .08, 0x8e9591)
    panel(chevron, .74, 1, bend < 0)
  }
  if (stop === road.length) {
    point(stop, 0, 5.20)
    for (const dir of [-1, 1]) {
      const offset = dir * 5.96
      block(offset, -2.7, 0, .22, 6.6, .27, 0x303633)
      block(offset, -4.3, 0, .47, 2.16, .49, 0x141922)
      for (const h of [-4.85, -3.64, -3.40]) block(offset, h, 0, .49, .139, .51, accent)
    }
    matrix.multiply(new T.Matrix4().makeTranslation(0, 0, .24))
    panel(finish, 12.32, 1.42)
  }
  if (faces.length) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(faces, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
    geo.computeVertexNormals()
    const labels = new T.Mesh(geo, plate)
    labels.receiveShadow = true
    group.add(labels)
  }
  const posts = new T.InstancedMesh(box, paintMetal, props.length)
  props.forEach(([m, color], i) => {
    posts.setMatrixAt(i, m)
    posts.setColorAt(i, col.set(color))
  })
  posts.castShadow = posts.receiveShadow = true
  group.add(posts)
  return group
}

export function createSigns(road, materials) {
  const group = new T.Group()
  group.name = 'Highway furniture'
  const side = road.route.id === 'big-sur' ? 1 : -1
  const box = new T.BoxGeometry()
  const paintMetal = new T.MeshStandardMaterial({ metalness: .26, roughness: .54 })
  const plate = new T.MeshLambertMaterial({ map: signMap(road.route, road.length) })
  const chunks = new Map()
  const last = Math.ceil(road.length / sectionLength) - 1
  let loaded = -1

  function release(i) {
    const chunk = chunks.get(i)
    group.remove(chunk)
    for (const obj of chunk.children) {
      if (obj.isInstancedMesh) obj.dispose()
      else obj.geometry.dispose()
    }
    chunks.delete(i)
  }
  group.userData.update = s => {
    const at = Math.max(0, Math.min(last, Math.floor(s / sectionLength)))
    if (loaded === at) return
    loaded = at
    // Keep two sections on each side for free-ride U-turns, including on
    // long GPX imports. Furthest unloaded section is at least 480 m away.
    for (const i of chunks.keys()) if (Math.abs(i - at) > 2) release(i)
    for (let i = Math.max(0, at - 2); i <= Math.min(last, at + 2); i++) {
      if (chunks.has(i)) continue
      const chunk = section(road, i * sectionLength, Math.min((i + 1) * sectionLength, road.length),
        side, materials, box, paintMetal, plate)
      chunks.set(i, chunk)
      group.add(chunk)
    }
  }
  group.userData.dispose = () => {
    for (const i of chunks.keys()) release(i)
    box.dispose()
    paintMetal.dispose()
    plate.map.dispose()
    plate.dispose()
  }
  group.userData.update(0)
  return group
}
