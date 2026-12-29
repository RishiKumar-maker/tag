// Race-map physics: gravity and airtime, springy suspension, jump ramps, wrecks, sinking, and rain.
import * as THREE from '../lib/three.module.min.js'
import { GLTFLoader } from '../lib/GLTFLoader.min.js'

export const GRAVITY = 22
export const CRASH_SPEED = 13 // m/s straight into a wall or car (top speed is 26)
export const RAMP = { length: 7, height: 2 }

/** How much the road turns over `span` samples from i. */
const bend = (s, i, span) => {
  const a = s[(i - span + s.length) % s.length], b = s[(i + span) % s.length]
  return Math.abs(Math.atan2(a.tx * b.tz - a.tz * b.tx, a.tx * b.tx + a.tz * b.tz))
}
const usable = (s) => Array.from({ length: s.length - 100 }, (_, i) => i + 40) // clear of the grid and finish line

/** Side ramps on the straighter stretches, left and right in turn. The middle of the road stays clear. */
export function pickRamps(samples, edge = 10, count = 5) {
  const chosen = []
  for (const i of usable(samples).sort((a, b) => bend(samples, a, 14) - bend(samples, b, 14))) {
    if (chosen.length === count) break
    if (chosen.every((k) => Math.abs(k - i) > samples.length / (count + 3))) chosen.push(i)
  }
  const wide = edge > 8
  return chosen.sort((a, b) => a - b).map((i, n) => {
    const { x, z, tx, tz } = samples[i]
    return { x, z, tx, tz, i, twist: n % 2 === 1, side: (n % 2 ? -1 : 1) * (edge - (wide ? 4 : 2.8)), width: wide ? 4.5 : 3.2 }
  })
}

export function rampHeight(ramps, x, z) {
  for (const r of ramps) {
    const dx = x - r.x, dz = z - r.z, u = dx * r.tx + dz * r.tz, v = dz * r.tx - dx * r.tz
    if (u >= 0 && u <= RAMP.length && Math.abs(v - r.side) <= r.width / 2) return RAMP.height * u / RAMP.length
  }
  return 0
}

/** Ramps are solid: a car meeting the side or the back is pushed out, losing the speed going into it. */
function pushOffRamp(car, ramps) {
  const p = car.position
  let hard = 0
  for (const r of ramps) {
    const dx = p.x - r.x, dz = p.z - r.z, u = dx * r.tx + dz * r.tz, v = dz * r.tx - dx * r.tz - r.side
    if (u < 0 || u > RAMP.length || Math.abs(v) > r.width / 2) continue
    const fromSide = r.width / 2 - Math.abs(v), fromBack = RAMP.length - u, sign = Math.sign(v) || 1
    const [nx, nz, depth] = fromBack < fromSide ? [r.tx, r.tz, fromBack] : [-r.tz * sign, r.tx * sign, fromSide]
    p.x += nx * (depth + 0.05)
    p.z += nz * (depth + 0.05)
    const into = car.velocity.x * nx + car.velocity.z * nz
    if (into < 0) { car.velocity.x -= nx * into; car.velocity.z -= nz * into; hard = -into }
  }
  return hard
}

const result = { landed: 0, hit: 0, drowned: false } // reused: read it before the next call

/** Moves one car up and down for a frame. Returns { landed: seconds in the air, hit, drowned }. */
export function stepCar(car, base, ramps, pond, rough, dt) {
  const { x, z } = car.position, floor = base(x, z), out = result
  out.landed = out.hit = 0
  out.drowned = false
  out.crash = null
  let ground = floor + rampHeight(ramps, x, z)
  const speed = Math.hypot(car.velocity.x, car.velocity.z)
  if (car.stunt && Math.hypot(x - car.stunt.x, z - car.stunt.z) > 6) car.stunt = null // moved by the network or a respawn
  const s = (car.stunt ||= { x, z, y: ground, vy: 0, air: false, airT: 0, sus: 0, susV: 0, drown: 0 })
  s.x = x
  s.z = z
  if (ground > floor && ground - s.y > Math.max(0.25, speed * dt * 0.5)) { // too tall a step: the side or back of a ramp
    if (pushOffRamp(car, ramps) >= 9) out.crash = 'ramp' // ran into a ramp's side or back
    ground = floor
  }

  const fall = s.vy - GRAVITY * dt
  if (!s.air && s.y + fall * dt > ground + 0.02) Object.assign(s, { air: true, airT: 0, twist: ramps.some((r) => r.twist && Math.hypot(x - r.x, z - r.z) < 12), jump: ramps.some((r) => Math.hypot(x - r.x, z - r.z) < 12) }) // the road dropped away
  if (s.air) {
    s.vy = fall
    s.y += fall * dt
    s.airT += dt
    if (s.y <= ground) {
      Object.assign(out, { landed: s.airT, hit: -s.vy })
      // a ramp can go wrong: too slow to finish the barrel roll, or landing crooked
      const off = Math.atan2(car.velocity.x, car.velocity.z) - car.heading
      if (s.twist && s.airT < 0.7) out.crash = 'roll'
      else if (s.jump && Math.hypot(car.velocity.x, car.velocity.z) > 10 && Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) > 0.7) out.crash = 'crooked'
      s.susV -= Math.min(2.5, -s.vy * 0.2) // the body squats on its springs
      Object.assign(s, { y: ground, vy: 0, air: false })
    }
  } else {
    // a ramp can only throw the car as fast as it is being driven up it
    const ramp = ground > floor && ramps.find((r) => rampHeight([r], x, z) > 0)
    const limit = ramp ? Math.max(0, car.velocity.x * ramp.tx + car.velocity.z * ramp.tz) * RAMP.height / RAMP.length + 1.5 : speed * 0.4 + 2
    s.vy = Math.min((ground - s.y) / dt, limit)
    s.y = ground
  }

  const jolt = s.air ? 2 : rough * speed * Math.sin(x * 2.3) * Math.sin(z * 2.9)
  s.susV += (-120 * s.sus - 9 * s.susV + jolt) * dt
  s.sus = Math.max(-0.2, Math.min(0.18, s.sus + s.susV * dt))

  const gx = (base(x + 1, z) - base(x - 1, z)) / 2, gz = (base(x, z + 1) - base(x, z - 1)) / 2
  const sin = Math.sin(car.heading), cos = Math.cos(car.heading)
  if (!s.air && speed > 2) { car.velocity.x -= gx * 14 * dt; car.velocity.z -= gz * 14 * dt }

  if (car.spin) {
    car.heading += car.spin * dt
    car.spin *= Math.exp(-2.5 * dt)
    if (Math.abs(car.spin) < 0.3) car.spin = 0
  }

  car.position.y = car.mesh.position.y = s.y
  car.mesh.rotation.order = 'YXZ'
  car.mesh.rotation.y = car.heading
  const slope = ground > floor ? RAMP.height / RAMP.length : 0
  car.mesh.rotation.x = s.air ? -Math.atan(s.vy / Math.max(speed, 8)) * 0.7 : -Math.atan(gx * sin + gz * cos + slope)
  car.mesh.rotation.z = s.air ? 0 : Math.atan(gx * cos - gz * sin)

  if (car.body) {
    // a full barrel roll off a twisting ramp, turned about the middle of the car
    const roll = s.air && s.twist ? Math.PI * 2 * Math.min(1, s.airT / 0.7) : 0
    car.body.rotation.z += roll
    car.body.position.set(0.6 * Math.sin(roll), s.sus + 0.6 * (1 - Math.cos(roll)), 0)
  }
  if (car.patch) car.patch.position.y = floor - s.y + 0.065 // the soft shadow stays on the ground

  // once in the water the car is caught until it is put back on the road
  const from = pond ? Math.hypot(x - pond.x, z - pond.z) : Infinity
  if (from > (pond?.r || 0) + 5) s.drown = 0
  else if (s.drown || (from < pond.r && s.y < pond.water - 0.3)) {
    s.drown += dt
    const drag = Math.exp(-6 * dt)
    car.velocity.x *= drag
    car.velocity.z *= drag
    if (s.drown > 2.2) out.drowned = true
  }
  return out
}

/** Wrecks a car: a spin, a hop, most speed gone and no control for a moment. */
export function wreck(car, now) {
  if (now < (car.wreckedUntil || 0)) return false
  car.wreckedUntil = now + 3000
  car.statusEffects.stunnedUntil = Math.max(car.statusEffects.stunnedUntil, now + 1500)
  car.velocity.multiplyScalar(0.35)
  car.spin = (car.velocity.x >= 0 ? 1 : -1) * 10
  if (car.stunt && !car.stunt.air) Object.assign(car.stunt, { air: true, airT: 0, twist: false, jump: false, vy: 5, y: car.stunt.y + 0.05 })
  return true
}

// Nitro, the Asphalt way: tap to burn, tap again while burning for Perfect Nitro,
// and a double tap on a full bar gives the Shockwave. Braking cuts it.
export const NITRO = { boost: [1, 1.3, 1.45, 1.65], drain: [0, 0.24, 0.3, 0.36] }
const tank = (car) => (car.nitro ||= { fill: 0.35, level: 0, full: false })
export const addNitro = (car, amount) => { tank(car).fill = Math.min(1, car.nitro.fill + amount) }
export function tapNitro(car) {
  const n = tank(car)
  if (!n.level) {
    if (n.fill > 0.05) Object.assign(n, { level: 1, full: n.fill > 0.95 })
  } else n.level = n.full ? 3 : 2
  return n.level
}
export function updateNitro(car, dt, braking) {
  const n = tank(car)
  if (n.level) {
    n.fill = Math.max(0, n.fill - NITRO.drain[n.level] * dt)
    if (!n.fill || braking) n.level = 0
  } else if (car.isDrifting) addNitro(car, (car.surface?.drift ? 0.06 : 0.2) * dt) // drifting fills the bar
}

/** Bottles lie across the road from each ramp: jump, or refill. */
const bottleAt = new THREE.Object3D() // reused every frame
export function updatePickups({ spots, mesh }, car, now) {
  const o = bottleAt
  spots.forEach((p, i) => {
    if (now > p.back && Math.hypot(car.position.x - p.x, car.position.z - p.z) < 2.2) {
      addNitro(car, 0.35)
      p.back = now + 6000
    }
    o.position.set(p.x, p.y, p.z)
    o.rotation.set(0.35, now / 400, 0)
    o.scale.setScalar(now > p.back ? 1 : 0)
    o.updateMatrix()
    mesh.setMatrixAt(i, o.matrix)
  })
  mesh.instanceMatrix.needsUpdate = true
}

/** Which stretch of road a pond or lake opens onto: only that side, so it is never a way across. */
export function openShore(pond, samples) {
  const gap = (p) => Math.hypot(p.x - pond.x, p.z - pond.z)
  const at = samples.reduce((best, p, i) => (gap(p) < gap(samples[best]) ? i : best), 0), d = gap(samples[at])
  return Object.assign(pond, { at, open: d + 3, face: { x: (samples[at].x - pond.x) / d, z: (samples[at].z - pond.z) / d } })
}
const along = (pond, x, z) => (x - pond.x) * pond.face.x + (z - pond.z) * pond.face.z
export const onShore = (pond, x, z) => Math.hypot(x - pond.x, z - pond.z) < pond.open && along(pond, x, z) > -2

/** True while the barrier doesn't apply: anywhere between the road and the water. */
export function atWater(car, pond, roadDistance, edge) {
  if (!pond) return false
  const p = car.position
  if (onShore(pond, p.x, p.z)) return (car.nearWater = true)
  if (car.nearWater && roadDistance > edge) { // slid past the opening: stay on the shore, no jumping back
    const behind = Math.min(0, along(pond, p.x, p.z) + 2)
    p.x -= pond.face.x * behind
    p.z -= pond.face.z * behind
    const k = Math.min(1, (pond.open - 0.1) / Math.hypot(p.x - pond.x, p.z - pond.z))
    p.x = pond.x + (p.x - pond.x) * k
    p.z = pond.z + (p.z - pond.z) * k
    return true
  }
  return (car.nearWater = false)
}

/** The steel ramp model (tools/make-ramp.py) at each ramp, one draw call per material, and the nitro bottles. */
export function addRamps(scene, ramps, base, sky) {
  const at = new THREE.Object3D()
  new GLTFLoader().loadAsync('assets/models/ramp.glb').then(({ scene: model }) => model.traverse((o) => {
    if (!o.isMesh) return
    const copies = new THREE.InstancedMesh(o.geometry, o.material, ramps.length)
    o.material.envMap = sky
    ramps.forEach((r, i) => {
      const x = r.x - r.tz * r.side, z = r.z + r.tx * r.side, y = base(x, z)
      at.position.set(x, y, z)
      at.rotation.set(-Math.atan((base(x + r.tx * RAMP.length, z + r.tz * RAMP.length) - y) / RAMP.length), Math.atan2(r.tx, r.tz), 0, 'YXZ')
      at.scale.set(r.width, 1, 1)
      at.updateMatrix()
      copies.setMatrixAt(i, at.matrix)
      if (o.material.name === 'stripe') copies.setColorAt(i, new THREE.Color(r.twist ? 0x1f9fd0 : 0xd89a14)) // blue rolls, yellow jumps
    })
    copies.frustumCulled = false
    scene.add(copies)
  })).catch((e) => console.warn('ramp model failed to load', e))
  const spots = ramps.map((r) => {
    const x = r.x - r.tz * -r.side, z = r.z + r.tx * -r.side
    return { x, z, y: base(x, z) + 0.9, back: 0 }
  })
  const bottle = new THREE.CylinderGeometry(0.32, 0.32, 1.1, 8)
  const mesh = new THREE.InstancedMesh(bottle, new THREE.MeshBasicMaterial({ color: 0x38d6ff, toneMapped: false }), spots.length)
  mesh.frustumCulled = false
  spots.forEach((p, i) => mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, p.y, p.z)))
  scene.add(mesh)
  return { spots, mesh }
}

/** A pond just off the sharpest corner: slide wide there and you go in. */
export function pickPond(samples, edge) {
  const r = 9, out = edge + 9
  for (const i of usable(samples).sort((a, b) => bend(samples, b, 8) - bend(samples, a, 8))) {
    const p = samples[i], a = samples[i - 8], b = samples[i + 8]
    const dx = b.tx - a.tx, dz = b.tz - a.tz, d = Math.hypot(dx, dz) || 1
    const x = p.x - dx / d * out, z = p.z - dz / d * out // away from the inside of the turn
    if (samples.every((q) => Math.hypot(q.x - x, q.z - z) > out - 2)) return { x, z, r, i }
  }
  return null
}

/** Rain that falls in a box travelling with the camera. It moves on the graphics card. */
export function makeRain(count) {
  const pos = new Float32Array(count * 6), tip = new Float32Array(count * 2)
  for (let i = 0; i < count; i++) {
    const p = [Math.random() * 40, Math.random() * 20, Math.random() * 40]
    pos.set([...p, ...p], i * 6)
    tip[i * 2 + 1] = 1
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('tip', new THREE.BufferAttribute(tip, 1))
  const material = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 } }, transparent: true, depthWrite: false,
    vertexShader: `attribute float tip; uniform float time;
      void main() {
        vec3 p = mod(position + vec3(time * 2.0, -time * 22.0, 0.0) - cameraPosition, vec3(40.0, 20.0, 40.0)) - vec3(20.0, 10.0, 20.0) + cameraPosition;
        p += tip * vec3(-0.07, 0.8, 0.0);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: 'void main() { gl_FragColor = vec4(0.82, 0.88, 0.95, 0.4); }',
  })
  const rain = new THREE.LineSegments(g, material)
  rain.frustumCulled = false
  rain.onBeforeRender = () => { material.uniforms.time.value = (performance.now() / 1000) % 1000 }
  return rain
}
