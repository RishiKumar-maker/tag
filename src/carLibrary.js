import { pbrLevel, upgradeCar } from './materials.js'
import { texturize } from './textures.js'
import * as THREE from '../lib/three.module.min.js'
import { GLTFLoader } from '../lib/GLTFLoader.min.js'

import { GLB_CARS } from './cars.js'
import { DEFAULT_CAR_ID } from './constants.js'

// Every car in the game is a .glb model. The Police Cruiser is listed here (rather than in
// cars.js) only because it has its own loader below, for its flashing lights and wheel names.
const BUILT_IN_CARS = [
  { id: 'police', name: 'Police Cruiser', blurb: 'Lights on. Everyone is a suspect.' },
]

/** Every car a player can pick: the Police Cruiser plus whatever is listed in cars.js.
 * The default car (constants.js) always comes first, so the Garage opens on it. */
export const CAR_TYPES = [
  ...BUILT_IN_CARS,
  ...GLB_CARS.filter((c) => c && /^[a-z0-9_-]+$/i.test(c.id || '') && c.file && !BUILT_IN_CARS.some((b) => b.id === c.id)),
].map((c) => ({ id: c.id, name: c.name || c.id, blurb: c.blurb || '' }))
  .sort((a, b) => (b.id === DEFAULT_CAR_ID) - (a.id === DEFAULT_CAR_ID)) // stable: everything else keeps its order

const GLB_CONFIGS = new Map(GLB_CARS.filter((c) => c && c.id && c.file).map((c) => [c.id, c]))

export function getCarTypes() {
  return CAR_TYPES
}

const hubMat = new THREE.MeshLambertMaterial({ color: 0xd9d0e6, flatShading: true })

// Each wheel is pivot (steering, Y) -> spin (rolling, X) -> mesh. The hub bar
// on the outer face is what makes the rolling visible: a plain cylinder looks
// identical however fast it turns.
function buildWheelPivots(parentGroup, material, specs, radius, width) {
  const geo = new THREE.CylinderGeometry(radius, radius, width, 10)
  const hubGeo = new THREE.BoxGeometry(0.035, radius * 1.55, radius * 0.3)
  return specs.map((spec) => {
    const pivot = new THREE.Group()
    pivot.position.set(spec.x, spec.y, spec.z)
    const spin = new THREE.Group()
    const wheelMesh = new THREE.Mesh(geo, material)
    wheelMesh.rotation.z = Math.PI / 2
    spin.add(wheelMesh)
    const hub = new THREE.Mesh(hubGeo, hubMat)
    hub.position.x = Math.sign(spec.x) * (width / 2 + 0.004)
    spin.add(hub)
    pivot.add(spin)
    parentGroup.add(pivot)
    return { pivot, spin, isFront: spec.front }
  })
}

/** What the effects code needs to know about a car's shape: where the rear
 * tyres touch the ground (skid marks, smoke) and where boost flames mount. */
function carDims({ rearWheelX, rearWheelZ, rearZ, exhaustX, exhaustY = 0.34 }) {
  return { rearWheelX, rearWheelZ, rearZ, exhaustX, exhaustY }
}

// ---------------- placeholder (never offered in the Garage) ----------------

// Only used when a .glb fails to load (offline, a typo in cars.js), so the game never
// crashes: a plain painted block on four wheels.
function buildPlaceholder(colorHex) {
  const group = new THREE.Group()
  const bodyMat = new THREE.MeshLambertMaterial({ color: colorHex, flatShading: true })
  const darkMat = new THREE.MeshLambertMaterial({ color: 0x2a2233, flatShading: true })

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 2.6), bodyMat)
  body.position.y = 0.42
  group.add(body)
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.45, 1.3), darkMat)
  cabin.position.set(0, 0.86, -0.1)
  group.add(cabin)

  const wheels = buildWheelPivots(group, darkMat, [
    { x: -0.83, y: 0.34, z: 0.85, front: true },
    { x: 0.83, y: 0.34, z: 0.85, front: true },
    { x: -0.83, y: 0.34, z: -0.85, front: false },
    { x: 0.83, y: 0.34, z: -0.85, front: false },
  ], 0.34, 0.32)

  return Promise.resolve({ vehicle: group, wheels, dims: carDims({ rearWheelX: 0.83, rearWheelZ: -0.85, rearZ: -1.3, exhaustX: 0.42 }) })
}

// ---------------- GLB car (police cruiser) ----------------

const POLICE_GLB_URL = './assets/models/police_car.glb'
const POLICE_SCALE = 0.75
const POLICE_BODY_MATERIAL = 'White'
const GLOW_MATERIALS = ['Headlights', 'TailLights', 'WhiteLights', 'BlueLights']

let policeTemplatePromise = null

function loadPoliceTemplate() {
  if (policeTemplatePromise) return policeTemplatePromise
  policeTemplatePromise = new Promise((resolve, reject) => {
    new GLTFLoader().load(
      POLICE_GLB_URL,
      (gltf) => {
        const scene = gltf.scene

        // turn the wheel nodes into pivot -> spin -> mesh, centred on their
        // own geometry, same structure as the other cars' wheels: the
        // front pair can steer, and all of them can roll. (The rear pair is
        // one merged mesh; spinning it about its own centre rolls both.)
        for (const child of [...scene.children]) {
          const isFront = /front(left|right)wheel/i.test(child.name)
          const isRear = /backwheel/i.test(child.name)
          if (!isFront && !isRear) continue
          const box = new THREE.Box3().setFromObject(child)
          const center = box.getCenter(new THREE.Vector3())
          const pivot = new THREE.Group()
          const spin = new THREE.Group()
          pivot.userData.wheelRole = isFront ? 'front' : 'rear'
          pivot.position.copy(center)
          scene.remove(child)
          child.position.sub(center)
          spin.add(child)
          pivot.add(spin)
          scene.add(pivot)
        }

        scene.traverse((obj) => {
          if (!obj.isMesh) return
          obj.material.flatShading = true
          obj.material.needsUpdate = true
          if (GLOW_MATERIALS.includes(obj.material.name)) {
            obj.material.emissive.copy(obj.material.color)
            obj.material.emissiveIntensity = 0.6
          }
        })

        mergeStatic(scene)
        scene.scale.setScalar(POLICE_SCALE)
        resolve(scene)
      },
      undefined,
      (err) => reject(err)
    )
  })
  return policeTemplatePromise
}

/** Kick off the GLB fetches (default car and Police Cruiser) as early as possible, e.g. on app load,
 * so they are almost always cached by the time a player starts. */
export function preloadModels() {
  loadPoliceTemplate().catch((e) => console.warn('Police car model failed to preload:', e))
  const dflt = GLB_CONFIGS.get(DEFAULT_CAR_ID)
  if (dflt) loadGlbTemplate(dflt).catch((e) => console.warn('Default car model failed to preload:', e))
}

async function buildPolice(colorHex) {
  const template = await loadPoliceTemplate()
  const vehicle = template.clone(true)

  const wheels = []
  vehicle.traverse((obj) => {
    const role = obj.userData.wheelRole
    if (role) wheels.push({ pivot: obj, spin: obj.children[0], isFront: role === 'front' })
  })

  // recolor only this instance's body panels; everything else (windows,
  // lights, wheels) stays shared with the cached template for efficiency.
  vehicle.traverse((obj) => {
    if (obj.isMesh && obj.material.name === POLICE_BODY_MATERIAL) {
      obj.material = obj.material.clone()
      obj.material.color.setHex(colorHex)
      obj.material.emissive.setHex(colorHex).multiplyScalar(PAINT_LIFT)
    }
  })

  // measured from the model (rear tyre centres sit at x=+-0.69, z=-1.15 before
  // the POLICE_SCALE; the body ends at z=-1.87)
  const dims = carDims({
    rearWheelX: 0.69 * POLICE_SCALE, rearWheelZ: -1.155 * POLICE_SCALE, rearZ: -1.87 * POLICE_SCALE,
    exhaustX: 0.4 * POLICE_SCALE, exhaustY: 0.4 * POLICE_SCALE,
  })
  return { vehicle, wheels, dims }
}

// ---------------- generic GLB cars (from cars.js) ----------------

const glbTemplates = new Map() // car id -> Promise<THREE.Group>
const gltfLoader = new GLTFLoader()
const MAX_RECOMMENDED_TRIANGLES = 25000

function triangleCount(root) {
  let n = 0
  root.traverse((o) => {
    if (!o.isMesh) return
    const g = o.geometry
    n += (g.index ? g.index.count : g.attributes.position.count) / 3
  })
  return n
}

const PAINT_LIFT = 0.35

/** Bake meshes that share a material into one geometry, in `home`'s own coordinates. */
function bake(meshes, toHome) {
  const has = (name) => meshes.every((o) => o.geometry.attributes[name])
  const normals = has('normal'), uvs = has('uv'), colours = has('color')
  const pos = [], nrm = [], uv = [], col = [], v = new THREE.Vector3()
  for (const o of meshes) {
    const { attributes: at, index } = o.geometry
    const m = toHome.clone().multiply(o.matrixWorld), nm = new THREE.Matrix3().getNormalMatrix(m)
    const mirrored = m.determinant() < 0 // baking a mirrored part has to flip its triangles back
    const count = index ? index.count : at.position.count
    for (let i = 0; i < count; i++) {
      const j = mirrored && i % 3 ? i + (i % 3 === 1 ? 1 : -1) : i
      const k = index ? index.getX(j) : j
      pos.push(...v.fromBufferAttribute(at.position, k).applyMatrix4(m).toArray())
      if (normals) nrm.push(...v.fromBufferAttribute(at.normal, k).applyMatrix3(nm).normalize().toArray())
      if (uvs) uv.push(at.uv.getX(k), at.uv.getY(k))
      if (colours) col.push(at.color.getX(k), at.color.getY(k), at.color.getZ(k))
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  if (normals) g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
  else g.computeVertexNormals()
  if (uvs) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  if (colours) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  return g
}

const plain = new Map() // flat shading or not -> the one material every unpainted part shares

/** Medium and Low: unpainted, untextured parts keep their colour in the geometry and share a material,
 * so mergeStatic can join them into one piece. */
function shareColours(root) {
  root.traverse((o) => {
    const m = o.material
    if (!o.isMesh || Array.isArray(m) || o.children.length || m.userData.paint || m.map || m.transparent || m.emissive?.getHex()) return
    const count = o.geometry.attributes.position.count, colour = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) colour.set([m.color.r, m.color.g, m.color.b], i * 3)
    o.geometry = o.geometry.clone().setAttribute('color', new THREE.BufferAttribute(colour, 3))
    if (!plain.has(m.flatShading)) plain.set(m.flatShading, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: m.flatShading }))
    o.material = plain.get(m.flatShading)
  })
}

/** The two rear wheels turn together on one axle, so they can be one piece. */
function pairRearWheels(root) {
  root.updateMatrixWorld(true)
  const rear = []
  root.traverse((o) => { if (o.userData.wheelRole === 'rear') rear.push(o) })
  const [first, ...others] = rear
  if (!first) return
  const a = first.getWorldPosition(new THREE.Vector3()), b = new THREE.Vector3()
  for (const other of others) {
    other.getWorldPosition(b)
    if (Math.abs(a.y - b.y) > 0.03 || Math.abs(a.z - b.z) > 0.03) continue // not on the same axle
    for (const part of [...other.children[0].children]) first.children[0].attach(part)
    other.removeFromParent()
  }
}

/** One mesh per material in each rigid part (the body, and each spinning wheel), so a car costs a
 * handful of draw calls instead of one per modelled piece. */
function mergeStatic(root) {
  root.updateMatrixWorld(true)
  const parts = new Map() // rigid part -> material -> meshes
  root.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh || o.children.length || Array.isArray(o.material)) return
    let home = o.parent
    while (home !== root && !home.parent.userData.wheelRole) home = home.parent
    if (!parts.has(home)) parts.set(home, new Map())
    const by = parts.get(home)
    if (!by.has(o.material)) by.set(o.material, [])
    by.get(o.material).push(o)
  })
  for (const [home, by] of parts) {
    const toHome = home.matrixWorld.clone().invert()
    for (const [material, meshes] of by) {
      if (meshes.length < 2) continue
      home.add(new THREE.Mesh(bake(meshes, toHome), material))
      for (const o of meshes) o.removeFromParent()
    }
  }
}

/** Scale, centre and ground the model; wrap each wheel so it can steer and
 * roll; swap materials for the game's flat-shaded Lambert look. The result is
 * a cached template that every car of this type is cloned from. */
function prepareGlbCar(gltfScene, cfg) {
  const root = new THREE.Group()
  root.add(gltfScene)
  gltfScene.rotation.y = THREE.MathUtils.degToRad(cfg.rotateY || 0)

  const box = new THREE.Box3()
  root.updateMatrixWorld(true)
  box.setFromObject(root)
  const length = Number.isFinite(cfg.length) && cfg.length > 0 ? cfg.length : 3.2
  const size = box.getSize(new THREE.Vector3())
  gltfScene.scale.multiplyScalar(length / (size.z || 1))
  root.updateMatrixWorld(true)
  box.setFromObject(root)
  const centre = box.getCenter(new THREE.Vector3())
  gltfScene.position.set(-centre.x, -box.min.y, -centre.z) // centred, wheels on the ground
  root.updateMatrixWorld(true)
  box.setFromObject(root)
  const carSize = box.getSize(new THREE.Vector3())

  // flat-shaded Lambert materials, keeping any textures the model brings
  const bodyNames = (cfg.bodyMaterials || []).map((n) => String(n).toLowerCase())
  const made = new Map()
  root.traverse((o) => {
    if (!o.isMesh) return
    const mats = Array.isArray(o.material) ? o.material : [o.material]
    const converted = mats.map((m) => {
      if (made.has(m)) return made.get(m)
      const lm = new THREE.MeshLambertMaterial({
        name: m.name, color: m.color, map: m.map || null, emissive: m.emissive, emissiveMap: m.emissiveMap || null,
        transparent: m.transparent, opacity: m.opacity, side: m.side, flatShading: cfg.smooth !== true,
      })
      const lower = (m.name || '').toLowerCase()
      lm.userData.paint = !m.map && (bodyNames.length ? bodyNames.includes(lower) : /body|paint/.test(lower))
      made.set(m, lm)
      return lm
    })
    o.material = Array.isArray(o.material) ? converted : converted[0]
  })

  // wheels: the top-most nodes whose name matches, each wrapped as pivot -> spin -> wheel
  const pattern = new RegExp(cfg.wheels || 'wheel|tyre|tire', 'i')
  const found = []
  const walk = (node) => {
    for (const child of [...node.children]) {
      if (pattern.test(child.name) && hasMesh(child)) found.push(child)
      else walk(child)
    }
  }
  const hasMesh = (n) => { let any = false; n.traverse((o) => { if (o.isMesh) any = true }); return any }
  walk(root)

  const rear = []
  for (const w of found) {
    const wb = new THREE.Box3().setFromObject(w)
    const c = wb.getCenter(new THREE.Vector3())
    const sz = wb.getSize(new THREE.Vector3())
    const isFront = c.z > 0
    const pivot = new THREE.Group()
    pivot.position.copy(c)
    pivot.userData.wheelRole = isFront ? 'front' : 'rear'
    const spin = new THREE.Group()
    pivot.add(spin)
    root.add(pivot)
    root.updateMatrixWorld(true)
    spin.attach(w) // re-parent without moving it
    if (!isFront) rear.push({ c, sz })
  }

  // where the rear tyres touch the ground, for skid marks and smoke
  const rearZ = box.min.z
  let rearWheelX = carSize.x * 0.42
  let rearWheelZ = box.min.z + length * 0.22
  if (rear.length) {
    rearWheelZ = rear.reduce((a, r) => a + r.c.z, 0) / rear.length
    const pair = rear.length === 1 && rear[0].sz.x > carSize.x * 0.6 // one mesh holding both rear wheels
    rearWheelX = pair ? (rear[0].sz.x / 2) * 0.88 : rear.reduce((a, r) => a + Math.abs(r.c.x), 0) / rear.length
  }
  root.userData.dims = {
    rearWheelX, rearWheelZ, rearZ,
    exhaustX: carSize.x * 0.25,
    exhaustY: Math.min(0.6, Math.max(0.2, carSize.y * 0.3)),
  }
  root.userData.wheelCount = found.length

  if (pbrLevel() !== 'high') { pairRearWheels(root); shareColours(root) }
  mergeStatic(root)

  const tris = triangleCount(root)
  if (tris > MAX_RECOMMENDED_TRIANGLES) console.warn(`Car "${cfg.id}" has ${Math.round(tris)} triangles; under ~${MAX_RECOMMENDED_TRIANGLES} keeps phones smooth.`)
  if (!found.length) console.info(`Car "${cfg.id}": no wheel nodes matched /${pattern.source}/, so its wheels won't spin. See CAR_GUIDE.md.`)
  return root
}

function loadGlbTemplate(cfg) {
  if (!glbTemplates.has(cfg.id)) {
    glbTemplates.set(cfg.id, gltfLoader.loadAsync(cfg.file).then((gltf) => prepareGlbCar(gltf.scene, cfg)))
  }
  return glbTemplates.get(cfg.id)
}

async function buildGlbCar(cfg, colorHex) {
  const template = await loadGlbTemplate(cfg)
  const vehicle = template.clone(true)
  const wheels = []
  vehicle.traverse((o) => {
    const role = o.userData.wheelRole
    if (role) wheels.push({ pivot: o, spin: o.children[0], isFront: role === 'front' })
  })
  // paint: give this instance its own copy of the body materials, then tint them
  vehicle.traverse((o) => {
    if (!o.isMesh) return
    const paint = (m) => {
      if (!m.userData.paint) return m
      const c = m.clone()
      c.userData.paint = true
      c.color.setHex(colorHex)
      c.emissive.setHex(colorHex).multiplyScalar(PAINT_LIFT) // a little self-light so cars read in shade
      return c
    }
    o.material = Array.isArray(o.material) ? o.material.map(paint) : paint(o.material)
  })
  return { vehicle, wheels, dims: { ...template.userData.dims } }
}

// ---------------- dispatcher ----------------

const BUILDERS = {
  police: buildPolice,
}

/** Returns { vehicle: THREE.Group, wheels: [{pivot, isFront}] } for the given
 * car type, tinted to colorHex where the model supports recoloring. An unknown
 * id gives the default car; a model that fails to load gives the placeholder. */
async function buildCarPlain(carTypeId, colorHex) {
  const glb = GLB_CONFIGS.get(carTypeId) || (BUILDERS[carTypeId] ? null : GLB_CONFIGS.get(DEFAULT_CAR_ID))
  const builder = glb ? (hex) => buildGlbCar(glb, hex) : BUILDERS[carTypeId] || buildPlaceholder
  try {
    return await builder(colorHex)
  } catch (e) {
    console.warn(`Car type "${carTypeId}" failed to load, using a plain placeholder:`, e)
    return buildPlaceholder(colorHex)
  }
}

/** Every car, in game and in the garage, gets the textured glossy paint. */
export async function buildCar(...args) {
  const built = await buildCarPlain(...args)
  const level = pbrLevel()
  if (level) upgradeCar(built.vehicle, level)
  else texturize(built.vehicle, true)
  return built
}
