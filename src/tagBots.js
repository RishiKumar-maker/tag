import { constrainToBounds, resolveColliders } from './maps.js'
import { BOTS } from './race.js'
import { FROZEN_INPUT } from './soccerGame.js'
import { PHYSICS } from './car.js'
import { TAG_RADIUS, INFECTION_DURATION_MS } from './constants.js'

export const TAG_BOTS = [...BOTS,
  { id: 'bot-3', name: 'Rust', color: '#c2703d', pace: 0.78, bot: true },
  { id: 'bot-4', name: 'Pixel', color: '#5b8def', pace: 0.74, bot: true }]
const CLASSIC_MS = 120000
const clock = (ms) => `${Math.floor(ms/60000)}:${String(Math.ceil(ms/1000)%60).padStart(2, '0')}`

/**
 * Practice tag against computer drivers, on any map without a track.
 * Classic: the tag passes on; whoever holds it at the end loses. Infection: tagged cars join the chase.
 */
export class TagBots {
  constructor(game, ui, audio, rule) {
    Object.assign(this, { game, ui, audio, rule, practice: true, tagging: true, cars: new Map() })
    this.begin()
  }

  begin() {
    const g = this.game
    this.start = Date.now() + 3000
    this.length = this.rule === 'infection' ? INFECTION_DURATION_MS : CLASSIC_MS
    this.over = null
    this.safe = new Map() // id -> time until which a new chaser can't tag
    this.cars.clear()
    const first = g.roundPlayers[Math.floor(Math.random()*g.roundPlayers.length)].id
    g.chaserSet = new Set([first])
    this.safe.set(first, this.start + 1500)
    g._updateChaserVisuals()
  }

  playing() { return !this.over && Date.now() >= this.start }
  filterInput(input) { return Date.now() >= this.start ? input : FROZEN_INPUT }

  /** True if a wall or obstacle is within a few metres in this direction. */
  blocked(car, angle) {
    const s = this.game.scene
    return [4, 8].some((d) => {
      const pos = car.position.clone()
      pos.x += Math.sin(angle)*d
      pos.z += Math.cos(angle)*d
      const x = pos.x, z = pos.z, vel = car.velocity.clone().set(0, 0, 0)
      constrainToBounds(s.bounds, pos, vel, PHYSICS.carRadius)
      resolveColliders(s.colliders, pos, vel, PHYSICS.carRadius)
      return Math.hypot(pos.x - x, pos.z - z) > 0.05
    })
  }

  /** The direction this bot would like to go: after the nearest runner, or away from the chasers. */
  wish(id, car, state) {
    const g = this.game, it = g.chaserSet.has(id)
    let target, best = Infinity
    for (const [other, o] of g.cars) {
      const d = car.position.distanceTo(o.position)
      if (other !== id && g.chaserSet.has(other) !== it && d < best) { best = d; target = o }
    }
    if (target && it) {
      const lead = Math.min(0.8, best/30) // aim where they are going
      return Math.atan2(target.position.x + target.velocity.x*lead - car.position.x, target.position.z + target.velocity.z*lead - car.position.z)
    }
    if (target && best < 28) return Math.atan2(car.position.x - target.position.x, car.position.z - target.position.z)
    if (!state.goal || Math.hypot(state.goal.x - car.position.x, state.goal.z - car.position.z) < 6) {
      const { halfX = g.scene.bounds.radius, halfZ = g.scene.bounds.radius } = g.scene.bounds
      state.goal = { x: (Math.random() - 0.5)*halfX*1.3, z: (Math.random() - 0.5)*halfZ*1.3 }
    }
    return Math.atan2(state.goal.x - car.position.x, state.goal.z - car.position.z)
  }

  driveBots(dt) {
    const g = this.game
    for (const p of g.roundPlayers) {
      const car = p.bot && g.cars.get(p.id)
      if (!car) continue
      if (!this.cars.has(p.id)) this.cars.set(p.id, { goal: null, stuck: 0, back: 0 })
      const s = this.cars.get(p.id)
      let input = FROZEN_INPUT
      if (this.playing()) {
        const want = this.wish(p.id, car, s)
        const free = [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4].find((off) => !this.blocked(car, want + off)) ?? Math.PI
        const turn = Math.atan2(Math.sin(want + free - car.heading), Math.cos(want + free - car.heading))
        s.stuck = Math.hypot(car.velocity.x, car.velocity.z) < 2.5 ? s.stuck + dt : 0
        if (s.stuck > 0.9) { s.back = 0.8; s.stuck = 0; s.goal = null }
        s.back -= dt
        input = s.back > 0 ? { throttle: -1, steer: turn > 0 ? -1 : 1, drift: false }
          : { throttle: Math.min(1, p.pace + 0.12), steer: Math.max(-1, Math.min(1, turn*2.2)), drift: Math.abs(turn) > 1.1 }
        for (const hit of g.abilityManager?.checkLocalHits(car, p.id) || []) {
          if (hit.useId) g.abilityManager.removeProjectile(hit.useId)
          car.applyEffect(hit.effectType)
        }
      }
      car.setSurface(g.scene.surfaceAt(car.position.x, car.position.z))
      car.applyInput(input)
      car.step(dt)
      g._resolveCollisions(car)
    }
  }

  tag(from, to, now) {
    const g = this.game, car = g.cars.get(to)
    if (this.rule === 'classic') g.chaserSet.delete(from)
    g.chaserSet.add(to)
    this.safe.set(to, now + 1500)
    g.particles?.spawnTagBurst(car.position.x, car.position.z, 0xff8c69)
    this.audio.play('hit_stun')
    g._updateChaserVisuals()
  }

  update() {
    const g = this.game, now = Date.now(), ms = now - this.start
    const me = g.localId, it = g.chaserSet.has(me)
    if (this.playing()) {
      pairs: for (const from of g.chaserSet) {
        const a = g.cars.get(from)
        if (!a || now < (this.safe.get(from) || 0)) continue
        for (const [to, b] of g.cars) {
          if (g.chaserSet.has(to) || b.isShielded(now) || a.position.distanceTo(b.position) >= TAG_RADIUS) continue
          this.tag(from, to, now)
          break pairs
        }
      }
      const runners = g.roundPlayers.filter((p) => !g.chaserSet.has(p.id))
      if (ms >= this.length || (this.rule === 'infection' && !runners.length)) {
        const won = !g.chaserSet.has(me) || (this.rule === 'infection' && !runners.length)
        this.over = { at: now, text: won ? 'You win!' : 'You lose' }
      }
    } else if (this.over && now - this.over.at > 5000) this.begin() // straight into the next round
    const left = clock(Math.max(0, this.length - Math.max(0, ms)))
    const role = this.rule === 'infection'
      ? `${g.chaserSet.has(me) ? 'Infected! Catch them' : 'Run!'} · ${g.roundPlayers.length - g.chaserSet.size} left`
      : it ? 'You are it! Tag someone' : 'Run!'
    this.ui.setStatusBanner(this.over ? this.over.text : ms < 0 ? `Get ready… ${Math.ceil(-ms/1000)}` : `${role} · ${left}`, '')
  }
}
