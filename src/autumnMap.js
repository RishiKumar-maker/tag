import * as THREE from '../lib/three.module.min.js'
import { buildGroveLayout, paintGroveGround, groveSpawn, GROVE, GROVE_LIGHT, GROVE_MINIMAP } from './autumnLayout.js'
import { NATURE } from './natureData.js'
import { loadNaturePack, placeNature, updateNature } from './natureProps.js'

// Autumn Grove (map id 'grove'). The layout lives in autumnLayout.js (plain numbers, tested);
// this file turns it into three.js objects. It follows the same contract as the other maps
// (see the comment above MAP_BUILDERS in scene.js).

const HORIZON = 0xf8d3a6 // sky at the horizon, and the fog, so distant trees melt into warm haze
const ZENITH = 0x7fa6d8
const LEAF_COLOURS = [0xd9622b, 0xc8441e, 0xe8a32c, 0xf0c640, 0xb5471f, 0xe07a30]
const SECTORS = 6 // the forest wall is split into this many wedges, so the camera can skip the ones behind it

export function buildAutumnMap(s) {
  const scene = s.scene
  const layout = buildGroveLayout()

  // ---- what the rest of the game needs to know about this map
  s.bounds = { shape: 'circle', radius: GROVE.radius }
  s.colliders = layout.colliders
  s.minimapBackdrop = { url: GROVE_MINIMAP.file, halfSize: GROVE_MINIMAP.halfSize } // the overhead picture, see tools/preview-map.mjs --minimap
  s.zones = layout.zones // the lake: shallow water you drive through (slower, less grip)
  s.spawnPoint = groveSpawn
  s.cameraBounds = { radius: GROVE.cameraRadius }
  s.followHeight = 4.7
  s.followDistance = 7.7
  s.cameraMinY = 2.2
  s.camera.far = 230
  s.camera.updateProjectionMatrix()

  scene.background = new THREE.Color(HORIZON)
  scene.fog = new THREE.Fog(HORIZON, 52, 160)

  // ---- light: low golden sun, warm sky light from above, olive bounce from the ground
  scene.add(new THREE.HemisphereLight(GROVE_LIGHT.sky, GROVE_LIGHT.ground, GROVE_LIGHT.hemiI))
  const sun = new THREE.DirectionalLight(GROVE_LIGHT.sun, GROVE_LIGHT.sunI)
  sun.position.set(-30, 26, -22)
  scene.add(sun)

  buildSky(scene)
  buildGround(scene, layout)
  const lake = buildLake(scene, layout.lake)
  buildBlobShadows(scene, layout)
  const leaves = buildFallingLeaves(scene)

  for (const it of layout.items) s._addItemBox(it.x, it.z)

  // ---- trees and plants come from the GLB pack, which loads in the background. The game waits
  // for `assetsReady` before it starts a round (with a time limit), so the first frame is complete.
  s.natureInfo = { triangles: 0, fallback: false }
  s.assetsReady = loadNaturePack().then((pack) => {
    const sector = (p) => Math.floor((((Math.atan2(p.z, p.x) / (Math.PI * 2)) % 1) + 1) % 1 * SECTORS)
    const inner = [layout.hero, ...layout.trees.slice(1), ...layout.rocks, ...layout.bushes, ...layout.flowers, ...layout.grass]
    const a = placeNature(scene, pack, inner)
    const b = placeNature(scene, pack, layout.forest, { chunk: sector })
    s.natureInfo = { triangles: a.triangles + b.triangles, fallback: pack.fallback }
    s.mapAnimators.push((dt, elapsed) => updateNature(pack, elapsed, s.reducedMotion))
  })

  s.mapAnimators.push((dt, elapsed) => {
    if (s.reducedMotion) return
    leaves.update(dt, elapsed)
    lake.update(elapsed)
  })
}

// -------------------------------------------------------------------- sky
function buildSky(scene) {
  const geo = new THREE.SphereGeometry(210, 24, 14)
  const top = new THREE.Color(ZENITH)
  const horizon = new THREE.Color(HORIZON)
  const colours = []
  const p = geo.attributes.position
  const c = new THREE.Color()
  for (let i = 0; i < p.count; i++) {
    const t = Math.max(0, Math.min(1, p.getY(i) / 210))
    c.copy(horizon).lerp(top, Math.pow(t, 0.6))
    colours.push(c.r, c.g, c.b)
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3))
  const dome = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }))
  dome.renderOrder = -10
  scene.add(dome)
}

// ----------------------------------------------------------------- ground
function buildGround(scene, layout) {
  // far moss under the whole forest so it never floats, then the painted clearing on top
  const far = new THREE.Mesh(new THREE.CircleGeometry(200, 40), new THREE.MeshLambertMaterial({ color: 0x55703a }))
  far.rotation.x = -Math.PI / 2
  far.position.y = -0.02
  scene.add(far)

  const size = 640 // 0.17 m per pixel: soft and smooth, and it paints in about a sixth of a second
  const tex = new THREE.DataTexture(paintGroveGround(layout, size), size, size, THREE.RGBAFormat)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.generateMipmaps = true
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.anisotropy = 4
  tex.needsUpdate = true
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(GROVE.ground * 2, GROVE.ground * 2), new THREE.MeshLambertMaterial({ map: tex }))
  ground.rotation.x = -Math.PI / 2 // so pixel (col, row) is x = -G + 2G (col + .5) / N, z = G - 2G (row + .5) / N
  scene.add(ground)
}

// ------------------------------------------------------------------- lake
// Shallow water: three discs (pale shallows, mid blue, a deeper heart), a ring of foam at the
// shore, and slow rings spreading over it. Unlit, so the colours stay clear whatever the light does.
function buildLake(scene, lake) {
  const disc = (radius, y, color, opacity) => {
    const m = new THREE.Mesh(
      new THREE.CircleGeometry(radius, 48),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
    )
    m.rotation.x = -Math.PI / 2
    m.position.set(lake.x, y, lake.z)
    scene.add(m)
    return m
  }
  disc(lake.radius + 0.15, 0.045, 0xa6dfd6, 0.92)
  disc(lake.radius * 0.8, 0.05, 0x73bfd2, 0.9)
  disc(lake.radius * 0.5, 0.055, 0x4f9fc4, 0.9)
  const foam = new THREE.Mesh(
    new THREE.RingGeometry(lake.radius - 0.35, lake.radius + 0.45, 48),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4, depthWrite: false }),
  )
  foam.rotation.x = -Math.PI / 2
  foam.position.set(lake.x, 0.06, lake.z)
  scene.add(foam)

  // slow rings spreading over the water
  const ringGeo = new THREE.RingGeometry(0.92, 1, 32)
  const rings = []
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }))
    m.rotation.x = -Math.PI / 2
    const a = (i / 4) * Math.PI * 2 + 0.6
    m.userData = { cx: lake.x + Math.cos(a) * lake.radius * 0.4, cz: lake.z + Math.sin(a) * lake.radius * 0.4, phase: i * 1.7 }
    m.position.set(m.userData.cx, 0.07, m.userData.cz)
    scene.add(m)
    rings.push(m)
  }
  return {
    update(elapsed) {
      for (const m of rings) {
        const t = ((elapsed * 0.3 + m.userData.phase) % 3) / 3 // 0..1, then it starts again
        m.scale.setScalar(0.3 + t * 3.2)
        m.material.opacity = (1 - t) * 0.5
      }
    },
  }
}

// ---------------------------------------------------------- soft shadows
// No real-time shadows in this game, so every tree and rock gets a soft dark disc on the ground.
function buildBlobShadows(scene, layout) {
  const n = 32
  const data = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const d = Math.hypot((x + 0.5) / n - 0.5, (y + 0.5) / n - 0.5) * 2
      const a = Math.max(0, 1 - d)
      data[(y * n + x) * 4 + 3] = Math.round(255 * a * a * (3 - 2 * a))
    }
  }
  const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat)
  tex.needsUpdate = true
  const list = []
  for (const t of [layout.hero, ...layout.trees.slice(1)]) list.push({ x: t.x, z: t.z, r: Math.min(11, NATURE[t.id].canopy * t.scale * 0.85) })
  for (const t of layout.rocks) list.push({ x: t.x, z: t.z, r: NATURE[t.id].canopy * t.scale * 1.15 })
  const mesh = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: tex, color: 0x1b1409, transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    list.length,
  )
  const d = new THREE.Object3D()
  list.forEach((s, i) => {
    d.position.set(s.x + s.r * 0.22, 0.035, s.z + s.r * 0.18) // the sun is low in the north-west, so shadows fall south-east
    d.scale.set(s.r, 1, s.r)
    d.updateMatrix()
    mesh.setMatrixAt(i, d.matrix)
  })
  mesh.frustumCulled = false
  scene.add(mesh)
  return mesh
}

// ---------------------------------------------------------- falling leaves
function buildFallingLeaves(scene) {
  const N = 46
  const R = GROVE.radius
  const mesh = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.42, 0.32),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
    N,
  )
  mesh.frustumCulled = false
  const c = new THREE.Color()
  const st = []
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < N; i++) {
    st.push({ x: (rnd() - 0.5) * R * 2, z: (rnd() - 0.5) * R * 2, y: rnd() * 16, fall: 0.5 + rnd() * 0.7, phase: rnd() * 6.28, spin: 1 + rnd() * 2 })
    mesh.setColorAt(i, c.setHex(LEAF_COLOURS[i % LEAF_COLOURS.length]))
  }
  const d = new THREE.Object3D()
  scene.add(mesh)
  return {
    update(dt, elapsed) {
      for (let i = 0; i < N; i++) {
        const l = st[i]
        l.y -= l.fall * dt
        l.x += (0.55 + Math.sin(elapsed * 0.7 + l.phase) * 0.8) * dt
        l.z += Math.cos(elapsed * 0.5 + l.phase) * 0.5 * dt
        if (l.y < 0.1 || Math.hypot(l.x, l.z) > R + 6) {
          const a = rnd() * 6.28
          const r = Math.sqrt(rnd()) * R
          l.x = Math.cos(a) * r; l.z = Math.sin(a) * r; l.y = 12 + rnd() * 6
        }
        d.position.set(l.x, l.y, l.z)
        d.rotation.set(Math.sin(elapsed * l.spin + l.phase) * 1.1, l.phase + elapsed * l.spin * 0.6, Math.cos(elapsed * l.spin * 0.8 + l.phase) * 0.9)
        d.updateMatrix()
        mesh.setMatrixAt(i, d.matrix)
      }
      mesh.instanceMatrix.needsUpdate = true
    },
  }
}
