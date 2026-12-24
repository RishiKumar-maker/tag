import * as THREE from '../lib/three.module.min.js'
import { FROZEN_INPUT } from './soccerGame.js'

const LIMIT = 180000
const g3d = (model) => model.clone(true)
const box = new THREE.BoxGeometry(1, 1, 1), ball = new THREE.IcosahedronGeometry(0.5, 0)

/** Demolition derby: ram and blast the others; the last car still running wins. Each owner tracks its own car's health. */
export class Derby {
  constructor(game, ui, audio, practice = false) {
    Object.assign(this, { game, ui, audio, practice, cars: new Map(), bits: [], clock: 0 })
    this.start = (practice ? Date.now() : game.roundStartTime) + 3000
    const s = game.scene
    if (s.derbyFx) s.scene.remove(s.derbyFx) // last round's wreckage
    s.derbyFx = this.fx = new THREE.Group()
    s.scene.add(this.fx)
    for (const b of s.barrels || []) { b.gone = false; b.mesh.visible = true }
  }
  state(id) {
    if (!this.cars.has(id)) this.cars.set(id, { hp: 100, shown: 100, safeUntil: 0, out: 0, stuck: 0, back: 0 })
    return this.cars.get(id)
  }
  owns(id) { return id === this.game.localId || (this.practice && id.startsWith('bot-')) }
  hpOf(id) { return this.state(id).hp }
  setHp(id, hp) { if (!this.owns(id)) this.state(id).hp = Math.max(0, Math.min(100, hp)) }
  hurt(id, damage) {
    const s = this.state(id)
    if (Date.now() >= this.start && this.owns(id)) s.hp = Math.max(0, Math.round(s.hp - damage))
  }
  /** nx, nz point from the other car to this one. Hitting with your nose hurts you much less. */
  crash(car, other, closing, nx, nz) {
    const id = [...this.game.cars].find(([, c]) => c === car)?.[0]
    if (!id || closing < 6 || Date.now() < this.state(id).safeUntil) return
    const nose = -(Math.sin(car.heading)*nx + Math.cos(car.heading)*nz)
    const rival = [...this.game.cars].find(([, c]) => c === other)?.[0]
    const spiked = Math.sin(other.heading)*nx + Math.cos(other.heading)*nz > 0.7 && this.state(rival).hp > 25
    this.hurt(id, Math.min(35, (closing - 5)*1.8) * (nose > 0.7 ? 0.35 : 1) * (spiked ? 1.35 : 1))
    this.state(id).safeUntil = Date.now() + 600
  }
  filterInput(input) { return Date.now() < this.start || this.state(this.game.localId).hp <= 0 ? FROZEN_INPUT : input }
  driveBots(dt) {
    const g = this.game
    for (const p of g.roundPlayers) {
      const car = p.bot && g.cars.get(p.id)
      if (!car) continue
      const s = this.state(p.id)
      let input = FROZEN_INPUT
      if (Date.now() >= this.start && s.hp > 0) {
        let target, best = Infinity
        for (const [id, o] of g.cars) {
          const d = car.position.distanceTo(o.position)
          if (o !== car && this.state(id).hp > 0 && d < best) { best = d; target = o }
        }
        if (target) {
          const turn = Math.atan2(target.position.x - car.position.x, target.position.z - car.position.z) - car.heading
          const steer = Math.max(-1, Math.min(1, Math.atan2(Math.sin(turn), Math.cos(turn))*2))
          s.stuck = Math.hypot(car.velocity.x, car.velocity.z) < 3 ? s.stuck + dt : 0
          if (s.stuck > 1) { s.back = 1; s.stuck = 0 }
          s.back -= dt
          input = s.back > 0 ? { throttle: -1, steer: 1, drift: false } : { throttle: p.pace, steer, drift: false }
        }
        for (const hit of g.abilityManager?.checkLocalHits(car, p.id) || []) {
          if (hit.useId) g.abilityManager.removeProjectile(hit.useId)
          if (car.applyEffect(hit.effectType)) this.hurt(p.id, 22)
        }
      }
      car.applyInput(input)
      car.step(dt)
      g._resolveCollisions(car)
    }
  }
  bit(geo, color, x, y, z, size, vx, vy, vz, life) {
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color, transparent: life < 9, opacity: 0.8 }))
    m.position.set(x, y, z)
    if (life >= 9) { m.scale.set(size*1.7, size*0.25, size); m.rotation.y = Math.random()*6.3 } else m.scale.setScalar(size) // torn panels, or puffs
    this.fx.add(m)
    this.bits.push({ m, vx, vy, vz, life, age: 0, solid: life >= 9 })
  }
  blast(barrel) {
    barrel.gone = true
    barrel.mesh.visible = false
    this.audio.play('hit_stun')
    for (let i = 0; i < 18; i++) this.bit(ball, i%3 ? '#ff8a1f' : '#333333', barrel.x, 1, barrel.z, 1 + Math.random(), Math.random()*10 - 5, Math.random()*6, Math.random()*10 - 5, 0.8)
    for (const [id, car] of this.game.cars) {
      const d = Math.hypot(car.position.x - barrel.x, car.position.z - barrel.z)
      if (d < 7) this.hurt(id, 32 - d*3)
    }
  }
  standings() {
    return this.game.roundPlayers.map((p) => ({ id: p.id, hp: this.state(p.id).hp, out: this.state(p.id).out }))
      .sort((a, b) => b.hp - a.hp || b.out - a.out)
  }
  /** Bolts the spikes on, and lets them break off: sides below 50% health, front bumper below 25%. */
  equip(car, s) {
    if (car.gear?.parent !== car.mesh) {
      car.gear = g3d(this.game.scene.gear)
      const { rearWheelX, rearZ } = car.dims
      car.gear.scale.set(rearWheelX + 0.12, 1, -rearZ + 0.05)
      car.mesh.add(car.gear)
    }
    for (const [name, limit] of [['sides', 50], ['bumper', 25]]) {
      const piece = car.gear.getObjectByName(name)
      if (piece) piece.visible = s.hp > limit
    }
  }
  update(dt = 1/60) {
    const g = this.game, now = Date.now(), ms = now - this.start
    for (const b of g.scene.barrels || []) {
      if (!b.gone && ms > 0 && [...g.cars.values()].some((c) => Math.hypot(c.position.x - b.x, c.position.z - b.z) < 2.1)) this.blast(b)
    }
    this.clock += dt
    const puff = this.clock > 0.12
    if (puff) this.clock = 0
    for (const [id, car] of g.cars) {
      const s = this.state(id), { x, z } = car.position
      if (g.scene.gear) this.equip(car, s)
      if (s.shown - s.hp > 0 && Math.ceil(s.hp/25) < Math.ceil(s.shown/25)) {
        // parts fly off and the paint gets grimier at 75, 50, 25 and 0
        const color = g.roundPlayers.find((p) => p.id === id)?.color || '#888888'
        for (let i = 0; i < 4; i++) this.bit(box, i%2 ? '#222222' : color, x, 1, z, 0.25 + Math.random()*0.35, Math.random()*8 - 4, 4 + Math.random()*4, Math.random()*8 - 4, 99)
        car.mesh.traverse((o) => {
          if (!o.isMesh || Array.isArray(o.material) || !o.material.color) return
          const { onBeforeCompile, customProgramCacheKey } = o.material // clone() drops the texture hooks
          o.material = Object.assign(o.material.clone(), { onBeforeCompile, customProgramCacheKey })
          o.material.color.multiplyScalar(0.75)
        })
      }
      s.shown = s.hp
      if (s.hp <= 0) { s.out ||= now; car.mesh.rotation.z = 0.14 }
      if (puff && s.hp < 65) {
        this.bit(ball, s.hp < 35 ? '#1c1c1c' : '#9a9a9a', x, 1.1, z, 0.7, Math.random() - 0.5, 2.5, Math.random() - 0.5, 1.4)
        if (s.hp < 25) this.bit(ball, '#ff7a1a', x, 0.9, z, 0.6, 0, 1.5, 0, 0.35)
      }
    }
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i]
      b.age += dt
      if (b.solid) {
        b.vy -= 18*dt
        if (b.m.position.y <= 0.15 && b.vy < 0) { b.vx = b.vy = b.vz = 0; b.m.position.y = 0.15 }
      } else b.m.scale.addScalar(dt*1.2)
      b.m.position.x += b.vx*dt; b.m.position.y += b.vy*dt; b.m.position.z += b.vz*dt
      if (b.age > b.life) { this.fx.remove(b.m); b.m.material.dispose(); this.bits.splice(i, 1) }
    }
    const hp = this.state(g.localId).hp
    const alive = g.roundPlayers.filter((p) => this.state(p.id).hp > 0).length
    this.ui.setHudTimer(Math.max(0, LIMIT - Math.max(0, ms)))
    this.ui.setStatusBanner(ms < 0 ? `Get ready… ${Math.ceil(-ms/1000)}`
      : hp <= 0 ? 'Wrecked!' : g.roundPlayers.length > 1 && alive === 1 ? 'You win!' : `Health ${hp}% · ${alive} running`, '')
    if (!this.practice && g.network.isHost && ms > 0 && ((g.roundPlayers.length > 1 && alive <= 1) || ms > LIMIT)) g._hostEndRound(now, { race: this.standings() })
  }
}
