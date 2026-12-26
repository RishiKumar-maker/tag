import * as THREE from '../lib/three.module.min.js'
import { buildCar } from './carLibrary.js'

const CORAL = 0xff8c69
const LAVENDER = 0xb8a6e0
const MINT = 0x7fdbb6

function addLights(scene) {
  scene.add(new THREE.HemisphereLight(0xfff1dd, 0x8f86b8, 1.25))
  const sun = new THREE.DirectionalLight(0xffe3b8, 1.15)
  sun.position.set(3, 5, 2)
  scene.add(sun)
}

/** The car on its pedestal in the middle of the Home and Garage screens. It
 * draws into a transparent canvas, so the menu's background shows around it. */
export class CarPreview {
  constructor(canvas) {
    this.canvas = canvas
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
    this.renderer.toneMapping = THREE.NeutralToneMapping
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))

    this.scene = new THREE.Scene()
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 40)
    this.camera.position.set(5.0, 3.3, 8.2)
    this._target = new THREE.Vector3(0, -0.15, 0)
    this.camera.lookAt(this._target)
    addLights(this.scene)
    this._buildPedestal()

    this.currentGroup = null
    this.spinY = 0.6
    this._requestId = 0

    this._onResize = this._onResize.bind(this)
    window.addEventListener('resize', this._onResize)
    // the canvas moves and changes size when the tab changes; follow it
    if (typeof ResizeObserver === 'function') new ResizeObserver(this._onResize).observe(canvas)
    this._onResize()
  }

  _buildPedestal() {
    const mat = (color) => new THREE.MeshLambertMaterial({ color, flatShading: true })
    const group = new THREE.Group()
    const top = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.8, 0.3, 40), mat(0x3a3248)) // dark, so any paint colour stands out on it
    top.position.y = -0.15
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(1.82, 1.82, 0.07, 40), new THREE.MeshBasicMaterial({ color: MINT }))
    rim.position.y = -0.3
    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 2.15, 0.9, 40), mat(LAVENDER))
    base.position.y = -0.8
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(1.45, 32),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false })
    )
    shadow.rotation.x = -Math.PI / 2
    shadow.position.y = 0.004
    group.add(base, rim, top, shadow)
    this.scene.add(group)
  }

  /** Swap the displayed car. Safe to call again before a previous swap
   * finishes loading -- only the most recent request wins. */
  async setCar(carTypeId, colorHex) {
    const requestId = ++this._requestId
    const { vehicle } = await buildCar(carTypeId, colorHex)
    if (requestId !== this._requestId) return // a newer selection arrived first

    if (this.currentGroup) this.scene.remove(this.currentGroup)
    this.currentGroup = vehicle
    this.scene.add(vehicle)
  }

  render(dt) {
    if (this.currentGroup) {
      this.spinY += dt * 0.55
      this.currentGroup.rotation.y = this.spinY
    }
    this.renderer.render(this.scene, this.camera)
  }

  /** Call when the canvas changes size (a tab switch moves it). */
  resize() {
    this._onResize()
  }

  _onResize() {
    const w = this.canvas.clientWidth
    const h = this.canvas.clientHeight
    if (!w || !h) return // hidden right now
    const aspect = w / h
    this.camera.aspect = aspect
    // Pick the field of view that keeps the whole pedestal (about 5.8 wide) and the
    // car on top (about 3.6 tall) in frame, whatever shape the canvas is.
    const distance = this.camera.position.distanceTo(this._target)
    const halfExtent = Math.max(3.6 / 2, 5.8 / 2 / aspect)
    this.camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(halfExtent / distance))
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(w, h, false)
  }
}

// ---------------------------------------------------------------- thumbnails

let thumbRig = null

/** A small still picture of a car, for the Garage list. Resolves to a data
 * URL, or null if it couldn't be drawn. Cars are drawn one at a time on a
 * shared offscreen renderer. */
export async function renderCarThumbnail(carTypeId, colorHex, width = 320, height = 200) {
  try {
    if (!thumbRig) {
      const canvas = document.createElement('canvas')
      const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true })
      renderer.toneMapping = THREE.NeutralToneMapping
      renderer.setPixelRatio(1)
      const scene = new THREE.Scene()
      addLights(scene)
      const camera = new THREE.PerspectiveCamera(28, width / height, 0.1, 40)
      camera.position.set(4.1, 2.2, 5.0)
      camera.lookAt(0, 0.45, 0)
      thumbRig = { canvas, renderer, scene, camera, queue: Promise.resolve() }
    }
    const rig = thumbRig
    // serialise: each render must finish before the next car is swapped in
    const job = rig.queue.then(async () => {
      const { vehicle } = await buildCar(carTypeId, colorHex)
      vehicle.rotation.y = 0.55
      rig.scene.add(vehicle)
      // frame this particular car: a long truck and a small coupe should both fill the picture
      const box = new THREE.Box3().setFromObject(vehicle)
      const size = box.getSize(new THREE.Vector3())
      const centre = box.getCenter(new THREE.Vector3())
      const reach = Math.max(size.x, size.z, size.y * 1.5)
      const dir = new THREE.Vector3(0.62, 0.38, 0.8).normalize()
      rig.camera.position.copy(centre).addScaledVector(dir, reach * 2.05)
      rig.camera.lookAt(centre)
      rig.renderer.setSize(width, height, false)
      rig.renderer.render(rig.scene, rig.camera)
      const url = rig.canvas.toDataURL('image/png')
      rig.scene.remove(vehicle)
      return url
    })
    rig.queue = job.catch(() => {})
    return await job
  } catch (e) {
    return null
  }
}
