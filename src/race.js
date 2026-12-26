import { advance, samples, constrain, N, LAPS } from './raceTrack.js'
import { FROZEN_INPUT } from './soccerGame.js'

const fmt = (ms) => `${Math.floor(ms/60000)}:${(ms%60000/1000).toFixed(1).padStart(4, '0')}`

/** Practice rivals: name, colour, throttle (their pace), lane (metres off the centre line). */
export const BOTS = [['Blaze', '#e5484d', 0.81, -3.5], ['Mint', '#2fbf8f', 0.76, 0], ['Volt', '#f5b301', 0.71, 3.5]]
  .map(([name, color, pace, lane], i) => ({ id: `bot-${i}`, name, color, pace, lane, bot: true }))

export class Race {
  constructor(game, ui, audio, practice = false) {
    Object.assign(this, { game, ui, audio, practice, cars: new Map(), best: null, lapsDone: 0, tick: 0 })
    this.start = (practice ? Date.now() : game.roundStartTime) + 3000
    this.lapStart = this.start
  }
  filterInput(input) { return Date.now() >= this.start ? input : FROZEN_INPUT }
  /** Each rival steers for a point about 10 m up the road. */
  driveBots(dt) {
    const go = Date.now() >= this.start
    for (const p of this.game.roundPlayers) {
      const car = p.bot && this.game.cars.get(p.id), s = car && this.cars.get(p.id)
      if (!s) continue
      const a = samples[(s.i + 7) % N]
      const turn = Math.atan2(a.x - a.tz*p.lane - car.position.x, a.z + a.tx*p.lane - car.position.z) - car.heading
      const steer = Math.max(-1, Math.min(1, Math.atan2(Math.sin(turn), Math.cos(turn)) * 2.5))
      const ground = this.game.scene.surfaceAt?.(car.position.x, car.position.z)
      if (ground) car.setSurface({ ...ground, heavy: false }) // bots slide on wet ground too
      car.applyInput(go ? { throttle: p.pace * (ground?.heavy && Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) > 0.45 ? 0.45 : 1), steer, drift: false } : FROZEN_INPUT)
      car.step(dt)
      constrain(car.position, car.velocity, 1.25)
    }
  }
  standings() {
    const key = (p) => this.cars.get(p.id) || { total: -N }
    return this.game.roundPlayers.map((p) => ({ id: p.id, time: key(p).time || null, total: key(p).total }))
      .sort((a, b) => (a.time ?? Infinity) - (b.time ?? Infinity) || b.total - a.total)
  }
  update() {
    const g = this.game, now = Date.now(), ms = now - this.start
    for (const [id, car] of g.cars) {
      const s = advance(this.cars.get(id), car.position.x, car.position.z)
      if (!s.time && ms > 0 && s.total >= LAPS*N) s.time = ms
      this.cars.set(id, s)
    }
    const me = this.cars.get(g.localId)
    if (!me) return
    this.ui.setHudTimer(Math.max(0, ms))
    const done = Math.floor(me.total/N)
    if (this.practice && done > this.lapsDone) {
      const t = now - this.lapStart
      this.best = Math.min(t, this.best ?? t); this.lapsDone = done; this.lapStart = now
    }
    let text
    if (ms < 0) {
      const sec = Math.ceil(-ms/1000)
      text = `Get ready… ${sec}`
      if (sec !== this.tick) { this.tick = sec; this.audio.play('timer_tick') }
    } else if (this.practice && g.roundPlayers.length === 1) {
      text = `Lap ${this.lapsDone+1}` + (this.best ? ` · best ${fmt(this.best)}` : '')
    } else {
      const place = this.standings().findIndex((r) => r.id === g.localId) + 1
      const lap = Math.min(LAPS, Math.max(1, Math.floor(me.total/N) + 1))
      text = me.time ? `Finished P${place} · ${fmt(me.time)}` : `Lap ${lap}/${LAPS} · P${place}/${g.roundPlayers.length}`
      if (this.best && !me.time) text += ` · best ${fmt(this.best)}`
      // the host ends the race: everyone home, 30 s after the winner, or after 6 minutes
      const table = this.standings()
      const won = table[0]?.time
      if (!this.practice && g.network.isHost && (table.every((r) => r.time) || (won && ms > won + 30000) || ms > 360000)) g._hostEndRound(now, { race: table })
    }
    this.ui.setStatusBanner(text, '')
  }
}

/** The host's standings are network input: only known players and finite times get through. */
export function raceResults(raw, players) {
  const left = new Map(players.map((p) => [p.id, p]))
  const rows = []
  for (const r of Array.isArray(raw) ? raw : []) {
    const p = left.get(r?.id)
    if (!p) continue
    left.delete(r.id)
    rows.push({ name: p.name, color: p.color, detail: Number.isFinite(r.hp) ? (r.hp > 0 ? `${Math.round(r.hp)}% health` : 'Wrecked') : Number.isFinite(r.time) ? fmt(r.time) : 'Did not finish' })
  }
  for (const p of left.values()) rows.push({ name: p.name, color: p.color, detail: 'Did not finish' })
  return rows
}
