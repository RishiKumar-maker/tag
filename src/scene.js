import * as THREE from '../lib/three.module.min.js'
import { scatter, treeGeometry, rockGeometry } from './procgen.js'
import { cloneAbilityModel } from './abilityModels.js'
import * as settings from './settings.js'
import { sunShadows, obstacleShadows } from './shadows.js'
import { pbrLevel, skyMap, upgradeWorld, warmSurfaces } from './materials.js'
import { LOOK, lightWith, dimWorld } from './look.js'
import { DEFAULT_MAP, zoneAt, RACE_MAPS } from './maps.js'
import { samples, EDGE } from './raceTrack.js'
import { pickRamps, addRamps } from './stunts.js'
import { buildHarborMap } from './harborMap.js'
import { buildStadiumMap } from './stadiumMap.js'
import { buildSpeedwayMap } from './raceMap.js'
import { buildForestMap } from './forestMap.js'
import { buildTougeMap } from './tougeMap.js'
import { buildMudMap } from './mudMap.js'
import { CameraRig } from './cameraRig.js'
import { buildAutumnMap } from './autumnMap.js'

export const ARENA_RADIUS = 44

const SKY = 0xf6d9be
const GROUND = 0x8fbfa0

// Deterministic pseudo-random so every client generates the identical layout.
function seededRandom(seed) {
  const x = Math.sin(seed * 12.9898) * 43758.5453
  return x - Math.floor(x)
}

/** Evenly spaced on a ring, every car facing inward (the original arena spawn). */
export function ringSpawn(radius) {
  return (i, n) => {
    const angle = (i / n) * Math.PI * 2
    return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius, heading: angle + Math.PI }
  }
}

/** A map builder receives the GameScene and fills in:
 *   scene.scene        the three.js scene (background, fog, lights, props)
 *   scene.bounds       { shape: 'circle', radius } or { shape: 'rect', halfX, halfZ }
 *   scene.colliders    solid things: { x, z, radius } circles or { x, z, hx, hz } boxes
 *   scene.itemBoxes    via scene._addItemBox(x, z)
 *   scene.spawnPoint   (index, count) => { x, z, heading }
 * and optionally: followHeight/followDistance (the Chase camera, see cameraRig.js), cameraMinY
 * (lowest camera height, for maps with tall objects), cameraBounds ({ halfX, halfZ }:
 * keeps the camera inside the walls), boostPads.
 * To add a map: write a builder, register it here and in maps.js (MAPS). */
const MAP_BUILDERS = {
  arena: (s) => s._buildArenaMap(),
  harbor: buildHarborMap,
  stadium: buildStadiumMap,
  speedway: buildSpeedwayMap,
  forest: buildForestMap,
  touge: buildTougeMap,
  mudpit: buildMudMap,
  grove: buildAutumnMap,
}

const applyPixelRatio = () => sharedRenderer?.setPixelRatio(Math.min(window.devicePixelRatio || 1, settings.PIXEL_RATIO[settings.get('graphics')]))
settings.onChange((key) => { if (key === 'graphics' || key === '*') applyPixelRatio() })

/** One WebGL renderer for the life of the page. Creating a second one on the
 * same canvas (which swapping maps used to do) leaves the old renderer's
 * cached GL state out of step with the real context and corrupts drawing. */
let sharedRenderer = null
function getRenderer(canvas) {
  if (!sharedRenderer || sharedRenderer.domElement !== canvas) {
    sharedRenderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    applyPixelRatio()
    sharedRenderer.shadowMap.enabled = true // only costs anything when a sun casts (see shadows.js)
    sharedRenderer.shadowMap.type = THREE.PCFShadowMap
  }
  return sharedRenderer
}

const BASE_FOV = 64

export class GameScene {
  constructor(canvas, mapId = DEFAULT_MAP) {
    this.canvas = canvas
    this.mapId = MAP_BUILDERS[mapId] ? mapId : DEFAULT_MAP
    this.colliders = [] // static obstacles, used for gameplay collision (see MAP_BUILDERS)
    this.bounds = { shape: 'circle', radius: ARENA_RADIUS }
    this.spawnPoint = ringSpawn(6) // maps can replace this
    this.cameraBounds = null
    this.ballCamTarget = null // { x, z } while the ball cam is on (Car Soccer sets it each frame)
    this.boostPads = []

    this.renderer = getRenderer(canvas)

    this.scene = new THREE.Scene()
    this.camera = new THREE.PerspectiveCamera(BASE_FOV, 1, 0.1, 120)
    this.camera.position.set(0, 8, -10)
    this.followDistance = 7.2 // the Chase view's distance and height; maps can change them. Near and Far scale from these.
    this.followHeight = 4.4
    this.camDecay = 7
    this.cameraMinY = null // the lowest the camera may sit (maps with tall objects raise it)

    const systemReduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    this._systemReduced = systemReduced

    this.itemBoxes = []
    this.minimapBackdrop = null // a map may set { url, halfSize }: a picture of itself from above for the minimap (see minimap.js)
    this.zones = [] // ground zones (water, mud...): see zoneAt in maps.js
    this.mapAnimators = [] // functions (dt, elapsed) a map adds for things that move: leaves, water, sway
    this.assetsReady = Promise.resolve() // a map that loads models in the background replaces this; the game waits for it

    MAP_BUILDERS[this.mapId](this)

    this.cameraRig = new CameraRig(this.camera, { map: this, reducedMotion: () => this.reducedMotion })

    this.carGroup = new THREE.Group()
    this.scene.add(this.carGroup)

    this.look = LOOK[this.mapId]
    this.renderer.toneMapping = THREE.NeutralToneMapping
    this.renderer.toneMappingExposure = this.look.exposure
    if (RACE_MAPS.includes(this.mapId)) {
      this.ramps = pickRamps(samples, EDGE)
      this.nitro = addRamps(this.scene, this.ramps, this.heightAt || (() => 0), skyMap(this.scene.background))
    }
    this.sun = sunShadows(lightWith(this.scene, this.look), this.scene)
    this.sun.level(settings.get('graphics'))
    this.scene.add(obstacleShadows(this.colliders, this.sun.toward, this.heightAt))
    this._dimmed = new WeakSet()
    this._frame = 0
    this.pbr = pbrLevel() // fixed for this map: a change in Settings applies from the next game
    this.sky = skyMap(this.scene.background)
    if (this.pbr) warmSurfaces(this.pbr)
    this._surfaced = new Map()

    this.particleGroup = new THREE.Group()
    this.scene.add(this.particleGroup)

    this._onResize = this._onResize.bind(this)
    window.addEventListener('resize', this._onResize)
    this._onResize()
  }

  _buildArenaMap() {
    this.scene.background = new THREE.Color(SKY)
    this.scene.fog = new THREE.Fog(SKY, 42, 100)
    this._buildLights()
    this._buildGround()
    this._buildFence()
    this._buildObstacles()
    this._buildItemBoxes()
  }

  _buildLights() {
    const hemi = new THREE.HemisphereLight(0xfff1dd, 0x7fa98c, 1.15)
    this.scene.add(hemi)

    const sun = new THREE.DirectionalLight(0xffe3b8, 1.3)
    sun.position.set(30, 40, 20)
    this.scene.add(sun)
  }

  _buildGround() {
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(ARENA_RADIUS, 40),
      new THREE.MeshLambertMaterial({ color: GROUND })
    )
    ground.rotation.x = -Math.PI / 2
    this.scene.add(ground)

    // soft concentric ring markings for a sense of speed/scale, purely decorative
    for (let r = 12; r < ARENA_RADIUS; r += 11) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(r, r + 0.35, 48),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.08, side: THREE.DoubleSide })
      )
      ring.rotation.x = -Math.PI / 2
      ring.position.y = 0.01
      this.scene.add(ring)
    }
  }

  _buildFence() {
    const postGeo = new THREE.BoxGeometry(1.6, 1.1, 0.6)
    const postMat = new THREE.MeshLambertMaterial({ color: 0xada0c9, flatShading: true })
    const count = 32
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2
      const post = new THREE.Mesh(postGeo, postMat)
      post.position.set(Math.cos(angle) * ARENA_RADIUS, 0.55, Math.sin(angle) * ARENA_RADIUS)
      post.rotation.y = -angle
      this.scene.add(post)
    }
  }

  _buildObstacles() {
    const leaves = [0x6fae7c, 0x7fbf8c, 0x8ac98f]
    const trees = [[], [], []], rocks = [[], [], []]

    for (let i = 0; i < 11; i++) {
      const a = seededRandom(i * 3.1 + 1) * Math.PI * 2
      const r = 16 + seededRandom(i * 5.7 + 2) * (ARENA_RADIUS - 26)
      const x = Math.cos(a) * r
      const z = Math.sin(a) * r
      trees[i % 3].push([x, 0, z, seededRandom(i + 40) * 6.28, 0.9 + seededRandom(i + 50) * 0.25])
      this.colliders.push({ x, z, radius: 0.85 })
    }

    for (let i = 0; i < 7; i++) {
      const a = seededRandom(i * 7.3 + 9) * Math.PI * 2
      const r = 14 + seededRandom(i * 4.1 + 4) * (ARENA_RADIUS - 24)
      const x = Math.cos(a) * r
      const z = Math.sin(a) * r
      const scale = 0.8 + seededRandom(i * 2.2 + 6) * 0.9
      rocks[i % 3].push([x, 0.4 * scale, z, seededRandom(i) * 6.28, scale])
      this.colliders.push({ x, z, radius: 1.0 * scale })
    }

    trees.forEach((spots, v) => this.scene.add(scatter(treeGeometry(11 + v, leaves[v]), spots)))
    rocks.forEach((spots, v) => this.scene.add(scatter(rockGeometry(21 + v), spots)))
  }

  // Item box positions are map data, same spirit as the obstacles above --
  // a future second map simply defines a different (or empty) list here.
  _buildItemBoxes() {
    const count = 6
    for (let i = 0; i < count; i++) {
      const a = seededRandom(i * 9.7 + 41) * Math.PI * 2
      const r = 8 + seededRandom(i * 6.3 + 23) * (ARENA_RADIUS - 20)
      this._addItemBox(Math.cos(a) * r, Math.sin(a) * r)
    }
  }

  /** Any map calls this for each pickup. Uses the "?" box model, or the original gem if it didn't load. */
  _addItemBox(x, z) {
    this._fallbackBoxGeo ||= new THREE.OctahedronGeometry(0.55, 0)
    this._fallbackBoxMat ||= new THREE.MeshLambertMaterial({ color: 0xf7d774, flatShading: true, emissive: 0xf7d774, emissiveIntensity: 0.45 })
    const mesh = cloneAbilityModel('itembox') || new THREE.Mesh(this._fallbackBoxGeo, this._fallbackBoxMat.clone())
    mesh.position.set(x, 1.15, z)
    this.scene.add(mesh)
    this.itemBoxes.push({ x, z, mesh })
  }

  setItemBoxVisible(index, visible) {
    const box = this.itemBoxes[index]
    if (box) box.mesh.visible = visible
  }

  animateItemBoxes(dt, elapsed) {
    for (const box of this.itemBoxes) {
      box.mesh.rotation.y += dt * 1.2
      box.mesh.position.y = (this.heightAt?.(box.x, box.z) || 0) + 1.15 + Math.sin(elapsed * 2 + box.x) * 0.12
    }
  }

  addCar(mesh) {
    this.carGroup.add(mesh)
    mesh.traverse((o) => { if (o.material?.isMeshStandardMaterial) o.material.envMap = this.sky }) // reflect this map's sky
  }

  removeCar(mesh) {
    this.carGroup.remove(mesh)
  }

  /** The player's "reduce camera motion" setting, or the device's own preference. */
  get reducedMotion() {
    return settings.get('reduceMotion') || this._systemReduced
  }

  /** Moves the camera to follow `car` (see cameraRig.js for the views). */
  updateCamera(car, dt) {
    this.cameraRig.update(car, dt, { ballTarget: this.ballCamTarget })
    this.sun.follow(car.position)
  }

  /** After a teleport (round start, kickoff) so the camera jumps instead of sweeping across the map. */
  snapCamera() {
    this.cameraRig.snap()
  }

  /** How the ground at (x, z) changes driving: null, or { kind, amount, speed, grip } (see maps.js zoneAt). */
  surfaceAt(x, z) {
    return zoneAt(this.zones, x, z)
  }

  /** Once a frame: whatever the map animates (see mapAnimators). */
  animateMap(dt, elapsed) {
    for (const fn of this.mapAnimators) fn(dt, elapsed)
  }

  render() {
    // now and then, because map models keep arriving after the first frame
    if (this._frame++ % 30 === 0) {
      if (this.pbr) upgradeWorld(this.scene, this.carGroup, this.pbr, this.sky, this._surfaced)
      dimWorld(this.scene, this.carGroup, this.look.world, this._dimmed)
      this.sun.level(settings.get('graphics')) // picks up a change in Settings
    }
    this.renderer.render(this.scene, this.camera)
  }

  _onResize() {
    const w = this.canvas.clientWidth || window.innerWidth
    const h = this.canvas.clientHeight || window.innerHeight
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(w, h, false)
  }

  /** Free this map's GPU memory. The renderer itself is shared and stays alive. */
  dispose() {
    window.removeEventListener('resize', this._onResize)
    this.cameraRig.dispose()
    this.scene.traverse((o) => {
      if (o.isDirectionalLight) o.dispose() // frees its shadow map
      if (!o.isMesh && !o.isInstancedMesh) return
      o.geometry?.dispose()
      const mats = Array.isArray(o.material) ? o.material : [o.material]
      mats.forEach((m) => { for (const v of Object.values(m || {})) if (v?.isTexture) v.dispose(); m?.dispose() }) // textures too, or a painted ground leaks every time the map is rebuilt
    })
    this.scene.clear()
  }
}
