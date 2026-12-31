// Practice match on the Stadium: one team-mate and two rivals, driven on this device.
import { TAG_BOTS } from './tagBots.js'
import { aim } from './soccerLayout.js'
import { PHASE } from './soccerMatch.js'
import { FROZEN_INPUT } from './soccerGame.js'

// team 0 is yours; a keeper stays back while the ball is up the other end
export const SOCCER_BOTS = TAG_BOTS.slice(0, 3).map((b, i) => ({ ...b, team: i === 0 ? 0 : 1, keeper: i !== 1 }))

/** Sits in game.race, like the other practice drivers. */
export class SoccerBots {
  constructor(game) {
    this.game = game
    this.practice = true
    this.tagging = true // nobody gets tagged in a match
    this.cars = new Map()
  }

  filterInput(input) { return input }
  update() {}

  driveBots(dt) {
    const g = this.game, soccer = g.soccer
    for (const p of SOCCER_BOTS) {
      const car = g.cars.get(p.id)
      if (!car) continue
      if (!this.cars.has(p.id)) this.cars.set(p.id, { stuck: 0, back: 0 })
      const s = this.cars.get(p.id)
      let input = FROZEN_INPUT
      if (g.roundActive && soccer?.match.phase === PHASE.PLAYING) {
        const to = aim(car, soccer.ball, p.team === 0 ? 1 : -1, p.keeper)
        const want = Math.atan2(to.x - car.position.x, to.z - car.position.z) - car.heading
        const turn = Math.atan2(Math.sin(want), Math.cos(want)), steer = Math.max(-1, Math.min(1, turn * 2.2))
        s.stuck = Math.hypot(car.velocity.x, car.velocity.z) < 2 ? s.stuck + dt : 0
        if (s.stuck > 1) { s.back = 0.8; s.stuck = 0 } // nose against a wall: reverse out
        s.back -= dt
        input = s.back > 0 ? { throttle: -1, steer: -steer, drift: false } : { throttle: 0.8, steer, drift: Math.abs(turn) > 1.6 }
      }
      car.applyInput(input)
      car.step(dt)
      g._resolveCollisions(car)
    }
  }
}
