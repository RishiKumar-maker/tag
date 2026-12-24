import * as THREE from '../lib/three.module.min.js'
import * as settings from './settings.js'
import {
  VIEWS, VIEW_IDS, DEFAULT_VIEW, DISTANCE_SCALE, MAX_DT, LEAN, ROLL_GAIN,
  LOOK_PITCH_MIN, LOOK_PITCH_MAX, LOOK_IDLE_DELAY, LOOK_RETURN_RATE, LOOK_YAW_PER_PIXEL, LOOK_PITCH_PER_PIXEL,
  smoothFactor, wrapAngle, approachAngle, forwardOf, leftOf,
  chasePose, bumperPose, topPose, targetFov,
  nextView, cleanViewList, pickStartView, stepDistance,
} from './cameraMath.js'

/**
 * Owns the camera: which view is active, how it eases, look-back, snapping after
 * a teleport, a small nudge on impacts and the opening swoop.
 *
 *   map  anything with followDistance, followHeight, camDecay, cameraBounds, cameraMinY
 *        (the GameScene; read every frame, so a map can change them)
 *   prefs  { get(key), set(key, value) } (the settings module by default)
 *   reducedMotion  () => boolean
 *
 * The maths lives in cameraMath.js; this file only moves the real camera.
 */
export class CameraRig {
  constructor(camera, { map, prefs = settings, reducedMotion = () => false } = {}) {
    this.camera = camera
    this.map = map || {}
    this.prefs = prefs
    this.reducedMotion = reducedMotion

    this.views = [...VIEW_IDS]
    this.modeDefault = DEFAULT_VIEW
    this.viewId = DEFAULT_VIEW

    this.lookBackHeld = false
    this.lookYaw = 0 // the player's own look-around (swipe, drag), radians, eased back to 0
    this.lookPitch = 0
    this._lookHeld = false
    this._lookIdle = 0
    this.lookBack = 0 // eased 0..1

    this._pos = new THREE.Vector3(0, 8, -10) // the smoothed camera position (shake is added on top)
    this._look = new THREE.Vector3()
    this._needSnap = true
    this._lean = 0
    this._topHeading = null
    this._bumperHeading = null
    this._ballHeading = null
    this._intro = 0
    this._introDur = 0
    this._nudge = 0
    this._nudgeAmp = 0
    this._fpCar = null
    this._listeners = []
  }

  // ------------------------------------------------------------------ views
  /** Which views this mode offers. The saved choice is used if it is in the list. */
  setViews(list, defaultId = DEFAULT_VIEW) {
    this.views = cleanViewList(list)
    this.modeDefault = defaultId
    this._setView(pickStartView(this.views, this.prefs.get('cameraView'), defaultId))
  }

  get view() { return VIEWS[this.viewId] }

  select(id) {
    if (!this.views.includes(id)) return false
    this._setView(id)
    this.prefs.set('cameraView', id) // remembered for next time
    this.resetLook()
    return true
  }

  /** 1-based, so the number keys line up with the order of the cycle. */
  selectNumber(n) { return this.views[n - 1] ? this.select(this.views[n - 1]) : false }

  cycle() { return this.select(nextView(this.views, this.viewId)) }

  _setView(id) {
    if (id === this.viewId && this._announced) return
    this.viewId = id
    this._announced = true
    for (const fn of this._listeners) fn(VIEWS[id])
  }

  /** fn(view) runs whenever the view changes (the HUD pill shows its name). */
  onChange(fn) {
    this._listeners.push(fn)
    fn(this.view)
  }

  setLookBack(held) { this.lookBackHeld = !!held }

  /** A swipe or mouse drag: orbit the camera round the car (dYaw) and raise or lower it (dPitch), in radians. */
  look(dYaw, dPitch = 0) {
    this.lookYaw += dYaw
    if (this.lookYaw > Math.PI) this.lookYaw -= Math.PI * 2
    else if (this.lookYaw < -Math.PI) this.lookYaw += Math.PI * 2
    this.lookPitch = Math.min(LOOK_PITCH_MAX, Math.max(LOOK_PITCH_MIN, this.lookPitch + dPitch))
    this._lookHeld = true
    this._lookIdle = 0
  }

  /** A drag in screen pixels: dragging right looks right, dragging down lifts the camera. */
  drag(dx, dy) {
    this.look(-dx * LOOK_YAW_PER_PIXEL, dy * LOOK_PITCH_PER_PIXEL)
  }

  /** The finger or mouse button was released: after a moment the camera eases back behind the car. */
  endLook() {
    this._lookHeld = false
    this._lookIdle = 0
    if (this.reducedMotion()) { this.lookYaw = 0; this.lookPitch = 0 } // no easing: straight back
  }

  /** Back behind the car at once (a new round, a different view). */
  resetLook() {
    this.lookYaw = 0
    this.lookPitch = 0
    this._lookHeld = false
  }

  /** Mouse wheel and the distance setting: -1 = closer, +1 = further. Returns the new preset. */
  stepDistance(dir) {
    const next = stepDistance(this.prefs.get('cameraDistance'), dir)
    this.prefs.set('cameraDistance', next)
    return next
  }

  // ----------------------------------------------------------------- events
  /** A short shake after an impact. `speed` is how hard the hit was. */
  nudge(speed = 8) {
    if (this.reducedMotion()) return
    this._nudge = 0.15
    this._nudgeAmp = Math.min(0.25, Math.max(0.04, speed * 0.012))
  }

  /** The car was teleported (round start, kickoff): jump straight to it, no sweep across the map. */
  snap() { this._needSnap = true; this.resetLook() }

  /** Start from a wide, high shot and settle in behind the car. */
  intro(seconds = 1.4) {
    if (this.reducedMotion()) return
    this._intro = this._introDur = seconds
  }

  // ----------------------------------------------------------------- update
  update(car, dt, { ballTarget = null } = {}) {
    dt = Math.min(Math.max(dt, 0), MAX_DT)
    const motion = this.reducedMotion() ? 0 : 1
    const view = this.view
    const map = this.map
    const anim = car.animator
    const prefs = this.prefs

    // own car is hidden while the eye sits at the bumper
    this._syncFirstPerson(car, view.kind === 'bumper')

    // the look-around eases back behind the car a moment after the player lets go
    if (!this._lookHeld && (this.lookYaw !== 0 || this.lookPitch !== 0)) {
      this._lookIdle += dt
      if (this._lookIdle > LOOK_IDLE_DELAY) {
        const k = smoothFactor(LOOK_RETURN_RATE, dt)
        this.lookYaw -= this.lookYaw * k
        this.lookPitch -= this.lookPitch * k
        if (Math.abs(this.lookYaw) < 0.002) this.lookYaw = 0
        if (Math.abs(this.lookPitch) < 0.002) this.lookPitch = 0
      }
    }

    // eased helpers
    const lookBackGoal = this.lookBackHeld && view.kind !== 'top' ? 1 : 0
    this.lookBack += (lookBackGoal - this.lookBack) * smoothFactor(16, dt)
    if (Math.abs(lookBackGoal - this.lookBack) < 0.002) this.lookBack = lookBackGoal
    const lookBack = this.lookBack
    this._lean += ((car.input?.steer || 0) * LEAN * motion - this._lean) * smoothFactor(4, dt)

    const s = {
      x: car.position.x, z: car.position.z, heading: car.heading,
      vx: car.velocity.x, vz: car.velocity.z, speed: car.speed,
      speedFraction: car.speedFraction || 0,
      driftBlend: anim ? anim.driftBlend : 0,
      lean: this._lean,
    }

    // opening swoop: starts wide and high, eases in
    let introScale = 1
    if (this._intro > 0) {
      this._intro = Math.max(0, this._intro - dt)
      const t = 1 - this._intro / this._introDur
      introScale = 1 + 0.7 * (1 - t) ** 3 // 1.7 -> 1, easing out
    }

    // ball cam (Car Soccer): swing round behind the car so the ball stays in view
    let camHeading
    let lookOverride = null
    if (ballTarget && view.kind !== 'bumper') {
      const dx = ballTarget.x - s.x
      const dz = ballTarget.z - s.z
      const dist = Math.hypot(dx, dz)
      if (this._ballHeading === null) this._ballHeading = s.heading
      if (dist > 3) {
        this._ballHeading = approachAngle(this._ballHeading, Math.atan2(dx, dz), 5, dt)
        const reach = Math.min(dist, 14) * 0.25
        lookOverride = { x: (dx / dist) * reach, z: (dz / dist) * reach }
      }
      camHeading = this._ballHeading
    } else {
      this._ballHeading = null
    }

    const distScale = DISTANCE_SCALE[prefs.get('cameraDistance')] ?? 1
    let pose
    let decay = map.camDecay ?? 7
    if (view.kind === 'bumper') {
      if (this._bumperHeading === null) this._bumperHeading = s.heading
      this._bumperHeading = approachAngle(this._bumperHeading, s.heading, 22, dt) // takes the edge off key-press steering
      pose = bumperPose({ ...s, heading: this._bumperHeading }, view, { nose: Math.max(1.2, -car.dims.rearZ), lookBack, lookYaw: this.lookYaw, lookPitch: this.lookPitch })
      decay = 30 // rigid: it is bolted to the car
    } else if (view.kind === 'top') {
      const wantHeading = camHeading ?? s.heading
      if (this._topHeading === null) this._topHeading = wantHeading
      this._topHeading = approachAngle(this._topHeading, wantHeading, 5, dt)
      pose = topPose(s, view, { heading: this._topHeading + this.lookYaw, northUp: !!prefs.get('topDownNorthUp'), distScale, motion })
    } else {
      pose = chasePose(s, view, {
        baseD: map.followDistance ?? 7.2, baseH: map.followHeight ?? 4.4,
        distScale, introScale, minY: map.cameraMinY ?? 1.6, bounds: map.cameraBounds,
        motion, lookBack, camHeading, lookOverride, lookYaw: this.lookYaw, lookPitch: this.lookPitch,
      })
      if (lookBack > 0.001 && lookBack < 0.999) decay += 5 // swing round a little quicker
    }

    // position
    if (this._needSnap) {
      this._pos.set(pose.px, pose.py, pose.pz)
      this._topHeading = camHeading ?? s.heading
      this._bumperHeading = s.heading
      this._lean = 0
      this.camera.fov = targetFov(view, this.camera.aspect, { fovSetting: prefs.get('fov'), motion, speedFraction: s.speedFraction })
      this.camera.updateProjectionMatrix()
      this._needSnap = false
    } else {
      const t = smoothFactor(decay, dt)
      this._pos.x += (pose.px - this._pos.x) * t
      this._pos.y += (pose.py - this._pos.y) * t
      this._pos.z += (pose.pz - this._pos.z) * t
    }

    // a small shake on impacts, added on top so it never feeds back into the follow
    let shakeX = 0
    let shakeY = 0
    if (this._nudge > 0) {
      this._nudge = Math.max(0, this._nudge - dt)
      const k = this._nudge / 0.15
      shakeX = (Math.random() - 0.5) * 2 * this._nudgeAmp * k
      shakeY = (Math.random() - 0.5) * 2 * this._nudgeAmp * k
    }
    const lift = car.position?.y || 0 // follow the car up and down hills
    this.camera.position.set(this._pos.x + shakeX, this._pos.y + shakeY + lift, this._pos.z)
    this._look.set(pose.lx, pose.ly, pose.lz)
    this.camera.lookAt(this._look.x, this._look.y + lift, this._look.z)

    // field of view eases toward its target (aspect-aware, wider with speed and boost)
    const fovT = targetFov(view, this.camera.aspect, {
      fovSetting: prefs.get('fov'), motion, speedFraction: s.speedFraction, boosted: car.isBoosted(),
    })
    if (Math.abs(fovT - this.camera.fov) > 0.01) {
      this.camera.fov += (fovT - this.camera.fov) * smoothFactor(4, dt)
      this.camera.updateProjectionMatrix()
    }

    if (view.kind === 'chase' && motion && anim) this.camera.rotateZ(anim.roll * ROLL_GAIN) // bank into the turn
  }

  _syncFirstPerson(car, on) {
    if (this._fpCar && (this._fpCar !== car || !on)) { this._fpCar.setFirstPerson?.(false); this._fpCar = null }
    if (on && this._fpCar !== car) { car.setFirstPerson?.(true); this._fpCar = car }
  }

  /** Puts the car back to normal (leaving the game, ending the round). */
  dispose() {
    this._syncFirstPerson(null, false)
    this._listeners.length = 0
  }
}

export { forwardOf, leftOf, wrapAngle }
