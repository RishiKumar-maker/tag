import * as THREE from '../lib/three.module.min.js'
import { GLTFLoader } from '../lib/GLTFLoader.min.js'
import { useTrack, samples, N, EDGE, nearest, constrain } from './raceTrack.js'
import { plant } from './raceMap.js'
import { skyEnv } from './mudMap.js'

/** The shape of the land: gentle hills, up to about 5 m. */
export const hill = (x, z) => 4*Math.sin(x/26)*Math.cos(z/30) + 1.5*Math.sin((x+z)/18)

// [file, how many, nearest and farthest from the track centre, height range]
const WOODS = [
  ['pine', 220, EDGE + 4, 40, 10, 17], ['birch', 22, EDGE + 4, 45, 10, 14], ['maple', 12, EDGE + 4, 45, 9, 13],
  ['bushes', 130, EDGE + 2, 32, 1.4, 3], ['grass', 240, EDGE + 1.5, 22, 1, 1.8], ['flowers', 60, EDGE + 1.5, 18, 0.9, 1.4],
]

export function buildForestMap(s) {
  useTrack('forest')
  s.bounds = { shape: 'track', halfX: 140, halfZ: 110, radius: 8, constrain, path: samples }
  s.colliders = []
  s.heightAt = hill
  s.surfaceAt = () => ({ kind: 'dirt', speed: 1, grip: 0.65 }) // loose ground: longer slides
  s.spawnPoint = (i) => {
    const p = samples[N - 6 - Math.floor(i/2)*4], k = i%2 ? 3 : -3
    return { x: p.x - p.tz*k, z: p.z + p.tx*k, heading: Math.atan2(p.tx, p.tz) }
  }
  s.camera.far = 200
  s.camera.updateProjectionMatrix()
  s.scene.background = new THREE.Color('#a8c8bc')
  s.scene.fog = new THREE.Fog('#a8c8bc', 55, 180)
  const sun = new THREE.DirectionalLight('#ffe9c4', 1.7)
  sun.position.set(50, 60, -30)
  s.scene.add(new THREE.HemisphereLight('#eaf6ff', '#4d6b3c', 1.4), sun)

  const paint = (geo, colors) => {
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    geo.computeVertexNormals()
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }))
    s.scene.add(mesh)
    return mesh
  }
  const noise = (x, z) => Math.sin(x*0.13 + Math.sin(z*0.09)*2) * Math.cos(z*0.11)

  const ground = new THREE.PlaneGeometry(440, 360, 110, 90).rotateX(-Math.PI/2)
  const at = ground.attributes.position, green = [], c = new THREE.Color()
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i), z = at.getZ(i)
    at.setY(i, hill(x, z) - 0.35)
    c.set('#557f3d').offsetHSL(-0.04*Math.max(0, noise(z, x)), 0, 0.05*noise(x, z))
    green.push(c.r, c.g, c.b)
  }
  paint(ground, green)

  // dirt road draped over the hills: 9 points across, with two darker wheel ruts
  const verts = [], dirt = [], index = [], uvs = [], shade = []
  for (let i = 0; i <= N; i++) {
    const p = samples[i % N]
    for (let j = 0; j < 9; j++) {
      const k = (j - 4)*1.9, x = p.x - p.tz*k, z = p.z + p.tx*k
      verts.push(x, hill(x, z) - 0.02, z)
      uvs.push(x/14, z/14) // same scale as in the Mud Pit
      // over the mud texture: darker wheel ruts and verges, and a bright start line
      const tint = Math.abs(j - 4) === 2 ? 0.6 : Math.abs(j - 4) === 4 ? 0.75 : 1
      shade.push(...(i < 2 ? [5, 6, 8] : [tint, tint, tint]))
      if (i < 2) c.set('#eee8d8')
      else c.set(Math.abs(j - 4) === 2 ? '#7a5a3a' : Math.abs(j - 4) === 4 ? '#6f6a3c' : '#98744c').offsetHSL(0, 0, 0.035*noise(x*3, z*3))
      dirt.push(c.r, c.g, c.b)
      if (i < N && j < 8) { const a = i*9 + j; index.push(a, a + 1, a + 9, a + 1, a + 10, a + 9) }
    }
  }
  const road = new THREE.BufferGeometry()
  road.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
  road.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  road.setIndex(index)
  const track = paint(road, dirt)

  // rocks and shrubs mark the edge of the drivable ground
  const border = [{ file: 'rocks', spots: [] }, { file: 'bushes', spots: [] }]
  for (let i = 0; i < N; i += 3) {
    const p = samples[i]
    for (const side of [-1, 1]) {
      const x = p.x - p.tz*EDGE*side, z = p.z + p.tx*EDGE*side
      if (nearest(x, z).d > EDGE - 0.5) border[(i/3)%2].spots.push({ x, z, turn: i*side, h: 1.1 + (i%5)*0.15, v: i })
    }
  }

  const loader = new GLTFLoader()
  const start = samples[0]
  s.assetsReady = Promise.all([
    // the road wears the derby arena's ground: the same colour, bumps and wet shine
    loader.loadAsync('assets/models/derby/mud.glb').then(({ scene }) => {
      const mud = scene.getObjectByName('ground').material.clone()
      Object.assign(mud, { vertexColors: true, side: THREE.DoubleSide, envMap: skyEnv() })
      mud.map.anisotropy = 8
      road.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3))
      track.material = mud
    }),
    plant(s, loader, WOODS, () => false, hill, border),
    loader.loadAsync('assets/models/racing/overhead.glb').then(({ scene }) => {
      const mid = new THREE.Box3().setFromObject(scene).getCenter(new THREE.Vector3())
      const gate = new THREE.Group()
      scene.position.set(-mid.x, 0, -mid.z)
      gate.add(new THREE.Group().add(scene))
      gate.scale.set(18, 13, 14)
      gate.position.set(start.x, hill(start.x, start.z) - 0.6, start.z)
      gate.rotation.y = Math.atan2(start.tx, start.tz)
      s.scene.add(gate)
    }),
  ]).catch((e) => console.warn('Forest models failed to load', e))
}
