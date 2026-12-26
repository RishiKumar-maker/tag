// Race-map physics: gravity and airtime, springy suspension, jump ramps, wrecks, sinking, and rain.
import * as THREE from '../lib/three.module.min.js'

export const GRAVITY = 22
export const CRASH_SPEED = 13 // m/s straight into a wall or car (top speed is 26)
export const RAMP = { length: 7, height: 2 }

/** How much the road turns over `span` samples from i. */
const bend = (s, i, span) => {
  const a = s[(i - span + s.length) % s.length], b = s[(i + span) % s.length]
  return Math.abs(Math.atan2(a.tx * b.tz - a.tz * b.tx, a.tx * b.tx + a.tz * b.tz))
}
const usable = (s) => Array.from({ length: s.length - 100 }, (_, i) => i + 40) // clear of the grid and finish line

/** Ramps on the straightest stretches, spread round the lap. Every second one twists the car. */
export function pickRamps(samples, count = 3) {
  const chosen = []
  for (const i of usable(samples).sort((a, b) => bend(samples, a, 14) - bend(samples, b, 14))) {
    if (chosen.length === count) break
    if (chosen.every((k) => Math.abs(k - i) > samples.length / (count + 2))) chosen.push(i)
  }
  return chosen.sort((a, b) => a - b).map((i, n) => {
    const { x, z, tx, tz } = samples[i], twist = n % 2 === 1
    return { x, z, tx, tz, i, twist, side: twist ? 3 : 0, width: twist ? 4 : 6 } // there is always a way round
  })
}

export function rampHeight(ramps, x, z) {
  for (const r of ramps) {
    const dx = x - r.x, dz = z - r.z, u = dx * r.tx + dz * r.tz, v = dz * r.tx - dx * r.tz
    if (u >= 0 && u <= RAMP.length && Math.abs(v - r.side) <= r.width / 2) return RAMP.height * u / RAMP.length
  }
  return 0
}

/** Moves one car up and down for a frame. Returns { landed: seconds in the air, hit, drowned }. */
export function stepCar(car, base, ramps, pond, rough, dt) {
  const { x, z } = car.position, floor = base(x, z), out = {}
  let ground = floor + rampHeight(ramps, x, z)
  const s = (car.stunt ||= { y: ground, vy: 0, air: false, airT: 0, sus: 0, susV: 0, drown: 0 })
  if (ground - s.y > 0.7) ground = floor // met the side or back of a ramp: no climbing it

  const fall = s.vy - GRAVITY * dt
  if (!s.air && s.y + fall * dt > ground + 0.02) Object.assign(s, { air: true, airT: 0, twist: ramps.some((r) => r.twist && Math.hypot(x - r.x, z - r.z) < 12) }) // the road dropped away
  if (s.air) {
    s.vy = fall
    s.y += fall * dt
    s.airT += dt
    if (s.y <= ground) {
      Object.assign(out, { landed: s.airT, hit: -s.vy })
      s.susV -= Math.min(2.5, -s.vy * 0.2) // the body squats on its springs
      Object.assign(s, { y: ground, vy: 0, air: false })
    }
  } else {
    s.vy = (ground - s.y) / dt
    s.y = ground
  }

  const speed = Math.hypot(car.velocity.x, car.velocity.z)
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
    const roll = s.air && s.twist ? Math.PI * 2 * Math.min(1, s.airT / 0.8) : 0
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
  if (car.stunt && !car.stunt.air) Object.assign(car.stunt, { air: true, airT: 0, twist: false, vy: 5, y: car.stunt.y + 0.05 })
  return true
}

/** A striped wedge for each ramp: yellow to jump, blue to barrel roll. */
export function addRamps(scene, ramps, base) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, flatShading: true })
  for (const r of ramps) {
    const pos = [], col = [], c = new THREE.Color()
    const at = (u, v, top) => {
      const x = r.x + r.tx * u - r.tz * v, z = r.z + r.tz * u + r.tx * v
      return [x, base(x, z) + (top ? RAMP.height * u / RAMP.length : 0) + 0.04, z]
    }
    const quad = (a, b, d, e, color) => {
      c.set(color)
      for (const p of [a, b, d, a, d, e]) { pos.push(...p); col.push(c.r, c.g, c.b) }
    }
    const left = r.side - r.width / 2, right = r.side + r.width / 2, paint = r.twist ? 0x35c4e0 : 0xffc21c
    for (let j = 0; j < 7; j++) {
      const u0 = j * RAMP.length / 7, u1 = (j + 1) * RAMP.length / 7
      quad(at(u0, left, true), at(u0, right, true), at(u1, right, true), at(u1, left, true), j % 2 ? 0x2a2233 : paint)
      for (const v of [left, right]) quad(at(u0, v), at(u1, v), at(u1, v, true), at(u0, v, true), 0x3a3248)
    }
    quad(at(RAMP.length, left), at(RAMP.length, right), at(RAMP.length, right, true), at(RAMP.length, left, true), 0x3a3248)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    g.computeVertexNormals()
    scene.add(new THREE.Mesh(g, material))
  }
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
