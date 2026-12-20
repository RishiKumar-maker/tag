// What a car throws up in shallow water: a burst of droplets as it plunges in, then spray from the
// wheels and a trail of wake behind it. Purely visual and drawn for every car, so you see other
// players splash too. (The slowing and sliding are in Car.step, for your own car.)

const SPRAY_RATE = 34 // droplets a second at full speed
const WAKE_RATE = 9

export class WaterFx {
  constructor(particles) {
    this.particles = particles
    this._state = new WeakMap()
  }

  /** `surface` is scene.surfaceAt(car.position): null on dry ground. */
  updateCar(car, surface, dt) {
    let st = this._state.get(car)
    if (!st) { st = { wet: false, spray: 0, wake: 0 }; this._state.set(car, st) }
    const speed = Math.abs(car.speed)
    const wet = !!surface && surface.kind === 'water' && surface.amount > 0.35

    if (wet && !st.wet && speed > 4) this._splash(car, Math.min(1, speed / 18))
    st.wet = wet
    if (!wet || speed < 2) { st.spray = 0; st.wake = 0; return }

    const k = Math.min(1, speed / 18)
    const sin = Math.sin(car.heading)
    const cos = Math.cos(car.heading)
    const dims = car.dims
    st.spray += dt * SPRAY_RATE * k
    while (st.spray >= 1) {
      st.spray -= 1
      const side = Math.random() < 0.5 ? -1 : 1
      const lx = side * dims.rearWheelX
      const x = car.position.x + lx * cos + dims.rearWheelZ * sin
      const z = car.position.z - lx * sin + dims.rearWheelZ * cos
      // thrown up, outward and back, away from the way the car is going
      const out = side * (1.2 + Math.random() * 1.6)
      this.particles.spawnSpray(
        x, 0.2, z,
        car.velocity.x * -0.15 + out * cos + (Math.random() - 0.5) * 0.6,
        2.0 + Math.random() * 2.2,
        car.velocity.z * -0.15 - out * sin + (Math.random() - 0.5) * 0.6,
      )
    }
    st.wake += dt * WAKE_RATE * k
    while (st.wake >= 1) {
      st.wake -= 1
      this.particles.spawnWake(car.position.x + (Math.random() - 0.5) * 1.2 - sin * 1.2, car.position.z + (Math.random() - 0.5) * 1.2 - cos * 1.2)
    }
  }

  _splash(car, strength) {
    const n = Math.round(8 + strength * 10)
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2
      const v = 1.5 + Math.random() * 3 * strength
      this.particles.spawnSpray(car.position.x, 0.3, car.position.z, Math.cos(a) * v + car.velocity.x * 0.3, 2.5 + Math.random() * 3 * strength, Math.sin(a) * v + car.velocity.z * 0.3)
    }
    this.particles.spawnWake(car.position.x, car.position.z)
  }
}
