import * as THREE from '../lib/three.module.min.js'
import { startGate } from './procgen.js'
import * as settings from './settings.js'
import { GLTFLoader } from '../lib/GLTFLoader.min.js'
import { useTrack, corners, straights, samples, N, START, CELL, EDGE, nearest, constrain } from './raceTrack.js'

// Speedway, built from Kenney's Racing Kit (CC0). Each kit unit is one road width.
export function buildSpeedwayMap(s) {
  useTrack('speedway')
  s.bounds = { shape: 'track', halfX: 150, halfZ: 105, radius: 8, constrain, path: samples }
  s.colliders = []
  s.spawnPoint = (i) => ({ x: -16 - Math.floor(i/2)*5 - (i%2)*2, z: START[1] + (i%2 ? 3 : -3), heading: Math.PI/2 })
  s.camera.far = 260
  s.camera.updateProjectionMatrix()
  s.scene.background = new THREE.Color('#a9d8f0')
  s.scene.fog = new THREE.Fog('#a9d8f0', 110, 250)
  const sun = new THREE.DirectionalLight('#fff3dc', 1.6)
  sun.position.set(40, 80, 20)
  s.scene.add(new THREE.HemisphereLight('#ffffff', '#6d8f55', 1.5), sun)
  // meadow ground: soft light and dark patches instead of one flat green
  const geo = new THREE.PlaneGeometry(600, 500, 90, 75), base = new THREE.Color('#79b05a'), tones = []
  for (let i = 0; i < geo.attributes.position.count; i++) {
    const x = geo.attributes.position.getX(i), y = geo.attributes.position.getY(i)
    const c = base.clone().offsetHSL(0, 0, 0.045*Math.sin(x*0.071 + Math.sin(y*0.053)*2) * Math.cos(y*0.067))
    tones.push(c.r, c.g, c.b)
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(tones, 3))
  const ground = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }))
  ground.rotation.x = -Math.PI/2
  ground.position.y = -0.2
  s.scene.add(ground)
  for (const f of [0.18, 0.42, 0.66, 0.86]) {
    const p = samples[Math.floor(N*f)]
    for (const k of [-3, 3]) s._addItemBox(p.x - p.tz*k, p.z + p.tx*k)
  }
  s.assetsReady = dress(s).catch((e) => console.warn('Speedway models failed to load', e))
}

export function placer(s, loader) {
  /** Draws every copy of one kit piece in one go. Each item: [x, z, turn, scaleX, scaleY, scaleZ, y] */
  async function place(name, items, pivot) {
    const { scene } = await loader.loadAsync(`assets/models/racing/${name}.glb`)
    scene.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(scene)
    // corners pass the kit's arc centre as the pivot (curbs share it), everything else uses its middle
    const at = pivot ? new THREE.Vector3(pivot[0], 0, pivot[1]) : box.getCenter(new THREE.Vector3())
    const shift = new THREE.Matrix4().makeTranslation(-at.x, 0, -at.z)
    const up = new THREE.Vector3(0, 1, 0), m = new THREE.Matrix4(), q = new THREE.Quaternion()
    scene.traverse((o) => {
      if (!o.isMesh) return
      const flat = o.material // the kit ships unlit, which can't show shadows
      if (flat.isMeshBasicMaterial && !flat.transparent) o.material = new THREE.MeshLambertMaterial({ color: flat.color, map: flat.map, side: flat.side, vertexColors: flat.vertexColors, flatShading: !o.geometry.attributes.normal })
      const inst = new THREE.InstancedMesh(o.geometry, o.material, items.length)
      items.forEach(([x, z, turn, sx, sy = sx, sz = sx, y = 0], i) => {
        m.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, turn), new THREE.Vector3(sx, sy, sz))
        inst.setMatrixAt(i, m.multiply(shift).multiply(o.matrixWorld))
      })
      inst.frustumCulled = false
      s.scene.add(inst)
    })
  }
  return place
}

async function dress(s) {
  const loader = new GLTFLoader()
  const place = placer(s, loader)

  const road = straights.map(([a, b]) => [(a[0]+b[0])/2, (a[1]+b[1])/2, Math.atan2(b[0]-a[0], b[1]-a[1]), CELL, CELL, Math.hypot(b[0]-a[0], b[1]-a[1])/2, -0.1]).filter((r) => r[5] > 0.05)
  const bend = (r, y = -0.1) => corners.filter((k) => k.r === r).map((k) => [...k.c, Math.atan2(k.x-k.c[0], k.z-k.c[1]) - Math.atan2(-1, -1), CELL, CELL, CELL, y])

  const walls = [[], []]
  for (let i = 0; i < N; i += 2) {
    const p = samples[i]
    for (const side of [-1, 1]) {
      const x = p.x - p.tz*EDGE*side, z = p.z + p.tx*EDGE*side
      if (nearest(x, z).d > EDGE - 0.5) walls[(i/2)%2].push([x, z, Math.atan2(-p.tz, p.tx), 12.4, 10, 8])
    }
  }

  const lights = []
  for (let i = 30; i < N; i += 45) {
    const p = samples[i], x = p.x - p.tz*(EDGE+2), z = p.z + p.tx*(EDGE+2)
    if (nearest(x, z).d > EDGE) lights.push([x, z, Math.atan2(p.tx, p.tz), 12])
  }

  await Promise.all([
    place('roadStraightLong', road),
    place('roadCornerLarge', bend(21), [1.65, -0.65]),
    place('roadCornerLargeBorder', bend(21, -0.07), [1.65, -0.65]),
    place('roadCornerLarger', bend(35), [2.65, -0.65]),
    place('roadCornerLargerBorder', bend(35, -0.07), [2.65, -0.65]),
    place('roadStart', [[...START, Math.PI/2, CELL, CELL, CELL, -0.07]]),
    s.scene.add(startGate(22.7, 7.4, START[0], 0, START[1], Math.PI/2)),
    place('flagCheckers', [-1, 1].map((k) => [START[0], START[1] + k*(EDGE+1), Math.PI/2, 8])),
    place('barrierRed', walls[0]),
    place('barrierWhite', walls[1]),
    place('grandStandCovered', [-60, -48, -36, -24, -12, 0, 12, 24, 36].map((x) => [x, START[1] + 19, Math.PI, 11])),
    place('tentLong', [[60, 40, 0, 11], [80, 40, 0, 11], [-60, 45, Math.PI/2, 11]]),
    place('lightPostModern', lights),
    plant(s, loader),
  ])
}

// Scenery from the Stylized Nature Pack: [file, how many, nearest and farthest from the road, height range]
const NATURE = [
  ['pine', 100, 17, 75, 11, 16], ['maple', 22, 18, 65, 10, 13], ['birch', 18, 18, 65, 11, 14],
  ['bushes', 100, 13, 36, 1.6, 3], ['rocks', 40, 14, 55, 1, 3],
  ['grass', 220, EDGE + 1.5, 24, 1, 1.7], ['flowers', 100, EDGE + 1.5, 22, 0.9, 1.5],
]

export async function plant(s, loader, table = NATURE, blocked, ground = () => 0, extra = [], parts = 4) {
  let seed = 7 // fixed, so every player sees the same trees
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const taken = blocked || ((x, z) => (z > 90 && z < 120 && x > -75 && x < 55) || (z > 28 && z < 58 && ((x > 45 && x < 95) || (x > -75 && x < -45))))
  const jobs = table.map(([file, count, min, max, low, high]) => {
    const spots = []
    for (let tries = 0; spots.length < count && tries < count*30; tries++) {
      // trees grow in groves of three
      const by = low > 5 && spots.length % 3 ? spots[spots.length - 1] : null
      const x = by ? by.x + rnd()*16 - 8 : rnd()*360 - 180, z = by ? by.z + rnd()*16 - 8 : rnd()*270 - 135, d = nearest(x, z).d
      if (d > min && d < max && !taken(x, z)) spots.push({ x, z, turn: rnd()*Math.PI*2, h: low + rnd()*(high - low), v: Math.floor(rnd()*60) })
    }
    return { file, spots }
  })
  // lighter settings: fewer trees and flowers (none of them collide), and halves instead of quarters,
  // which costs a few off-screen triangles but saves many draw calls
  const level = settings.get('graphics'), keep = { low: 0.35, medium: 0.6, high: 1 }[level]
  if (level !== 'high') parts = Math.min(parts, 2)
  const trees = extra.filter((job) => /pine|birch|maple/.test(job.file)) // road-edge rocks and bushes stay
  for (const job of [...jobs, ...trees]) job.spots = job.spots.filter((_, i) => (i * 0.618) % 1 < keep * (job.file === 'flowers' ? 0.6 : 1))
  jobs.push(...extra)
  await Promise.all(jobs.map(async ({ file, spots }) => {
    const { scene } = await loader.loadAsync(`assets/models/stylized/${file}.glb`)
    scene.updateMatrixWorld(true)
    let root = scene
    while (root.children.length === 1) root = root.children[0] // each file holds several plants side by side
    const up = new THREE.Vector3(0, 1, 0), m = new THREE.Matrix4(), q = new THREE.Quaternion()
    root.children.forEach((plantModel, v) => {
      const box = new THREE.Box3().setFromObject(plantModel), mid = box.getCenter(new THREE.Vector3())
      const height = box.max.y - box.min.y
      const shift = new THREE.Matrix4().makeTranslation(-mid.x, -box.min.y, -mid.z)
      // map quarters (or halves), so what is behind the camera isn't drawn; fewer parts = fewer draw calls
      for (let part = 0; part < parts; part++) {
        const here = spots.filter((p) => p.v % root.children.length === v && (parts === 4 ? (p.x < 0) + 2*(p.z < 0) : Number(p.z < 0)) === part)
        if (!here.length) continue
        plantModel.traverse((o) => {
          if (!o.isMesh) return
          Object.assign(o.material, { metalness: 0, roughness: 1 }) // the pack's 0.4 metalness looks muddy here
          if (o.material.transparent) { // cut-out leaves: no see-through sorting glitches
            Object.assign(o.material, { transparent: false, alphaTest: 0.3, depthWrite: true, side: THREE.DoubleSide })
          }
          const inst = new THREE.InstancedMesh(o.geometry, o.material, here.length)
          here.forEach((p, i) => {
            const k = p.h / height
            m.compose(new THREE.Vector3(p.x, ground(p.x, p.z) - 0.4, p.z), q.setFromAxisAngle(up, p.turn), new THREE.Vector3(k, k, k))
            inst.setMatrixAt(i, m.multiply(shift).multiply(o.matrixWorld))
          })
          if (inst.computeBoundingSphere) inst.computeBoundingSphere()
          else inst.frustumCulled = false
          s.scene.add(inst)
        })
      }
    })
  }))
}
