// Shapes made in code. Seeded, so every player sees the same ones. Visual only: colliders don't change.
import * as THREE from '../lib/three.module.min.js'

function rand(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const paintable = () => new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })

/** Joins [geometry, colour] pairs into one mesh's worth; a colour may depend on the point. */
function merge(parts) {
  const pos = [], col = [], v = new THREE.Vector3(), c = new THREE.Color()
  for (const [geometry, colour] of parts) {
    const p = (geometry.index ? geometry.toNonIndexed() : geometry).attributes.position
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i)
      pos.push(v.x, v.y, v.z)
      c.set(typeof colour === 'function' ? colour(v) : colour)
      col.push(c.r, c.g, c.b)
    }
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  out.computeVertexNormals()
  return out
}

/** A ball pushed in and out. Equal points move equally, so it stays closed. */
function lump(radius, detail, amount, random) {
  const g = new THREE.IcosahedronGeometry(radius, detail), p = g.attributes.position, v = new THREE.Vector3()
  const wave = [0, 1, 2].map(() => [2 + random() * 3, random() * 6.28])
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    const n = wave.reduce((sum, [f, o], axis) => sum + Math.sin(v.getComponent(axis) / radius * f + o), 0) / 3
    v.multiplyScalar(1 + n * amount)
    p.setXYZ(i, v.x, v.y, v.z)
  }
  return g
}

export function rockGeometry(seed, detail = 2) {
  const g = lump(0.95, detail, 0.3, rand(seed)), p = g.attributes.position
  for (let i = 0; i < p.count; i++) p.setY(i, Math.max(p.getY(i), -0.45)) // flat underside
  const stone = new THREE.Color(0xb9afa6)
  // darker towards the ground and in the hollows
  return merge([[g, (v) => stone.clone().multiplyScalar((0.6 + 0.4 * Math.min(1, (v.y + 0.45) / 1.1)) * Math.min(1, v.length() / 0.95) ** 2)]])
}

export function treeGeometry(seed, leaf) {
  const random = rand(seed), green = new THREE.Color(leaf)
  const parts = [[new THREE.CylinderGeometry(0.12, 0.3, 1.5, 7, 1, true).translate(0, 0.75, 0), 0x6b4a3d]]
  for (const [x, y, z, size] of [[0, 2.35, 0, 0.85], [0.55, 1.8, 0.15, 0.6], [-0.5, 1.9, -0.2, 0.62], [0.05, 1.75, -0.5, 0.55]]) {
    const crown = lump(size, 1, 0.22, random).translate(x + (random() - 0.5) * 0.2, y, z + (random() - 0.5) * 0.2)
    parts.push([crown, (v) => green.clone().multiplyScalar(0.55 + 0.3 * Math.max(0, v.y - 1.2))]) // shaded below, lit on top
  }
  return merge(parts)
}

/** One draw call for many copies. spots: [x, y, z, turn, size] */
export function scatter(geometry, spots) {
  const mesh = new THREE.InstancedMesh(geometry, paintable(), spots.length), o = new THREE.Object3D()
  spots.forEach(([x, y, z, turn, size], i) => {
    o.position.set(x, y, z)
    o.rotation.y = turn
    o.scale.setScalar(size)
    o.updateMatrix()
    mesh.setMatrixAt(i, o.matrix)
  })
  mesh.computeBoundingSphere()
  return mesh
}

/** Pebbles round the shore and three clumps of reeds. */
export function lakeBank({ x, z, radius }) {
  const random = rand(7)
  const spot = (angle, out, y, size) => [x + Math.cos(angle) * out, y, z + Math.sin(angle) * out, random() * 6.28, size]
  const pebbles = Array.from({ length: 46 }, (_, i) => spot(i / 46 * 6.283 + random() * 0.1, radius + 0.25 + random() * 0.5, 0.05, 0.16 + random() * 0.22))
  const reeds = [0.6, 2.7, 4.6].flatMap((a) => Array.from({ length: 22 }, () => spot(a + (random() - 0.5) * 0.6, radius - 0.2 + random() * 0.9, 0, 0.6 + random() * 0.7)))
  const blade = merge([[new THREE.ConeGeometry(0.05, 1, 3).translate(0, 0.5, 0), (v) => (v.y > 0.6 ? 0xa9b85a : 0x5f7d36)]])
  return [scatter(rockGeometry(3, 0), pebbles), scatter(blade, reeds)]
}

/** The start gate: two lattice towers, a truss across and a chequered banner, in one draw call. */
export function startGate(width, height, x, y, z, turn) {
  const parts = [], steel = 0xd9dde4
  const strut = (a, b, thick = 0.12) => {
    const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), along = to.clone().sub(from)
    const g = new THREE.BoxGeometry(thick, thick, along.length())
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), along.normalize()))
    parts.push([g.translate(...from.add(to).multiplyScalar(0.5).toArray()), steel])
  }
  for (const side of [-1, 1]) {
    const c = side * (width / 2 - 0.6)
    for (const dx of [-0.5, 0.5]) for (const dz of [-0.5, 0.5]) strut([c + dx, 0, dz], [c + dx, height, dz], 0.2)
    for (let k = 0; k < 4; k++) for (const s of [-0.5, 0.5]) {
      const low = k * height / 4, high = (k + 1) * height / 4
      strut([c - 0.5, low, s], [c + 0.5, high, s])
      strut([c - 0.5, high, s], [c + 0.5, high, s])
      strut([c + s, high, -0.5], [c + s, high, 0.5])
    }
  }
  const top = height, under = height - 1.1, span = width - 1.2
  for (const dz of [-0.5, 0.5]) {
    for (const h of [top, under]) strut([-span / 2, h, dz], [span / 2, h, dz], 0.2)
    for (let i = 0; i < 9; i++) {
      const left = -span / 2 + i * span / 9
      strut([left, under, dz], [left + span / 18, top, dz])
      strut([left + span / 18, top, dz], [left + span / 9, under, dz])
    }
  }
  const tile = (width - 2.4) / 16
  for (let i = 0; i < 16; i++) for (let row = 0; row < 2; row++) {
    parts.push([new THREE.BoxGeometry(tile, 0.45, 0.1).translate(-width / 2 + 1.2 + (i + 0.5) * tile, under - 0.33 - row * 0.45, 0), (i + row) % 2 ? 0x2a2233 : 0xf4f1ea])
  }
  const mesh = new THREE.Mesh(merge(parts), paintable())
  mesh.position.set(x, y, z)
  mesh.rotation.y = turn
  return mesh
}

/** Upright ribs down both long sides of a shipping container. */
export function ribs(w, d, h, alongX) {
  const long = alongX ? w : d, parts = []
  for (let a = -long / 2 + 0.45; a < long / 2 - 0.3; a += 0.55) for (const side of [-1, 1]) {
    const off = side * ((alongX ? d : w) / 2 + 0.03)
    parts.push([new THREE.BoxGeometry(alongX ? 0.18 : 0.07, h * 0.74, alongX ? 0.07 : 0.18).translate(alongX ? a : off, h * 0.55, alongX ? off : a), 0xffffff])
  }
  return merge(parts)
}
