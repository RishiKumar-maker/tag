import { NATURE } from './natureData.js'

// Autumn Grove: where everything stands. Plain numbers, no three.js, and nothing random
// beyond a seeded generator, so every player in a room builds the identical grove and
// tools/test-autumn.mjs and tools/preview-map.mjs can run it in Node.
//
// Shape: a round clearing (the drivable area) with a giant maple in the middle, scattered
// trees and rocks to weave around, a lake, a dirt path looping through it, and a wall of
// forest all round it that the car never reaches (the bounds stop it first).

export const GROVE = {
  radius: 46, // drivable circle
  cameraRadius: 50.5, // the camera may not go further out than this (it would sit inside the trees)
  spawnRadius: 8.5, // everyone starts on this ring round the giant maple
  ground: 56, // the painted ground texture covers a square of +-56 m
}

// The light, in one place so the preview tool and the map agree. three.js lights are physically scaled
// (a plain surface shows about albedo x intensity / pi), so these are higher than they look.
export const GROVE_LIGHT = { sky: 0xfff0dc, ground: 0x8f8a55, hemiI: 2.0, sun: 0xffc98a, sunI: 1.9 }

const TAU = Math.PI * 2

/** The minimap is a picture of the whole grove seen from straight above: assets/maps/grove_minimap.jpg, made by
 * `node tools/preview-map.mjs grove --minimap`. It shows the world square +-halfSize m, x to the right, z down. */
export const GROVE_MINIMAP = { file: 'assets/maps/grove_minimap.jpg', halfSize: 54 }
const polar = (r, deg) => ({ x: r * Math.cos((deg * Math.PI) / 180), z: r * Math.sin((deg * Math.PI) / 180) })

function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Distance from point (px, pz) to the segment a-b. */
function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax
  const dz = bz - az
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)))
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t))
}

/** Distance from a point to the nearest dirt path (all polylines). */
export function pathDistance(paths, px, pz) {
  let best = Infinity
  for (const p of paths) {
    const pts = p.points
    for (let i = 0; i < pts.length - 1; i++) best = Math.min(best, segDist(px, pz, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]) - p.width / 2)
    if (p.closed) best = Math.min(best, segDist(px, pz, pts[pts.length - 1][0], pts[pts.length - 1][1], pts[0][0], pts[0][1]) - p.width / 2)
  }
  return best
}

// species mixes. Each tree is picked by angle so the grove has patches of colour:
// gold birches to the east, red maples to the west, a mixed side to the south.
const SECTORS = [
  { at: 20, ids: { birch_a: 3, birch_b: 3, maple_m: 1, oak_a: 1 } },
  { at: 150, ids: { maple_m: 3, maple_l: 3, maple_s: 2, birch_a: 1 } },
  { at: 270, ids: { maple_l: 2, pine_a: 2, pine_b: 2, oak_a: 2, birch_b: 1 } },
]
const angDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180)

function pickSpecies(rand, angleDeg, table) {
  const w = {}
  let sum = 0
  for (const s of SECTORS) {
    const k = Math.max(0, 1 - angDiff(angleDeg, s.at) / 110) // fades out over 110 degrees
    for (const [id, v] of Object.entries(s.ids)) {
      if (table && !(id in table)) continue
      w[id] = (w[id] || 0) + v * k
      sum += v * k
    }
  }
  let r = rand() * (sum || 1)
  for (const [id, v] of Object.entries(w)) { r -= v; if (r <= 0) return id }
  return Object.keys(w)[0] || 'maple_m'
}

const LITTER = { maple: [0.74, 0.34, 0.17], birch: [0.86, 0.66, 0.22], oak: [0.55, 0.58, 0.25], pine: [0.55, 0.42, 0.22] }
const litterOf = (id) => LITTER[id.split('_')[0]] || LITTER.oak

/** Full-size and "lite" (far-away, fewer triangles) versions of the species used. */
const LITE = { maple_m: 'maple_m_lite', maple_l: 'maple_l_lite', birch_a: 'birch_a_lite', birch_b: 'birch_b_lite', pine_b: 'pine_b_lite', maple_s: 'maple_s', pine_a: 'pine_a', oak_a: 'oak_a' }

export function buildGroveLayout() {
  const R = GROVE.radius
  const rand = rng(20261217)
  const between = (a, b) => a + (b - a) * rand()

  // ---- the dirt paths (also used to keep trees and grass off them)
  const loop = []
  for (let k = 0; k < 72; k++) {
    const a = (k / 72) * TAU
    const r = 27 + 2.4 * Math.sin(3 * a + 0.8) + 1.4 * Math.sin(5 * a + 2.1)
    loop.push([r * Math.cos(a), r * Math.sin(a)])
  }
  const spoke = (deg, wob) => {
    const pts = []
    for (let k = 0; k <= 12; k++) {
      const t = k / 12
      const r = 3.5 + t * 22
      const a = ((deg + wob * Math.sin(t * 3.1)) * Math.PI) / 180
      pts.push([r * Math.cos(a), r * Math.sin(a)])
    }
    return pts
  }
  const trail = []
  for (let k = 0; k <= 10; k++) {
    const t = k / 10
    const r = 26 + t * (R + 18 - 26)
    const a = ((330 + 6 * Math.sin(t * 4)) * Math.PI) / 180
    trail.push([r * Math.cos(a), r * Math.sin(a)])
  }
  const paths = [
    { points: loop, closed: true, width: 4.6 },
    { points: spoke(20, 9), closed: false, width: 4.0 },
    { points: spoke(140, -8), closed: false, width: 4.0 },
    { points: spoke(262, 10), closed: false, width: 4.0 },
    { points: trail, closed: false, width: 4.6 },
  ]
  const onPath = (x, z, margin = 0) => pathDistance(paths, x, z) < margin

  const colliders = []
  const trees = []
  const rocks = []

  // ---- the giant maple in the middle
  const hero = { id: 'maple_l', x: 0, z: 0, rotY: 0.6, scale: 2.9, tint: [1, 1, 1] }
  trees.push(hero)
  colliders.push({ x: 0, z: 0, radius: Math.max(0.6, NATURE.maple_l.trunk * hero.scale * 1.1) })

  // ---- the lake: shallow water you can drive straight through. It slows the car and loosens its grip
  // (a "ground zone", see zoneAt in maps.js), so it is a place to splash and slide, not a wall.
  // The trail crosses it, like a ford.
  const lake = { ...polar(24.5, 205), radius: 7 }
  const zones = [{ kind: 'water', shape: 'circle', x: lake.x, z: lake.z, radius: lake.radius, speed: 0.68, grip: 0.42, shore: 2 }]
  const inLake = (x, z, extra = 0) => Math.hypot(x - lake.x, z - lake.z) < lake.radius + extra

  // ---- rock clusters. Rocks in a cluster touch or overlap, so each cluster is one boulder with no
  // slot a car could wedge into; clusters stay clear of the spawn ring and of each other
  const clusters = [[18, 75], [31, 118], [34, 252], [17, 312], [37, 8], [21, 160], [36, 40], [15, 100], [37, 190], [36, 292]]
  const rockIds = ['rock_1', 'rock_2', 'rock_3', 'rock_4']
  for (const [r, deg] of clusters) {
    const c = polar(r, deg)
    if (onPath(c.x, c.z, 3.6) || inLake(c.x, c.z, 4)) continue // boulders sit beside the trails and the lake, not on them
    const want = 2 + Math.floor(rand() * 2)
    const placed = []
    for (let i = 0; i < want; i++) {
      const id = rockIds[Math.floor(rand() * rockIds.length)]
      const scale = between(1.5, 2.2)
      const rr = Math.max(0.8, NATURE[id].canopy * scale * 0.95)
      let spot = i === 0 ? { x: c.x, z: c.z } : null
      for (let tries = 0; !spot && tries < 40; tries++) {
        const a = rand() * TAU
        const off = (placed[0].radius + rr) * 0.8 // overlaps the first rock by a fifth
        const x = c.x + Math.cos(a) * off
        const z = c.z + Math.sin(a) * off
        if (placed.every((q) => Math.hypot(x - q.x, z - q.z) - q.radius - rr <= 0.3)) spot = { x, z }
      }
      if (!spot) continue
      placed.push({ ...spot, radius: rr })
      rocks.push({ id, x: spot.x, z: spot.z, rotY: rand() * TAU, scale })
      colliders.push({ x: spot.x, z: spot.z, radius: rr })
    }
  }

  // ---- inner trees: dart throwing, so there is always room to drive between them
  const MIN_TREE_GAP = 10.5
  const innerTarget = 23
  const clear = (x, z, r, extra = 0) => colliders.every((c) => Math.hypot(x - c.x, z - c.z) - c.radius - r >= 6.5 + extra)
  for (let tries = 0; trees.length < innerTarget + 1 && tries < 6000; tries++) {
    const a = rand() * TAU
    const r = between(14, R - 7)
    const x = r * Math.cos(a)
    const z = r * Math.sin(a)
    const deg = (a * 180) / Math.PI
    const id = pickSpecies(rand, deg, null)
    const n = NATURE[id]
    const target = id.startsWith('pine') ? between(12, 16) : between(10, 14)
    const scale = Math.min(3.4, target / n.height)
    const rad = Math.max(0.5, n.trunk * scale * 1.05)
    if (trees.slice(1).some((t) => Math.hypot(x - t.x, z - t.z) < MIN_TREE_GAP)) continue
    if (!clear(x, z, rad)) continue
    if (onPath(x, z, rad + 0.8) || inLake(x, z, rad + 2.5)) continue
    trees.push({ id, x, z, rotY: rand() * TAU, scale, tint: tintFor(rand) })
    colliders.push({ x, z, radius: rad })
  }

  // ---- the forest wall: two rings of "lite" trees beyond the bounds (never reachable by a car)
  const forest = []
  const ring = (count, rMin, rMax, heightMin, heightMax, ids) => {
    for (let k = 0; k < count; k++) {
      const a = ((k + between(-0.3, 0.3)) / count) * TAU
      const r = between(rMin, rMax)
      const x = r * Math.cos(a)
      const z = r * Math.sin(a)
      if (onPath(x, z, 2.6) && r < R + 20) continue // keep the trail into the woods open
      const deg = (a * 180) / Math.PI
      const id = pickSpecies(rand, deg, ids)
      const n = NATURE[id]
      const scale = Math.min(4.2, between(heightMin, heightMax) / n.height)
      forest.push({ id, x, z, rotY: rand() * TAU, scale, tint: tintFor(rand) })
    }
  }
  // species are picked from the full-size ids (so the sizes below use the real heights),
  // then swapped for their lighter copies
  ring(40, R + 2.6, R + 5.8, 15, 20, { maple_m: 1, maple_l: 1, birch_a: 1, birch_b: 1, pine_b: 1 })
  ring(20, R + 9, R + 13.5, 17, 24, { maple_l: 1, birch_b: 1, pine_b: 1, pine_a: 1, maple_m: 1 })
  for (const t of forest) t.id = LITE[t.id] || t.id

  // ---- undergrowth
  const bushes = []
  const flowers = []
  const grass = []
  // a hedge just beyond the boundary, so the wall of trees has a soft green foot
  for (let k = 0; k < 32; k++) {
    const a = ((k + between(-0.4, 0.4)) / 32) * TAU
    const r = R + between(0.6, 2.4)
    const x = r * Math.cos(a)
    const z = r * Math.sin(a)
    if (onPath(x, z, 2.2)) continue
    bushes.push({ id: rand() < 0.35 ? 'bush_flower' : 'bush_a', x, z, rotY: rand() * TAU, scale: between(1.4, 2.4) })
  }
  // bushes hugging the trunks and rocks
  for (const t of trees.slice(1, 11)) {
    const a = rand() * TAU
    const d = NATURE[t.id].trunk * t.scale + between(1.0, 1.7)
    bushes.push({ id: rand() < 0.4 ? 'bush_flower' : 'bush_a', x: t.x + Math.cos(a) * d, z: t.z + Math.sin(a) * d, rotY: rand() * TAU, scale: between(0.9, 1.4) })
  }
  // flower patches
  const flowerIds = ['flower_2', 'flower_3', 'flower_4', 'flower_5', 'plant_flowers']
  const patches = [[15, 40], [22, 98], [30, 168], [14, 235], [33, 285], [22, 350], [38, 58], [40, 215]]
  for (const [pr, pd] of patches) {
    const c = polar(pr, pd)
    const kind = flowerIds[Math.floor(rand() * flowerIds.length)]
    for (let i = 0; i < 8; i++) {
      const a = rand() * TAU
      const d = Math.sqrt(rand()) * 3.2
      const x = c.x + Math.cos(a) * d
      const z = c.z + Math.sin(a) * d
      if (Math.hypot(x, z) > R - 1.5 || onPath(x, z, 0.4) || inLake(x, z, 0.4) || !colliderFree(colliders, x, z, 0.6)) continue
      flowers.push({ id: rand() < 0.7 ? kind : flowerIds[Math.floor(rand() * flowerIds.length)], x, z, rotY: rand() * TAU, scale: between(1.4, 2.2) })
    }
  }
  // a ring of flowers around the lake
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * TAU + rand() * 0.3
    const d = lake.radius + between(0.9, 2.4)
    flowers.push({ id: flowerIds[Math.floor(rand() * flowerIds.length)], x: lake.x + Math.cos(a) * d, z: lake.z + Math.sin(a) * d, rotY: rand() * TAU, scale: between(1.4, 2.0) })
  }
  // grass tufts everywhere there is no path
  for (let tries = 0, made = 0; made < 150 && tries < 3000; tries++) {
    const a = rand() * TAU
    const r = Math.sqrt(rand()) * (R - 0.5)
    const x = r * Math.cos(a)
    const z = r * Math.sin(a)
    if (onPath(x, z, 0.8) || Math.hypot(x - lake.x, z - lake.z) < lake.radius + 0.3 || !colliderFree(colliders, x, z, 0.3)) continue
    grass.push({ id: rand() < 0.9 ? 'grass_small' : 'grass_large', x, z, rotY: rand() * TAU, scale: between(1.6, 2.8) })
    made++
  }

  // ---- item boxes: along the loop, clear of every obstacle
  const items = []
  for (let k = 0; k < 8; k++) {
    const a0 = ((k + 0.5) / 8) * TAU
    for (let shift = 0; shift < 14; shift++) {
      const a = a0 + (shift % 2 ? 1 : -1) * Math.ceil(shift / 2) * 0.05
      const i0 = Math.round(((a % TAU + TAU) % TAU) / TAU * 72) % 72
      const [x, z] = loop[i0]
      if (!inLake(x, z, 1.5) && colliders.every((c) => Math.hypot(x - c.x, z - c.z) - c.radius >= 3.2)) { items.push({ x, z }); break }
    }
  }

  return { radius: R, lake, zones, paths, hero, trees, forest, rocks, bushes, flowers, grass, items, colliders }
}

function tintFor(rand) {
  const k = 0.84 + rand() * 0.16 // brightness only: the leaf colour itself comes from the texture
  return [k, k * (0.95 + rand() * 0.05), k * (0.9 + rand() * 0.1)]
}

function colliderFree(colliders, x, z, margin) {
  return colliders.every((c) => Math.hypot(x - c.x, z - c.z) - c.radius >= margin)
}

/** Where player i of n starts: a ring round the giant maple, all facing the same way round it. */
export function groveSpawn(i, n) {
  const angle = (i / n) * TAU
  return { x: Math.cos(angle) * GROVE.spawnRadius, z: Math.sin(angle) * GROVE.spawnRadius, heading: -angle }
}

// ------------------------------------------------------------------ the ground
// Painted into a plain RGBA array (so a test and the preview can use it without a canvas).
// Pixel (col, row) of an N x N image is world x = -G + 2G (col + .5) / N and z = G - 2G (row + .5) / N,
// which is exactly how a PlaneGeometry rotated flat shows an un-flipped DataTexture.

const hash2 = (x, y) => {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
function vnoise(x, y) {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const xf = x - xi
  const yf = y - yi
  const u = xf * xf * (3 - 2 * xf)
  const v = yf * yf * (3 - 2 * yf)
  const a = hash2(xi, yi)
  const b = hash2(xi + 1, yi)
  const c = hash2(xi, yi + 1)
  const d = hash2(xi + 1, yi + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}
const fbm = (x, y) => vnoise(x, y) * 0.55 + vnoise(x * 2.1, y * 2.1) * 0.3 + vnoise(x * 4.3, y * 4.3) * 0.15

const GRASS_A = [0.55, 0.69, 0.33]
const GRASS_B = [0.42, 0.58, 0.27]
const GRASS_DRY = [0.74, 0.67, 0.33]
const DIRT = [0.82, 0.69, 0.47]
const DIRT_EDGE = [0.68, 0.55, 0.36]
const MOSS = [0.27, 0.38, 0.2]
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

export function paintGroveGround(layout, size = 768) {
  const G = GROVE.ground
  const px = new Float32Array(size * size * 3)
  const toX = (c) => -G + (2 * G * (c + 0.5)) / size
  const toZ = (r) => G - (2 * G * (r + 0.5)) / size
  // 1. grass with broad patches of lighter, drier grass and darker moss under the wall of trees
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const x = toX(c)
      const z = toZ(r)
      const n = fbm(x * 0.09 + 11, z * 0.09 + 5)
      const m = fbm(x * 0.35 + 3, z * 0.35 + 17)
      let col = mix(GRASS_B, GRASS_A, Math.min(1, n * 1.35))
      col = mix(col, GRASS_DRY, Math.max(0, fbm(x * 0.05 + 40, z * 0.05 - 9) - 0.55) * 1.6)
      const sp = (m - 0.5) * 0.12 // fine speckle
      const edge = Math.max(0, Math.min(1, (Math.hypot(x, z) - (layout.radius - 6)) / 9))
      col = mix(col, MOSS, edge * 0.7)
      const i = (r * size + c) * 3
      px[i] = col[0] + sp; px[i + 1] = col[1] + sp; px[i + 2] = col[2] + sp
    }
  }
  const splat = (cx, cz, rad, fn) => {
    const c0 = Math.max(0, Math.floor(((cx - rad + G) / (2 * G)) * size))
    const c1 = Math.min(size - 1, Math.ceil(((cx + rad + G) / (2 * G)) * size))
    const r0 = Math.max(0, Math.floor(((G - (cz + rad)) / (2 * G)) * size))
    const r1 = Math.min(size - 1, Math.ceil(((G - (cz - rad)) / (2 * G)) * size))
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) fn((r * size + c) * 3, toX(c), toZ(r))
  }
  const blend = (i, col, a) => { px[i] += (col[0] - px[i]) * a; px[i + 1] += (col[1] - px[i + 1]) * a; px[i + 2] += (col[2] - px[i + 2]) * a }
  // 2. fallen leaves under every tree, in that tree's colour
  const litter = (t, wide) => {
    const n = NATURE[t.id]
    const rad = Math.max(2.2, n.canopy * t.scale * wide)
    const col = litterOf(t.id)
    splat(t.x, t.z, rad * 1.25, (i, x, z) => {
      const d = Math.hypot(x - t.x, z - t.z) / rad
      if (d >= 1.25) return
      const speck = vnoise(x * 3.1 + 7, z * 3.1 + 2) > 0.38 ? 1 : 0.35 // leaves lie in drifts, not an even coat
      blend(i, col, Math.max(0, 1 - d * 0.85) * 0.8 * speck)
    })
  }
  for (const t of layout.trees) litter(t, 0.62)
  for (const t of layout.forest) if (Math.hypot(t.x, t.z) < layout.radius + 12) litter(t, 0.5)
  // 3. the dirt paths, with a worn middle and a soft edge. Every pixel takes its distance to the
  // nearest path first and is blended once, so joins between segments leave no beads.
  const tmin = new Float32Array(size * size).fill(Infinity)
  for (const p of layout.paths) {
    const pts = p.closed ? [...p.points, p.points[0]] : p.points
    for (let k = 0; k < pts.length - 1; k++) {
      const [ax, az] = pts[k]
      const [bx, bz] = pts[k + 1]
      const rad = p.width / 2 + 1.8
      splat((ax + bx) / 2, (az + bz) / 2, Math.hypot(bx - ax, bz - az) / 2 + rad, (i, x, z) => {
        const d = segDist(x, z, ax, az, bx, bz)
        if (d > rad) return
        const t = (d + (vnoise(x * 1.7, z * 1.7) - 0.5) * 0.7) / (p.width / 2)
        if (t < tmin[i / 3]) tmin[i / 3] = t
      })
    }
  }
  for (let k = 0; k < tmin.length; k++) {
    const t = tmin[k]
    const i = k * 3
    if (t < 0.55) blend(i, DIRT, 0.95)
    else if (t < 1) blend(i, mix(DIRT, DIRT_EDGE, (t - 0.55) / 0.45), 0.9)
    else if (t < 1.7) blend(i, DIRT_EDGE, Math.max(0, 1 - (t - 1) * 1.45) * 0.55)
  }
  // 4. a darker, wetter rim round the lake
  splat(layout.lake.x, layout.lake.z, layout.lake.radius + 3, (i, x, z) => {
    const d = Math.hypot(x - layout.lake.x, z - layout.lake.z) - layout.lake.radius
    if (d < 2.4) blend(i, [0.36, 0.34, 0.2], Math.max(0, 1 - d / 2.4) * 0.85)
  })
  const out = new Uint8Array(size * size * 4)
  for (let k = 0, o = 0; k < px.length; k += 3, o += 4) {
    out[o] = Math.max(0, Math.min(255, px[k] * 255))
    out[o + 1] = Math.max(0, Math.min(255, px[k + 1] * 255))
    out[o + 2] = Math.max(0, Math.min(255, px[k + 2] * 255))
    out[o + 3] = 255
  }
  return out
}

/** A short fingerprint of everything the minimap picture shows (every tree, rock, plant, the lake, the trails and the
 * light), so a test can tell when the picture is out of date and needs regenerating. */
export function layoutFingerprint(layout) {
  const r = (n) => Math.round(n * 100)
  const parts = [JSON.stringify(GROVE_LIGHT)]
  for (const k of ['trees', 'forest', 'rocks', 'bushes', 'flowers', 'grass']) for (const t of layout[k]) parts.push(`${t.id}:${r(t.x)}:${r(t.z)}:${r(t.scale)}`)
  parts.push(`lake:${r(layout.lake.x)}:${r(layout.lake.z)}:${r(layout.lake.radius)}`)
  for (const p of layout.paths) for (const [x, z] of p.points) parts.push(`${r(x)}:${r(z)}`)
  let h = 0x811c9dc5 // FNV-1a
  for (const ch of parts.join('|')) { h ^= ch.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0 }
  return h.toString(16).padStart(8, '0')
}
