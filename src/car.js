import * as THREE from '../lib/three.module.min.js'
import { carShadow } from './shadows.js'
import { NITRO } from './stunts.js'
import {
  CHASER_SPEED_MULTIPLIER, STUN_MS, SLIP_MS, SLIP_TRACTION, BOOST_MS, BOOST_MULTIPLIER, SHIELD_MS,
} from './constants.js'
import { CarAnimator } from './carAnimation.js'
import { createShieldVisual, createBoostFlames } from './abilityModels.js'

// Tuned constants for the arcade drift model. Feel free to nudge these.
export const PHYSICS = {
  maxForwardSpeed: 26,
  maxReverseSpeed: 13,   // a full pull back; a light one is capped lower (see reverseCapMin)
  reverseCapMin: 0.55,   // the reverse speed cap at the lightest pull, as a fraction of maxReverseSpeed
  reverseForce: 28,      // how hard the engine pushes the car backward (braking uses brakeForce)
  reverseTurnFactor: 0.55, // steering authority a reversing car keeps, so it can still swing around
  engineForce: 34,
  brakeForce: 46,
  dragCoeff: 1.1,
  turnRateBase: 2.8,     // rad/s at full speed
  gripTraction: 9,       // higher = lateral slip dies out fast (grippy)
  driftTraction: 1.6,    // lower = lateral slip persists (slides)
  driftTurnBoost: 1.35,  // extra rotation while drifting, for that swingy feel
  driftMinSpeed: 4,      // must be moving at least this fast to drift
  carRadius: 1.25,       // rough bounding radius for collisions
}

const REMOTE_SMOOTH_DECAY = 12 // higher = snaps to network state faster
// A smoothed follower trails a moving target by (speed / decay), about two car lengths at full
// speed. So remote cars aim a little AHEAD of their last snapshot (dead reckoning): the time the
// snapshot has been waiting, plus that trailing time. Then the smoothed car lands on the real one.
const REMOTE_LEAD_S = 1 / REMOTE_SMOOTH_DECAY
const REMOTE_MAX_AHEAD_S = 0.2 // never extrapolate further than this (a lost packet shouldn't fling a car)

function createNameSprite(name) {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 64
  const ctx = canvas.getContext('2d')

  ctx.font = '600 30px system-ui, -apple-system, sans-serif'
  const textWidth = ctx.measureText(name).width
  const pillWidth = Math.min(canvas.width - 8, textWidth + 40)
  const pillHeight = 44
  const x = (canvas.width - pillWidth) / 2
  const y = (canvas.height - pillHeight) / 2
  const r = pillHeight / 2

  ctx.fillStyle = 'rgba(30, 23, 48, 0.55)'
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + pillWidth - r, y)
  ctx.arcTo(x + pillWidth, y, x + pillWidth, y + r, r)
  ctx.lineTo(x + pillWidth, y + pillHeight - r)
  ctx.arcTo(x + pillWidth, y + pillHeight, x + pillWidth - r, y + pillHeight, r)
  ctx.lineTo(x + r, y + pillHeight)
  ctx.arcTo(x, y + pillHeight, x, y + pillHeight - r, r)
  ctx.lineTo(x, y + r)
  ctx.arcTo(x, y, x + r, y, r)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = '#f5f0fa'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(name, canvas.width / 2, canvas.height / 2 + 2)

  const texture = new THREE.CanvasTexture(canvas)
  texture.minFilter = THREE.LinearFilter
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false })
  const sprite = new THREE.Sprite(material)
  sprite.scale.set(2.1, 0.53, 1)
  sprite.position.set(0, 2.35, 0)
  return sprite
}

export class Car {
  constructor({ color = 0xff8c69, isLocal = false, vehicle, wheels, dims, name = '' } = {}) {
    this.isLocal = isLocal
    this.color = color

    this.position = new THREE.Vector3(0, 0, 0)
    this.heading = 0 // radians, 0 = facing +Z
    this.velocity = new THREE.Vector3()
    this.speed = 0
    this.isDrifting = false
    this.speedFraction = 0 // |speed| / this car's current top speed, 0..1 (camera + audio)
    this.isChaser = false
    this.statusEffects = { stunnedUntil: 0, slippingUntil: 0, boostUntil: 0, shieldUntil: 0 }
    this.surface = null // the ground zone under the car (shallow water...): { speed, grip }, set by the game each frame

    this.input = { throttle: 0, steer: 0, drift: false }
    this.netTarget = null
    this._yawDir = 1 // which way "steer left" turns the car: +1 going forward, -1 going backward (eased between)

    this._forward = new THREE.Vector3()
    this._right = new THREE.Vector3()

    this.wheels = wheels || []
    this.dims = dims || { rearWheelX: 0.83, rearWheelZ: -0.85, rearZ: -1.3, exhaustX: 0.42, exhaustY: 0.34 }
    this.mesh = this._assembleMesh(vehicle, name)
    this.animator = new CarAnimator({ body: this.body, wheels: this.wheels })
  }

  _assembleMesh(vehicle, name) {
    const group = new THREE.Group()
    // Only the vehicle sits in `body`, so roll/pitch tilts the car without
    // tilting its shadow, status ring or name tag.
    this.body = new THREE.Group()
    if (vehicle) this.body.add(vehicle)
    group.add(this.body)

    this.boostFlames = createBoostFlames(this.dims)
    this.body.add(this.boostFlames.object)

    const shadows = carShadow(vehicle)
    this.patch = shadows[0]
    group.add(...shadows)

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.7, 1.95, 24),
      new THREE.MeshBasicMaterial({ color: 0xff8c69, transparent: true, opacity: 0.9, side: THREE.DoubleSide, toneMapped: false })
    )
    ring.rotation.x = -Math.PI / 2
    ring.position.y = 0.075
    ring.visible = false
    group.add(ring)
    this.statusRing = ring

    this.nameSprite = name ? createNameSprite(name) : null
    if (this.nameSprite) group.add(this.nameSprite)

    this.shield = createShieldVisual()
    group.add(this.shield.object)

    return group
  }

  /** Apply a status effect. Shield blocks any hostile effect except itself.
   * Returns false if the effect was blocked. */
  applyEffect(type, now = Date.now()) {
    if (type !== 'shield' && this.isShielded(now)) return false
    if (type === 'stun') this.statusEffects.stunnedUntil = Math.max(this.statusEffects.stunnedUntil, now + STUN_MS)
    else if (type === 'slip') this.statusEffects.slippingUntil = Math.max(this.statusEffects.slippingUntil, now + SLIP_MS)
    else if (type === 'boost') this.statusEffects.boostUntil = now + BOOST_MS
    else if (type === 'shield') this.statusEffects.shieldUntil = now + SHIELD_MS
    return true
  }

  isShielded(now = Date.now()) {
    return now < this.statusEffects.shieldUntil
  }

  isBoosted(now = Date.now()) {
    return now < this.statusEffects.boostUntil || this.nitro?.level > 0
  }

  /** The Bumper camera sits at the nose, so hide what would surround or block it:
   * the body, name tag, status ring and shield bubble. */
  setFirstPerson(on) {
    this._firstPerson = !!on
    this.body.visible = !on
    if (this.nameSprite) this.nameSprite.visible = !on
    this.statusRing.visible = !!this.isChaser && !on
  }

  setChaserVisual(isChaser, teamColorHex) {
    this.isChaser = isChaser
    this.statusRing.visible = isChaser && !this._firstPerson
    if (isChaser) this.statusRing.material.color.setHex(teamColorHex ?? 0xff8c69)
  }

  applyInput(input) {
    this.input = input
  }

  /** Local physics step, only used for the player's own car. */
  /** The ground under the car this frame: null, or { kind, speed, grip } as from zoneAt (1 = no change). */
  setSurface(surface) {
    this.surface = surface
  }

  step(dt) {
    dt = Math.min(dt, 0.05)
    const now = Date.now()
    const stunned = now < this.statusEffects.stunnedUntil
    const slipping = now < this.statusEffects.slippingUntil
    const boosted = now < this.statusEffects.boostUntil

    const rawInput = this.input
    const throttle = stunned ? 0 : rawInput.throttle
    const steer = stunned ? 0 : rawInput.steer
    const drift = stunned ? false : rawInput.drift

    if (this.stunt?.air) { // in the air the car flies where it was thrown: only a little nose steer
      this.heading += steer * 0.3 * dt
      this.position.addScaledVector(this.velocity, dt)
      this.isDrifting = false
      this._animate(dt, steer)
      return
    }
    const nitro = this.nitro?.level || 0
    const speedMult = (this.isChaser ? CHASER_SPEED_MULTIPLIER : 1) * Math.max(boosted ? BOOST_MULTIPLIER : 1, NITRO.boost[nitro])
    const maxForward = PHYSICS.maxForwardSpeed * speedMult
    const surfaceSpeed = this.surface ? this.surface.speed : 1
    const engineForce = PHYSICS.engineForce * speedMult * surfaceSpeed // wading is slower to get going too

    const speedFactor = THREE.MathUtils.clamp(Math.abs(this.speed) / maxForward, 0.15, 1)
    const wet = !!this.surface?.drift && Math.abs(this.speed) > 7 // soaked ground: the tail is always out
    this.isDrifting = wet || (!!drift && Math.abs(this.speed) > PHYSICS.driftMinSpeed)
    if (wet) this.heading += Math.sin(this.sway = (this.sway || 0) + dt * 2.6) * 0.16 * dt // a restless rear end

    // Which way steering turns the car flips when it travels backward, so the
    // rear swings toward the side the stick points (like a real car backing up).
    // Following the real motion exactly would snap at the instant the car
    // crosses zero speed, so it eases between the two instead. A car that is
    // nearly stopped but being told to reverse already steers like a reversing
    // one, so pulling back at a standstill and turning works straight away.
    // The wheel-turn visual below intentionally keeps using the raw `steer`.
    const wantsBack = throttle < 0 && this.speed < 1
    const dirTarget = this.speed > 0.8 ? 1 : this.speed < -0.8 ? -1 : (wantsBack ? -1 : 1)
    this._yawDir += (dirTarget - this._yawDir) * Math.min(1, 14 * dt)

    // A reversing car has a low top speed, which alone would leave it turning
    // sluggishly. Give it a floor on its steering authority.
    const backward = THREE.MathUtils.clamp(-this.speed / 3, 0, 1)
    const authority = Math.max(speedFactor, PHYSICS.reverseTurnFactor * backward)

    const turnBoost = this.isDrifting ? PHYSICS.driftTurnBoost : 1
    this.heading += steer * this._yawDir * (this.surface?.heavy && !this.isDrifting ? Math.max(0.55, Math.min(1, 1 - (Math.hypot(this.velocity.x, this.velocity.z) - 13) / 28)) : 1) * PHYSICS.turnRateBase * authority * turnBoost * dt

    this._forward.set(Math.sin(this.heading), 0, Math.cos(this.heading))
    this._right.set(Math.cos(this.heading), 0, -Math.sin(this.heading))

    let forwardSpeed = this.velocity.dot(this._forward)
    let lateralSpeed = this.velocity.dot(this._right)

    const grip = this.surface ? this.surface.grip : 1
    const gas = nitro && !stunned && throttle >= 0 ? 1 : throttle // nitro pushes by itself
    if (gas > 0) forwardSpeed += gas * engineForce * dt
    else if (throttle < 0) {
      // braking while still rolling forward is firm; pushing backward is gentler.
      // How far the stick is pulled sets the reverse speed: it never *accelerates*
      // the car past that cap, but it won't snap a faster car down to it either.
      const before = forwardSpeed
      const force = forwardSpeed > 0.3 ? PHYSICS.brakeForce * (0.4 + 0.6 * grip) : PHYSICS.reverseForce // long braking on mud
      forwardSpeed += throttle * force * dt
      const cap = -PHYSICS.maxReverseSpeed * THREE.MathUtils.lerp(PHYSICS.reverseCapMin, 1, Math.min(1, -throttle))
      if (forwardSpeed < cap) forwardSpeed = Math.max(forwardSpeed, Math.min(before, cap))
    }

    forwardSpeed *= Math.max(0, 1 - PHYSICS.dragCoeff * dt)
    // above top speed (nitro just ended) the car eases down instead of stopping dead
    forwardSpeed = THREE.MathUtils.clamp(forwardSpeed, -PHYSICS.maxReverseSpeed, Math.max(maxForward, this.speed - 16 * dt))
    if (surfaceSpeed < 1) {
      // water, mud: a lower top speed, eased into so driving in at full speed slows you over a moment, not with a jolt
      const cap = maxForward * surfaceSpeed
      if (forwardSpeed > cap) forwardSpeed -= (forwardSpeed - cap) * Math.min(1, 3 * dt)
    }

    // less grip on the surface means the car slides on sideways for longer (it keeps its steering)
    const traction = wet && !slipping ? 1.2 : (slipping ? SLIP_TRACTION : (this.isDrifting ? PHYSICS.driftTraction : PHYSICS.gripTraction)) * (this.surface ? this.surface.grip : 1)
    lateralSpeed *= Math.max(0, 1 - traction * dt)

    this.velocity.copy(this._forward).multiplyScalar(forwardSpeed).addScaledVector(this._right, lateralSpeed)
    this.position.addScaledVector(this.velocity, dt)
    this.speed = forwardSpeed
    this.speedFraction = THREE.MathUtils.clamp(Math.abs(forwardSpeed) / maxForward, 0, 1)
    this.slipping = slipping

    this._animate(dt, steer)
  }

  /** Remote cars don't run physics locally; they smoothly chase the last network snapshot. */
  stepRemote(dt) {
    if (!this.netTarget) return
    dt = Math.max(dt, 0.0001)
    const t = 1 - Math.exp(-REMOTE_SMOOTH_DECAY * dt)
    const px = this.position.x
    const pz = this.position.z
    const n = this.netTarget
    const ahead = Math.min((performance.now() - (n.at || 0)) / 1000, REMOTE_MAX_AHEAD_S) + REMOTE_LEAD_S
    this.position.x += (n.position.x + (n.vx || 0) * ahead - px) * t
    this.position.z += (n.position.z + (n.vz || 0) * ahead - pz) * t
    this.heading = this._lerpAngle(this.heading, this.netTarget.heading, t)
    this.isDrifting = this.netTarget.isDrifting

    // No physics for remote cars, so infer their velocity from how far the
    // smoothed position moved. That's all the animator needs to roll, spin
    // and skid them the same way as the local car.
    const k = 1 - Math.exp(-10 * dt)
    this.velocity.x += ((this.position.x - px) / dt - this.velocity.x) * k
    this.velocity.z += ((this.position.z - pz) / dt - this.velocity.z) * k
    // On a slow frame the game's time step is clamped, so the same jump in
    // position looks like a much higher speed. Cap it at what a boosted car can
    // really do, so a laggy host doesn't see remote cars as impossibly fast
    // (which would make their kicks in Car Soccer absurdly strong).
    const inferred = Math.hypot(this.velocity.x, this.velocity.z)
    const cap = PHYSICS.maxForwardSpeed * 1.6
    if (inferred > cap) {
      this.velocity.x *= cap / inferred
      this.velocity.z *= cap / inferred
    }
    this._forward.set(Math.sin(this.heading), 0, Math.cos(this.heading))
    this.speed = this.velocity.dot(this._forward)
    this.speedFraction = THREE.MathUtils.clamp(Math.abs(this.speed) / PHYSICS.maxForwardSpeed, 0, 1)
    this.slipping = Date.now() < this.statusEffects.slippingUntil

    this._animate(dt, null)
  }

  setNetworkSnapshot(x, z, heading, isDrifting) {
    const now = performance.now()
    if (!this.netTarget) {
      this.netTarget = { position: new THREE.Vector3(x, 0, z), heading, isDrifting, vx: 0, vz: 0, at: now }
      return
    }
    const n = this.netTarget
    // How fast is it really going? Compare with the previous snapshot. A jump faster than any car can
    // drive is a teleport (a kickoff reset), and a near-standstill is a stop: neither should be extrapolated.
    const gap = (now - n.at) / 1000
    const vx = gap > 0.01 && gap < 0.4 ? (x - n.position.x) / gap : 0
    const vz = gap > 0.01 && gap < 0.4 ? (z - n.position.z) / gap : 0
    const speed = Math.hypot(vx, vz)
    if (speed > PHYSICS.maxForwardSpeed * 1.8 || speed < 1.5) {
      n.vx = 0
      n.vz = 0
    } else {
      n.vx += (vx - n.vx) * 0.6
      n.vz += (vz - n.vz) * 0.6
    }
    n.position.set(x, 0, z)
    n.heading = heading
    n.isDrifting = isDrifting
    n.at = now
  }

  _lerpAngle(a, b, t) {
    let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI
    if (diff < -Math.PI) diff += Math.PI * 2
    return a + diff * t
  }

  /** Feed the animator this frame's motion, then place the mesh. */
  _animate(dt, steerInput) {
    this._forward.set(Math.sin(this.heading), 0, Math.cos(this.heading))
    this._right.set(Math.cos(this.heading), 0, -Math.sin(this.heading)) // +X side when heading is 0, i.e. the car's left
    this.animator.update(dt, {
      heading: this.heading,
      forwardSpeed: this.velocity.dot(this._forward),
      lateralSpeed: this.velocity.dot(this._right),
      steer: steerInput,
      isDrifting: this.isDrifting,
      slipping: !!this.slipping,
    })
    this._syncMesh(dt)
  }

  _syncMesh(dt) {
    this.mesh.position.copy(this.position)
    this.mesh.rotation.y = this.heading
    const now = Date.now()
    this.shield.update(dt, this.statusEffects.shieldUntil - now)
    if (this._firstPerson) this.shield.object.visible = false
    this.boostFlames.update(dt, this.isBoosted(now))
  }
}
