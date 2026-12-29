import { makeWater, lakeGeometry } from './water.js'
import * as THREE from '../lib/three.module.min.js'
import { startGate } from './procgen.js'
import { GLTFLoader } from '../lib/GLTFLoader.min.js'
import { useTrack, samples, N, EDGE, nearest, constrain, sectionAt } from './raceTrack.js'
import { openShore, onShore } from './stunts.js'
import { plant, placer } from './raceMap.js'
import { skyEnv } from './mudMap.js'

const LAKE = { x: 10, z: -49, r: 16 }, PIT = { x: -63, z: 50 }
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t) }
/** The mountain: steep folds, level around the paddock, with a hollow for the lake. */
const land = (x, z) => (7*Math.sin(x/34)*Math.cos(z/40) + 2.5*Math.sin((x + z)/21)) * smooth(40, 85, Math.hypot(x - PIT.x - 10, z - PIT.z - 12))
  - 5 * (1 - smooth(LAKE.r - 4, LAKE.r + 9, Math.hypot(x - LAKE.x, z - LAKE.z)))
/** Ground height under a car: the soil sections are rutted and uneven. */
export function tougeHeight(x, z) {
  const n = nearest(x, z)
  const rough = n.d < EDGE && sectionAt(n.i) === 'soil' ? 0.2 * Math.sin(x*1.25) * Math.sin(z*1.15) : 0
  return land(x, z) + rough
}

const GRIP = { asphalt: { speed: 1, grip: 0.95 }, soil: { speed: 0.92, grip: 0.35 }, mud: { speed: 0.82, grip: 0.2 } }

export function buildTougeMap(s) {
  useTrack('touge')
  s.bounds = { shape: 'track', halfX: 150, halfZ: 145, radius: 8, constrain, path: samples }
  s.colliders = []
  s.heightAt = tougeHeight
  // heavy: at speed the steering goes wide unless you brake or drift
  s.surfaceAt = (x, z) => { const kind = sectionAt(nearest(x, z).i); return { kind, ...GRIP[kind], heavy: true } }
  s.spawnPoint = (i) => {
    const p = samples[N - 6 - Math.floor(i/2)*4], k = i%2 ? 2.5 : -2.5
    return { x: p.x - p.tz*k, z: p.z + p.tx*k, heading: Math.atan2(p.tx, p.tz) }
  }
  s.camera.far = 220
  s.camera.updateProjectionMatrix()
  s.scene.background = new THREE.Color('#b9c6bd')
  s.scene.fog = new THREE.Fog('#b9c6bd', 65, 200)
  const sun = new THREE.DirectionalLight('#ffe2b4', 1.7)
  sun.position.set(-40, 60, 30)
  s.scene.add(new THREE.HemisphereLight('#eef4ff', '#55663c', 1.4), sun)
  const noise = (x, z) => Math.sin(x*0.13 + Math.sin(z*0.09)*2) * Math.cos(z*0.11)
  const c = new THREE.Color()

  const ground = new THREE.PlaneGeometry(440, 440, 150, 150).rotateX(-Math.PI/2)
  const at = ground.attributes.position, green = []
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i), z = at.getZ(i)
    at.setY(i, land(x, z) - 0.45)
    c.set('#557a3a').offsetHSL(-0.04*Math.max(0, noise(z, x)), 0, 0.05*noise(x, z))
    green.push(c.r, c.g, c.b)
  }
  ground.setAttribute('color', new THREE.Float32BufferAttribute(green, 3))
  ground.computeVertexNormals()
  s.scene.add(new THREE.Mesh(ground, new THREE.MeshLambertMaterial({ vertexColors: true })))

  const level = land(LAKE.x, LAKE.z) + 2.6 // the terrain dips here, so the depth is real
  s.pond = { x: LAKE.x, z: LAKE.z, r: LAKE.r + 3, water: level }
  openShore(s.pond, samples)
  const water = new THREE.Mesh(lakeGeometry(LAKE.r + 3, (x, z) => Math.max(0, level - land(LAKE.x + x, LAKE.z + z))))
  makeWater(water, { mapId: 'touge', background: '#b9c6bd', sun: [-40, 60, 30] })
  water.position.set(LAKE.x, land(LAKE.x, LAKE.z) + 2.6, LAKE.z)
  s.scene.add(water)

  // the road: one ribbon, with its own surface for each stretch
  const WIDE = 9, verts = [], colors = [], uvs = [], index = [], groups = { asphalt: [], soil: [], mud: [] }
  for (let i = 0; i <= N; i++) {
    const p = samples[i % N], kind = sectionAt(i % N)
    for (let j = 0; j < WIDE; j++) {
      const k = (j - 4)*1.3, x = p.x - p.tz*k, z = p.z + p.tx*k, edge = Math.abs(j - 4)
      verts.push(x, tougeHeight(x, z) - 0.02, z)
      uvs.push(x/14, z/14)
      if (i < 2) c.set('#f2ede0')
      else if (kind === 'asphalt') c.set(edge === 4 ? '#e8e4da' : '#55565c')
      else if (kind === 'soil') c.set(edge === 2 ? '#76532f' : edge === 4 ? '#6f6a3c' : '#9c7246').offsetHSL(0, 0, 0.05*noise(x*4, z*4))
      else c.setScalar(edge === 2 ? 0.6 : 1) // tints the mud texture: darker ruts
      colors.push(c.r, c.g, c.b)
      if (i < N && j < WIDE - 1) { const a = i*WIDE + j; groups[kind].push(a, a + 1, a + WIDE, a + 1, a + WIDE + 1, a + WIDE) }
    }
  }
  const road = new THREE.BufferGeometry()
  road.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
  road.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  road.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  Object.values(groups).forEach((list, m) => { road.addGroup(index.length, list.length, m); index.push(...list) })
  road.setIndex(index)
  road.computeVertexNormals()
  const flat = () => new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
  const track = new THREE.Mesh(road, [flat(), flat(), flat()])
  s.scene.add(track)

  for (const f of [0.14, 0.36, 0.6, 0.82]) {
    const p = samples[Math.floor(N*f)]
    for (const k of [-2.5, 2.5]) s._addItemBox(p.x - p.tz*k, p.z + p.tx*k)
  }
  s.assetsReady = dress(s, track).catch((e) => console.warn('Mountain Pass models failed to load', e))
}

async function dress(s, track) {
  const loader = new GLTFLoader()
  const kit = placer(s, loader)
  const load = async (path) => (await loader.loadAsync(`assets/models/${path}.glb`)).scene
  const [mud, wall, tyres, tower, barrel] = await Promise.all(['mud', 'spikewall', 'tyres', 'tower', 'barrel'].map((n) => load(`derby/${n}`)))
  const wet = mud.getObjectByName('ground').material.clone()
  Object.assign(wet, { vertexColors: true, side: THREE.DoubleSide, envMap: skyEnv() })
  track.material = [track.material[0], track.material[1], wet]

  const put = (model, x, z, turn = 0, size = 1) => {
    const copy = model.clone()
    copy.position.set(x, land(x, z) - 0.3, z)
    copy.rotation.y = turn
    copy.scale.setScalar(size)
    s.scene.add(copy)
  }
  // barriers on tarmac, rocks and shrubs on the loose stretches
  const walls = [[], []], edge = [{ file: 'rocks', spots: [] }, { file: 'bushes', spots: [] }]
  for (let i = 0; i < N; i += 2) {
    const p = samples[i]
    for (const side of [-1, 1]) {
      const x = p.x - p.tz*EDGE*side, z = p.z + p.tx*EDGE*side
      if (nearest(x, z).d < EDGE - 0.4 || onShore(s.pond, x, z)) continue // open to the lake
      if (sectionAt(i) === 'asphalt') walls[(i/2)%2].push([x, z, Math.atan2(-p.tz, p.tx), 12.4, 9, 8, land(x, z) - 0.2])
      else if (i%4 === 0) edge[(i/4)%2].spots.push({ x, z, turn: i*side, h: 1 + (i%5)*0.12, v: i })
    }
  }
  // the outside of the sharpest bends gets tyre stacks, spiked logs and barrels
  let last = -40
  for (let i = 0; i < N; i++) {
    const a = samples[i], b = samples[(i + 8) % N], bend = Math.atan2(a.tx*b.tz - a.tz*b.tx, a.tx*b.tx + a.tz*b.tz)
    if (Math.abs(bend) < 0.75 || i - last < 30) continue
    last = i
    const p = samples[(i + 4) % N], side = Math.sign(bend)
    const x = p.x + p.tz*side*(EDGE + 2), z = p.z - p.tx*side*(EDGE + 2)
    if (nearest(x, z).d < EDGE + 1) continue
    put([tyres, wall, barrel][i%3], x, z, Math.atan2(p.tx, p.tz) - side*Math.PI/2, i%3 === 1 ? 0.8 : 1)
  }
  for (const [x, z] of [[-135, -43], [76, -114], [125, 43]]) if (nearest(x, z).d > 12) put(tower, x, z)
  const start = samples[0]
  const lake = (x, z) => Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 4
  const pit = (x, z) => Math.hypot(x - PIT.x, z - PIT.z) < 30
  await Promise.all([
    kit('barrierRed', walls[0]),
    kit('barrierWhite', walls[1]),
    s.scene.add(startGate(15.8, 6.9, start.x, land(start.x, start.z) - 0.2, start.z, Math.atan2(start.tx, start.tz))),
    kit('grandStandCovered', [-12, 0, 12].map((d) => [PIT.x + d, PIT.z + 9, Math.PI, 10])),
    kit('tentLong', [[PIT.x - 10, PIT.z - 6, 0, 9], [PIT.x + 8, PIT.z - 8, 0, 9]]),
    plant(s, loader, [
      ['pine', 210, EDGE + 4, 42, 9, 16], ['birch', 24, EDGE + 3, 40, 9, 13], ['maple', 14, EDGE + 3, 40, 8, 12],
      ['bushes', 110, EDGE + 2, 30, 1.2, 2.8], ['grass', 220, EDGE + 1, 20, 0.9, 1.7], ['flowers', 60, EDGE + 1, 18, 0.8, 1.3],
    ], (x, z) => lake(x, z) || pit(x, z), land, edge),
  ])
}
