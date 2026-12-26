import { ripple } from './water.js'
import * as THREE from '../lib/three.module.min.js'
import { GLTFLoader } from '../lib/GLTFLoader.min.js'
import { plant } from './raceMap.js'

const R = 50
const PUDDLES = [[14, 8, 7], [-18, -12, 9], [-6, 24, 6], [22, -22, 6]]

/** A painted sky for wet mud and steel to reflect: this is where the shine comes from. */
export function skyEnv() {
  const sky = document.createElement('canvas')
  sky.width = 64
  sky.height = 32
  const pen = sky.getContext('2d')
  const fade = pen.createLinearGradient(0, 0, 0, 32)
  for (const [at2, tone] of [[0, '#8fbdf0'], [0.45, '#f4ead2'], [0.55, '#5d7048'], [1, '#2c2014']]) fade.addColorStop(at2, tone)
  pen.fillStyle = fade
  pen.fillRect(0, 0, 64, 32)
  const env = new THREE.CanvasTexture(sky)
  env.mapping = THREE.EquirectangularReflectionMapping
  env.colorSpace = THREE.SRGBColorSpace
  return env
}

/** The Mud Pit: a round derby arena in the woods, with deep puddles and exploding barrels. */
export function buildMudMap(s) {
  s.bounds = { shape: 'circle', radius: R, halfX: R, halfZ: R }
  s.colliders = []
  s.muddy = true
  s.surfaceAt = (x, z) => PUDDLES.some(([px, pz, r]) => Math.hypot(x - px, z - pz) < r)
    ? { kind: 'mud', speed: 0.72, grip: 0.45 } : { kind: 'mud', speed: 0.95, grip: 0.65 }
  s.spawnPoint = (i) => {
    const a = i*2.4, x = Math.sin(a)*34, z = Math.cos(a)*34
    return { x, z, heading: Math.atan2(-x, -z) }
  }
  s.scene.background = new THREE.Color('#9db3a6')
  s.scene.environment = skyEnv()
  s.scene.fog = new THREE.Fog('#9db3a6', 70, 180)
  const sun = new THREE.DirectionalLight('#ffe6c0', 1.6)
  sun.position.set(30, 60, 20)
  s.scene.add(new THREE.HemisphereLight('#eef4ff', '#5a4a34', 1.4), sun)

  const geo = new THREE.PlaneGeometry(320, 320, 128, 128).rotateX(-Math.PI/2)
  const at = geo.attributes.position, tones = [], c = new THREE.Color()
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i), z = at.getZ(i)
    const n = Math.sin(x*0.21 + Math.sin(z*0.17)*2) * Math.cos(z*0.19)
    c.set(Math.hypot(x, z) < R + 2 ? '#6e4f33' : '#48663a').offsetHSL(0, 0, 0.05*n)
    tones.push(c.r, c.g, c.b)
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(tones, 3))
  s.scene.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true })))
  s.barrels = [[0, 0], [10, -14], [-14, 10], [24, 12], [-28, 2], [4, 38], [-10, -36], [38, -6]].map(([x, z]) => {
    const mesh = new THREE.Group()
    mesh.position.set(x, 0, z)
    s.scene.add(mesh)
    return { x, z, mesh }
  })
  for (const [x, z] of [[18, 26], [-24, 22], [-26, -26], [28, -30]]) s._addItemBox(x, z)

  let seed = 11
  const rnd = () => (seed = (seed*16807) % 2147483647) / 2147483647
  const ring = (file, count, from, to, low, high) => ({ file, spots: Array.from({ length: count }, () => {
    const a = rnd()*Math.PI*2, r = from + rnd()*(to - from)
    return { x: Math.sin(a)*r, z: Math.cos(a)*r, turn: rnd()*6.3, h: low + rnd()*(high - low), v: Math.floor(rnd()*60) }
  }) })
  const scenery = plant(s, new GLTFLoader(), [], undefined, () => 0.3, [
    ring('rocks', 60, R + 3, R + 5, 1.4, 2.6), ring('bushes', 100, R + 2, R + 8, 1.6, 3),
    ring('pine', 170, R + 6, R + 48, 10, 17), ring('birch', 20, R + 6, R + 30, 10, 13), ring('grass', 120, R + 2, R + 20, 1, 1.8),
  ], 2) // two halves: the whole ring is usually in view, so quarters only cost draw calls
  s.assetsReady = Promise.all([scenery, props(s)]).catch((e) => console.warn('Mud Pit models failed to load', e))
}

/** Our own models (tools/make_derby_models.py): mud, spiked wall, tyres, towers, barrels and the cars' gear. */
async function props(s) {
  const loader = new GLTFLoader()
  const load = async (name) => (await loader.loadAsync(`assets/models/derby/${name}.glb`)).scene
  const [mud, wall, tyres, tower, barrel, gear] = await Promise.all(['mud', 'spikewall', 'tyres', 'tower', 'barrel', 'gear'].map(load))
  mud.traverse((o) => { if (o.material?.map) o.material.map.anisotropy = 8 })
  s.scene.add(mud)
  ripple(mud.getObjectByName('puddles'), 2, 0.25)
  // one draw call per part, however many copies ring the arena
  const around = (model, count, r, shift = 0) => {
    model.updateMatrixWorld(true)
    const at = new THREE.Object3D(), m = new THREE.Matrix4()
    model.traverse((o) => {
      if (!o.isMesh) return
      const copies = new THREE.InstancedMesh(o.geometry, o.material, count)
      for (let i = 0; i < count; i++) {
        const a = (i + shift)/count*Math.PI*2
        at.position.set(Math.sin(a)*r, 0, Math.cos(a)*r)
        at.rotation.y = a
        at.updateMatrix()
        copies.setMatrixAt(i, m.multiplyMatrices(at.matrix, o.matrixWorld))
      }
      copies.computeBoundingSphere()
      s.scene.add(copies)
    })
  }
  around(wall, 54, R + 1.2)
  around(tyres, 14, R - 1.5, 0.5)
  around(tower, 4, R + 9, 0.5)
  for (const b of s.barrels) b.mesh.add(barrel.clone())
  s.gear = gear
}
