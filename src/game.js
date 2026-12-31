import { Car, PHYSICS } from './car.js'
import { GameScene } from './scene.js'
import { SoccerController, buildSoccerResults, assignTeams } from './soccerGame.js'
import { Race, raceResults, BOTS } from './race.js'
import { RACE_MAPS } from './maps.js'
import { samples, nearest, EDGE } from './raceTrack.js'
import { touch, judge, tags } from './contact.js'
import { stepCar, rampHeight, wreck, CRASH_SPEED, atWater, addNitro, tapNitro, updateNitro, updatePickups } from './stunts.js'
import { texturize } from './textures.js'
import { TagBots, TAG_BOTS } from './tagBots.js'
import { SoccerBots, SOCCER_BOTS } from './soccerBots.js'
import { Derby } from './derby.js'
import { mapGroup, modeGroup } from './maps.js'
import { TEAMS } from './soccerLayout.js'
import { DEFAULT_MAP, isMapId, constrainToBounds, resolveColliders } from './maps.js'
import { ParticleSystem } from './particles.js'
import { DriftFx } from './driftFx.js'
import { WaterFx } from './waterFx.js'
import { Minimap } from './minimap.js'
import { Network } from './network.js'
import { buildCar } from './carLibrary.js'
import { loadAbilityModels } from './abilityModels.js'
import { AbilityManager, randomAbilityId, abilityName, SHOCKWAVE_RADIUS } from './abilities.js'
import * as audio from './audio.js'
import * as ui from './ui.js'
import * as settings from './settings.js'
import {
  PLAYER_COLORS, hexToCss, safeCssColor, CHASER_IMMUNITY_MS, CHASER_SPEED_MULTIPLIER,
  CLASSIC_DURATION_MS, INFECTION_DURATION_MS, STATE_SEND_HZ, SPEED_DISPLAY_SCALE,
  ITEM_BOX_RADIUS, ITEM_BOX_RESPAWN_MS,
  makeRoomCode, randomPlayerName, SOCCER_DURATION_MS, DEFAULT_CAR_ID } from './constants.js'

const STATE_SEND_INTERVAL_MS = 1000 / STATE_SEND_HZ
const LOBBY_MODES = ['classic', 'infection', 'soccer', 'race', 'derby']
const SOCCER_MAP = 'stadium' // Car Soccer is only played here
// Which camera views each kind of game offers (see cameraRig.js). Tag gets them all; the
// bumper and near views are too tight to follow a ball, so Car Soccer leaves them out.
const TAG_VIEWS = ['chase', 'near', 'far', 'bumper', 'top', 'close']
const SOCCER_VIEWS = ['chase', 'far', 'top']
const DISTANCE_NAMES = { near: 'Near', normal: 'Normal', far: 'Far' }
const BUMP_COOLDOWN_MS = 220
const SIMULTANEOUS_TAG_MS = 250 // two runners touching the chaser within this window count as one tag (see _loses)

export class Game {
  constructor() {
    this.network = new Network()
    this.scene = null
    this.particles = null
    this.driftFx = null
    this.waterFx = null
    this.minimap = null
    this.mapId = DEFAULT_MAP // the lobby's chosen map (the host picks)
    this.soccer = null // a SoccerController while Car Soccer (or stadium practice) is running
    this.teams = {} // Car Soccer: { playerId: 0 | 1 }

    this.localName = ''
    this.roomCode = ''
    this.localId = null

    this.roster = new Map() // id -> {id, name, color, isHost}

    this.mode = 'classic'
    this.isPractice = false
    this.roundActive = false
    this.roundEnded = false
    this.roundPlayers = []
    this.chaserSet = new Set()
    this.immunityUntil = new Map()
    this.chaserIntervals = []
    this._lastTag = null // the latest classic tag and the state before it, so a simultaneous one can be settled
    this.catchOrder = []
    this.roundStartTime = 0
    this.roundDurationMs = CLASSIC_DURATION_MS

    this.cars = new Map()
    this._lastStateSend = 0
    this._elapsed = 0

    this.abilityManager = null
    this.inventory = null // held ability id, or null
    this.itemBoxState = new Map() // boxIndex -> timestamp when it respawns (absent/past = active)

    this._wasShielded = false
    this._lastTickSecond = -1
    this._lastBump = 0

    this._bindNetwork()
  }

  _bindNetwork() {
    const net = this.network

    net.onPeerJoin = (peerId) => {
      if (this.localId) net.sendPlayerInfo(this._myInfo(), peerId)
      // a late joiner would otherwise see the default mode/map until the host next changes them
      if (net.isHost && !this.roundActive) {
        net.sendModeSelect(this.mode)
        net.sendMapSelect(this.mapId)
      }
    }

    net.onJoinError = ({ error }) => {
      console.error('Connection error:', error)
      ui.toast("Couldn't connect to a peer -- check your internet connection and try again.")
    }

    net.onPeerLeave = (peerId) => {
      const wasHost = peerId === this._hostId()
      this.roster.delete(peerId)
      const car = this.cars.get(peerId)
      if (car && this.scene) this.scene.removeCar(car.mesh)
      this.cars.delete(peerId)

      if (this.roundActive && (this.mode === 'race' || this.mode === 'derby')) {
        this.roundPlayers = this.roundPlayers.filter((p) => p.id !== peerId)
        this.race?.cars.delete(peerId)
      } else if (this.roundActive && this.mode === 'soccer') {
        this.roundPlayers = this.roundPlayers.filter((p) => p.id !== peerId)
        if (wasHost) {
          // the host runs the ball and the clock: without them the match can't continue
          ui.toast('The host left, so the match ended.')
          this.leaveToMenu()
          return
        }
        this.soccer?.onPeerLeave(peerId)
        if (this.roundPlayers.length < 2 && this.network.isHost) this._hostEndRound(Date.now(), { soccer: this._soccerFinal() })
      } else if (this.roundActive) {
        this.roundPlayers = this.roundPlayers.filter((p) => p.id !== peerId)
        this.chaserSet.delete(peerId)

        if (this.chaserSet.size === 0 && this.roundPlayers.length > 0) {
          // deterministic so every peer promotes the same replacement without any extra messages
          const next = [...this.roundPlayers].sort((a, b) => a.id.localeCompare(b.id))[0]
          this.chaserSet.add(next.id)
          this.immunityUntil.set(next.id, Date.now() + CHASER_IMMUNITY_MS)
          if (this.mode === 'classic') {
            const last = this.chaserIntervals[this.chaserIntervals.length - 1]
            if (last && last.end === null) last.end = Date.now()
            this.chaserIntervals.push({ id: next.id, start: Date.now(), end: null })
          }
          this._updateChaserVisuals()
          this._updateStatusBanner()
        }

        if (this.roundPlayers.length < 2 && this.network.isHost) {
          this._hostEndRound(Date.now())
        }
      }
      this._refreshLobbyUI()
    }

    net.onPlayerInfo = (info, peerId) => {
      this.roster.set(peerId, { id: peerId, name: info.name, color: safeCssColor(info.color), isHost: !!info.isHost, carType: info.carType || DEFAULT_CAR_ID })
      this._refreshLobbyUI()
    }

    net.onBallState = (d, peerId) => this.soccer?.onBallState(d, peerId)
    net.onBallHit = (d, peerId) => this.soccer?.onBallHit(d, peerId)
    net.onMatchEvent = (d, peerId) => this.soccer?.onMatchEvent(d, peerId)

    net.onMapSelect = ({ mapId }, peerId) => {
      const host = this._hostId()
      if (!isMapId(mapId) || (host && peerId !== host)) return // unknown map, or not from the host
      this.mapId = mapId
      this._refreshLobbyUI()
    }

    net.onModeSelect = ({ mode }) => {
      if (!LOBBY_MODES.includes(mode)) return // e.g. the retired Traffic Dash from an older copy of the game
      this.mode = mode
      if (mode === 'soccer') this.mapId = SOCCER_MAP
      this._fitMapToMode()
      if (ui.getCurrentScreen() === 'results') ui.showScreen('lobby')
      this._refreshLobbyUI()
    }

    net.onRoundStart = (payload) => {
      if (LOBBY_MODES.includes(payload?.mode)) this._beginRound(payload)
    }

    net.onCarState = (state, peerId) => {
      const car = this.cars.get(peerId)
      if (car) car.setNetworkSnapshot(state.x, state.z, state.h, state.d)
      if (Number.isFinite(state.hp)) this.race?.setHp?.(peerId, state.hp)
    }

    net.onTagEvent = ({ targetId, timestamp }) => this._applyTag(targetId, timestamp)

    net.onRoundEnd = (payload) => this._finishRound(payload)

    net.onItemPickup = ({ boxId, timestamp }) => {
      this.itemBoxState.set(boxId, timestamp + ITEM_BOX_RESPAWN_MS)
      this.scene?.setItemBoxVisible(boxId, false)
    }

    net.onAbilityUse = (payload) => {
      if (payload.abilityId === 'shockwave') this._resolveShockwave(payload)
      this.abilityManager?.handleUse(payload, this.cars)
      audio.playAt(`ability_use_${payload.abilityId}`, payload.x, payload.z)
    }

    net.onAbilityHit = ({ targetId, effectType, useId, timestamp }) => {
      const car = this.cars.get(targetId)
      if (car && car.applyEffect(effectType, timestamp)) {
        this.particles?.spawnTagBurst(car.position.x, car.position.z, 0xff8c69)
        audio.playAt(effectType === 'slip' ? 'hit_slip' : 'hit_stun', car.position.x, car.position.z)
      }
      if (useId) this.abilityManager?.removeProjectile(useId)
    }
  }

  _myInfo() {
    const me = this.roster.get(this.localId)
    return { name: me.name, color: me.color, isHost: this.network.isHost, carType: me.carType }
  }

  _hostId() {
    for (const p of this.roster.values()) if (p.isHost) return p.id
    return null
  }

  // ---------------- menu ----------------

  /** opts: { color (a hex number from the Garage, or omitted for a random one), mode, mapId } */
  createRoom(name, carType, opts = {}) {
    this._enterRoom(makeRoomCode(), true, name, carType, opts)
  }

  joinRoom(name, code, carType, opts = {}) {
    if (!code) {
      ui.setMenuHint('Enter a room code first.')
      return
    }
    this._enterRoom(code.toUpperCase(), false, name, carType, opts)
  }

  /** The colour the player chose in the Garage, or a random one if they left it on "random". */
  _pickColor(chosen) {
    const hex = Number.isInteger(chosen) && chosen >= 0 && chosen <= 0xffffff ? chosen : PLAYER_COLORS[Math.floor(Math.random() * PLAYER_COLORS.length)]
    return hexToCss(hex)
  }

  async _enterRoom(code, isHost, name, carType, opts = {}) {
    this.localName = name || randomPlayerName()
    this.roomCode = code
    await this.network.join(code, isHost)
    this.localId = this.network.selfId

    const color = this._pickColor(opts.color)
    this.roster.clear()
    this.roster.set(this.localId, { id: this.localId, name: this.localName, color, isHost, carType: carType || DEFAULT_CAR_ID })
    // the host starts the lobby on whatever mode and map they picked on the Home screen
    this.mode = isHost && LOBBY_MODES.includes(opts.mode) ? opts.mode : 'classic'
    this.mapId = this.mode === 'soccer' ? SOCCER_MAP : isHost && isMapId(opts.mapId) ? opts.mapId : DEFAULT_MAP
    this._fitMapToMode()

    try {
      history.replaceState(null, '', `${location.pathname}?room=${code}`)
    } catch (e) { /* not fatal if blocked */ }

    ui.setLobbyRoomCode(code)
    ui.showScreen('lobby')
    this._refreshLobbyUI()

    clearInterval(this._diagInterval)
    this._diagInterval = setInterval(() => this.network.logConnectionStates(), 3000)
  }

  async startPractice(name, carType, mapId = DEFAULT_MAP, colorHex = null, tagMode = 'classic') {
    this.network.leave() // in case a previous room connection is still open
    this.isPractice = true
    this.roundActive = true
    this.roundEnded = false
    this.mode = 'practice'
    this.localName = name || randomPlayerName()
    this.localId = 'practice-solo'

    const color = this._pickColor(colorHex)
    this.roundPlayers = [{ id: this.localId, name: this.localName, color, carType: carType || DEFAULT_CAR_ID }]
    this.chaserSet = new Set()
    this._lastTag = null

    ui.showScreen('game')
    await loadAbilityModels() // before the scene exists, so item boxes can use their model
    this.mapId = isMapId(mapId) ? mapId : DEFAULT_MAP
    if (mapGroup(this.mapId) !== 'any') this.roundPlayers.push(...BOTS.map((b) => ({ ...b, carType: DEFAULT_CAR_ID })))
    // tag practice on the Meadow and the Harbor comes with computer drivers
    const tagRule = (this.mapId === 'arena' || this.mapId === 'harbor' || (this.mapId === SOCCER_MAP && (tagMode === 'classic' || tagMode === 'infection'))) && (tagMode === 'infection' ? 'infection' : 'classic')
    const match = this.mapId === SOCCER_MAP && !tagRule // any other Stadium practice is a match against bots
    if (match) this.roundPlayers.push(...SOCCER_BOTS.map((b) => ({ ...b, carType: DEFAULT_CAR_ID })))
    if (tagRule) this.roundPlayers.push(...TAG_BOTS.map((b) => ({ ...b, carType: DEFAULT_CAR_ID })))
    this._setupSceneIfNeeded(this.mapId)
    await this._spawnRoundCars()
    ui.setHudMode('Practice')
    ui.setPracticeHud(true)
    ui.setStatusBanner('Free Drive', '')
    this._resetItemsAndAbilities()
    this.soccer?.dispose()
    this.soccer = null
    this.race = this.mapId === 'mudpit' ? new Derby(this, ui, audio, true) : RACE_MAPS.includes(this.mapId) ? new Race(this, ui, audio, true) : null
    if (tagRule) this.race = new TagBots(this, ui, audio, tagRule)
    if (match) {
      this.race = new SoccerBots(this)
      this.teams = { [this.localId]: 0, ...Object.fromEntries(SOCCER_BOTS.map((b) => [b.id, b.team])) }
      this.soccer = new SoccerController(this, { practice: true, bots: true, teams: this.teams })
      this.soccer.begin()
    }
    audio.play('round_start')
  }

  // ---------------- lobby ----------------

  setMode(mode) {
    if (!this.network.isHost || this.mode === mode) return
    this.mode = mode
    this.network.sendModeSelect(mode)
    if (mode !== 'soccer') {
      const before = this.mapId
      this._fitMapToMode(mode)
      if (this.mapId !== before) this.network.sendMapSelect(this.mapId)
    }
    if (mode === 'soccer' && this.mapId !== SOCCER_MAP) {
      this.mapId = SOCCER_MAP // Car Soccer only works on the pitch
      this.network.sendMapSelect(this.mapId)
    }
    this._refreshLobbyUI()
  }

  /** Race is only played on the speedway, and the speedway is only for racing. */
  _fitMapToMode(mode = this.mode) {
    if (mode === 'derby') this.mapId = 'mudpit'
    else if (mode === 'race') { if (!RACE_MAPS.includes(this.mapId)) this.mapId = 'speedway' }
    else if (mapGroup(this.mapId) !== 'any') this.mapId = DEFAULT_MAP
  }

  /** Hilly maps: sit each car on the ground, tilt it, and let the slope push it. */
  _followTerrain(dt) {
    const base = this.scene.heightAt || (() => 0), ramps = this.scene.ramps || []
    const ground = (x, z) => base(x, z) + rampHeight(ramps, x, z)
    this.driftFx.lift = this.driftFx.marks.lift = this.particles.lift = ground
    if (this.abilityManager) this.abilityManager.lift = ground
    for (const [id, car] of this.cars) {
      const { landed, hit, drowned, crash } = stepCar(car, base, ramps, this.scene.pond, this.scene.rough || 0.15, dt)
      if (id !== this.localId) continue
      if (car.stunt.drown) car.statusEffects.stunnedUntil = Math.max(car.statusEffects.stunnedUntil, Date.now() + 100) // no driving out
      const onBarrier = landed > 0.3 && car.stunt.jump && Math.abs(nearest(car.position.x, car.position.z).d - EDGE) < 1.2
      if (crash) this._wreck(car, { roll: 'TOO SLOW!', crooked: 'BAD LANDING!', ramp: 'CRASH!' }[crash])
      else if (onBarrier) this._wreck(car, 'HIT THE BARRIER!')
      else if (hit > 17) this._wreck(car)
      else if (landed > 0.45 && Date.now() > (car.wreckedUntil || 0)) {
        addNitro(car, car.stunt.twist ? 0.45 : 0.25) // clean jumps and barrel rolls refill the nitro
        ui.setCenterBanner(car.stunt.twist ? 'BARREL ROLL' : 'AIR TIME', '', '', 800)
      }
      if (drowned) this._respawn(car)
    }
  }

  useNitro() {
    const car = this.cars.get(this.localId)
    if (!car || !this.roundActive || !this.scene?.ramps || Date.now() < (this.race?.start || 0)) return
    if (tapNitro(car)) audio.play('ability_use_boost')
  }

  _updateNitro(car, dt) {
    const button = (this._nitroButton ||= document.getElementById('btn-nitro'))
    const on = !!(car && this.scene.ramps)
    if (button && button.hidden === on) button.hidden = !on
    if (!on) return
    updateNitro(car, dt, car.input?.throttle < 0)
    if (this.scene.nitro) updatePickups(this.scene.nitro, car, Date.now())
    if (!button) return
    const fill = Math.round(car.nitro.fill * 100), shown = fill * 10 + car.nitro.level
    if (shown === this._nitroShown) return // touch the page only when something changed
    this._nitroShown = shown
    button.style.setProperty('--fill', `${fill}%`)
    button.dataset.level = car.nitro.level
  }

  _takedown(car, other, loser, mine) {
    if (!loser) return
    const now = Date.now()
    if (loser !== 'a' && mine && wreck(other, now)) this.particles.spawnTagBurst(other.position.x, other.position.z, 0xffb347)
    if (loser === 'b' && now > (this._tookDown || 0) && now > (car.wreckedUntil || 0)) {
      this._tookDown = now + 3000
      addNitro(car, 0.5)
      ui.setCenterBanner('TAKEDOWN!', '', '', 1000)
    } else if (loser !== 'b') this._wreck(car, loser === 'a' ? 'TAKEN DOWN' : 'CRASH!')
  }

  /** After a jump over the barrier: drive back (hopping the barrier), or be put back after a while. */
  _offRoad(car, off) {
    if (car.stunt?.air) { if (car.stunt.jump) car.loose = off > EDGE; return }
    if (!car.loose) { car.looseFor = 0; return }
    if (off < EDGE - 0.6) { car.loose = false; return }
    car.velocity.multiplyScalar(0.99) // grass drags
    car.looseFor = (car.looseFor || 0) + 1 / 60
    if (off < EDGE + 1.2 && car.stunt) Object.assign(car.stunt, { air: true, airT: 0, twist: false, jump: false, vy: 6, y: car.stunt.y + 0.05 })
    if (car.looseFor > 4 || off > 45) this._respawn(car, '')
  }

  _wreck(car, label = 'CRASH!') {
    if (!wreck(car, Date.now())) return
    if (car.nitro) car.nitro.level = 0
    this.particles.spawnTagBurst(car.position.x, car.position.z, 0xffb347)
    ui.setCenterBanner(label, '', '', 1000)
    this._bump('bump_wall', CRASH_SPEED)
  }

  /** Back on the middle of the road, standing still. */
  _respawn(car, label = 'SPLASH!') {
    const pond = this.scene.pond // out of the water you go back to the stretch you left, never a later one
    const p = samples[car.nearWater && pond ? pond.at : nearest(car.position.x, car.position.z).i]
    car.position.set(p.x, this.scene.heightAt?.(p.x, p.z) || 0, p.z)
    car.heading = Math.atan2(p.tx, p.tz)
    car.velocity.set(0, 0, 0)
    car.spin = 0
    car.stunt = null
    car.nearWater = false
    if (car.nitro) car.nitro.level = 0
    car.loose = false
    ui.setCenterBanner(label || 'BACK ON THE ROAD', '', label ? 'Back on the road' : '', 1400)
  }

  setMap(mapId) {
    if (!this.network.isHost || this.mapId === mapId || !isMapId(mapId) || this.mode === 'soccer' || mapGroup(mapId) !== modeGroup(this.mode)) return
    this.mapId = mapId
    this.network.sendMapSelect(mapId)
    this._refreshLobbyUI()
  }

  _refreshLobbyUI() {
    if (ui.getCurrentScreen() !== 'lobby') return
    const players = [...this.roster.values()]
    ui.renderPlayerList(players, this.localId, this._hostId())
    ui.setModeUI(this.mode, this.network.isHost)
    ui.setMapUI(this.mapId, this.network.isHost, this.mode === 'soccer')
    ui.setStartControls(players.length >= 2, this.network.isHost)
  }

  async startRound() {
    if (!this.network.isHost) return
    const players = [...this.roster.values()]
    if (players.length < 2) {
      ui.toast('Need at least 2 players to start.')
      return
    }
    const chaser = players[Math.floor(Math.random() * players.length)]
    const soccer = this.mode === 'soccer'
    const payload = {
      mode: this.mode,
      mapId: soccer ? SOCCER_MAP : this.mapId,
      players,
      chaserId: chaser.id,
      startTime: Date.now(),
      durationMs: soccer ? SOCCER_DURATION_MS : (this.mode === 'race' || this.mode === 'derby') ? 360000 : this.mode === 'infection' ? INFECTION_DURATION_MS : CLASSIC_DURATION_MS,
    }
    if (soccer) payload.teams = assignTeams(players.map((p) => p.id))
    this.network.sendRoundStart(payload)
    await this._beginRound(payload)
  }

  // ---------------- round lifecycle ----------------

  async _beginRound(payload) {
    this.mode = payload.mode
    this.roundPlayers = payload.players.map((p) => ({ ...p, color: safeCssColor(p.color) })) // colours come from the host: never trust them
    this.roundActive = true
    this.roundEnded = false
    this.roundDurationMs = payload.durationMs
    this.roundStartTime = payload.startTime
    const soccer = this.mode === 'soccer'
    this.chaserSet = new Set(soccer || (this.mode === 'race' || this.mode === 'derby') ? [] : [payload.chaserId])
    this._lastTag = null
    this.catchOrder = []
    this.chaserIntervals = soccer || (this.mode === 'race' || this.mode === 'derby') ? [] : [{ id: payload.chaserId, start: payload.startTime, end: null }]
    this.immunityUntil = new Map(soccer || (this.mode === 'race' || this.mode === 'derby') ? [] : [[payload.chaserId, payload.startTime + CHASER_IMMUNITY_MS]])
    this.teams = soccer ? this._validTeams(payload.teams, payload.players) : {}

    this.soccer?.dispose()
    this.soccer = null
    ui.showScreen('game')
    await loadAbilityModels()
    this.mapId = soccer ? SOCCER_MAP : isMapId(payload.mapId) ? payload.mapId : DEFAULT_MAP // the host's choice, never trusted blindly
    this._setupSceneIfNeeded(this.mapId)
    await this._spawnRoundCars()

    ui.setHudMode(this.mode === 'derby' ? 'Derby' : this.mode === 'race' ? 'Race' : soccer ? 'Car Soccer' : this.mode === 'infection' ? 'Infection' : 'Classic')
    this._resetItemsAndAbilities()
    this.race = this.mode === 'derby' ? new Derby(this, ui, audio) : this.mode === 'race' ? new Race(this, ui, audio) : null
    if (soccer) {
      this.soccer = new SoccerController(this, { teams: this.teams, durationMs: payload.durationMs })
      this.soccer.begin()
    } else {
      this._updateStatusBanner()
      audio.play('round_start')
    }
  }

  _resetItemsAndAbilities() {
    this._wasShielded = false
    this._lastTickSecond = -1
    this.driftFx?.clear()
    this.inventory = null
    ui.setInventory(null)
    this.itemBoxState.clear()
    this.abilityManager?.clear()
    if (this.scene) for (let i = 0; i < this.scene.itemBoxes.length; i++) this.scene.setItemBoxVisible(i, true)
  }

  _setupSceneIfNeeded(mapId) {
    if (this.scene && this.scene.mapId === mapId) return
    if (this.scene) {
      for (const car of this.cars.values()) this.scene.removeCar(car.mesh)
      this.driftFx?.dispose()
      this.scene.dispose()
      this.scene = null
    }
    try {
      this.scene = new GameScene(ui.getGameCanvas(), mapId)
      const built = this.scene
      if (mapId !== 'arena' && mapId !== 'grove') { // Meadow and Autumn keep their original look
        texturize(built.scene)
        built.assetsReady.then(() => texturize(built.scene)) // and again for models that load later
      }
      this.particles = new ParticleSystem(this.scene.scene)
      this.driftFx = new DriftFx(this.scene.scene, this.particles)
      this.waterFx = new WaterFx(this.particles)
      this.minimap = new Minimap(ui.getMinimapCanvas(), this.scene.bounds, this.scene.colliders, this.scene.minimapBackdrop)
      this.abilityManager = new AbilityManager(this.scene)
      this.scene.cameraRig.onChange((view) => ui.setCameraView(view.name))
    } catch (e) {
      console.error('Could not start the 3D renderer:', e)
      ui.showScreen('menu')
      ui.setMenuHint("This browser/device couldn't create a 3D (WebGL) context. Try updating Chrome, or check whether hardware acceleration is disabled in browser settings.")
      throw e
    }
  }

  /** Teams come from the host: keep only real players on team 0 or 1, and
   * fall back to alternating by id (the same on every machine) if it's junk. */
  _validTeams(teams, players) {
    const ok = teams && typeof teams === 'object' && players.every((p) => teams[p.id] === 0 || teams[p.id] === 1)
    if (ok) return Object.fromEntries(players.map((p) => [p.id, teams[p.id]]))
    return Object.fromEntries([...players].sort((a, b) => a.id.localeCompare(b.id)).map((p, i) => [p.id, i % 2]))
  }

  /** Cars take their team's colour in Car Soccer, whatever the player picked. */
  _carColorFor(p) {
    const t = this.mode === 'soccer' ? TEAMS[this.teams[p.id]] : null
    return t ? t.color : parseInt(safeCssColor(p.color).slice(1), 16)
  }

  async _spawnRoundCars() {
    // a map that loads models (the Autumn Grove's trees) gets a few seconds; after that the round starts regardless
    await Promise.race([this.scene.assetsReady, new Promise((resolve) => setTimeout(resolve, 8000))])
    for (const car of this.cars.values()) this.scene.removeCar(car.mesh)
    this.cars.clear()

    const n = this.roundPlayers.length
    const built = await Promise.all(
      this.roundPlayers.map((p) => buildCar(p.carType || DEFAULT_CAR_ID, this._carColorFor(p)))
    )

    this.roundPlayers.forEach((p, i) => {
      const { vehicle, wheels, dims } = built[i]
      const car = new Car({ color: this._carColorFor(p), isLocal: p.id === this.localId, vehicle, wheels, dims, name: p.name })

      const spawn = this.scene.spawnPoint(i, n) // each map says where its cars start
      car.position.set(spawn.x, 0, spawn.z)
      car.heading = spawn.heading
      car.mesh.position.copy(car.position)
      car.mesh.rotation.y = car.heading
      this.scene.addCar(car.mesh)
      this.cars.set(p.id, car)
    })
    this._updateChaserVisuals()
    this._setupCamera()
  }

  /** New round: pick the views this mode offers, jump to the car and swoop in. */
  _setupCamera() {
    const rig = this.scene?.cameraRig
    if (!rig) return
    rig.setViews(this.mapId === SOCCER_MAP ? SOCCER_VIEWS : TAG_VIEWS, 'chase')
    rig.setLookBack(false)
    rig.snap()
    rig.intro(1.4)
  }

  // ---------------- camera controls (keys and HUD buttons call these) ----------------

  cycleCamera() {
    const rig = this.scene?.cameraRig
    if (!rig || !this.roundActive) return
    rig.cycle()
    ui.toast(`Camera: ${rig.view.name}`, 1100)
  }

  /** The number keys: 1 is the first view in the cycle. */
  selectCamera(n) {
    const rig = this.scene?.cameraRig
    if (!rig || !this.roundActive) return
    if (rig.selectNumber(n)) ui.toast(`Camera: ${rig.view.name}`, 1100)
  }

  /** Swipe or mouse drag, in screen pixels. */
  lookAround(dx, dy) {
    if (this.roundActive) this.scene?.cameraRig.drag(dx, dy)
  }

  endLookAround() {
    this.scene?.cameraRig.endLook()
  }

  setLookBack(held) {
    this.scene?.cameraRig.setLookBack(held && this.roundActive)
  }

  /** Mouse wheel: -1 = closer, +1 = further. */
  stepCameraDistance(dir) {
    const rig = this.scene?.cameraRig
    if (!rig || !this.roundActive) return
    const before = settings.get('cameraDistance')
    const after = rig.stepDistance(dir)
    if (after !== before) ui.toast(`Camera distance: ${DISTANCE_NAMES[after]}`, 1000)
  }

  _updateChaserVisuals() {
    const ringColor = this.mode === 'infection' ? 0xb8a6e0 : 0xff8c69
    for (const [id, car] of this.cars) {
      car.setChaserVisual(this.chaserSet.has(id), ringColor)
    }
  }

  _updateStatusBanner() {
    const amChaser = this.chaserSet.has(this.localId)
    if (this.mode === 'infection') {
      ui.setStatusBanner(amChaser ? "You're infected — get them!" : 'Survive!', amChaser ? 'infected' : 'runner')
    } else {
      ui.setStatusBanner(amChaser ? "YOU'RE IT!" : 'Run!', amChaser ? 'chaser' : 'runner')
    }
  }

  // ---------------- per-frame update, called from main.js's RAF loop ----------------

  tick(dt, input) {
    if (!this.roundActive || !this.scene) return
    this._elapsed += dt

    const localCar = this.cars.get(this.localId)

    if (localCar) {
      localCar.applyInput(this.soccer ? this.soccer.filterInput(input) : this.race ? this.race.filterInput(input) : input) // frozen during kickoff countdowns
      localCar.setSurface(this.scene.surfaceAt(localCar.position.x, localCar.position.z)) // shallow water slows and loosens the car
      localCar.step(dt)
      this._resolveCollisions(localCar)

      if (localCar.isBoosted() && Math.random() < 0.7) {
        this.particles.spawnDriftSmoke(
          localCar.position.x - Math.sin(localCar.heading) * 1.3,
          localCar.position.z - Math.cos(localCar.heading) * 1.3,
          localCar.velocity.x,
          localCar.velocity.z
        )
      }
      this._updateSpeedometer(localCar)
      this._checkItemPickup(localCar)
      this._updateLocalAudio(localCar)
    }

    for (const [id, car] of this.cars) {
      if (id !== this.localId && !this.race?.practice) car.stepRemote(dt)
    }
    this.race?.driveBots(dt)

    // tyre marks, smoke and sparks for every car, so other players' drifts look right too
    if (this.scene.heightAt || this.scene.ramps) this._followTerrain(dt)
    this._updateNitro(localCar, dt)
    for (const car of this.cars.values()) this.driftFx.updateCar(car, dt)
    this.driftFx.update()
    for (const car of this.cars.values()) this.waterFx.updateCar(car, this.scene.heightAt || this.scene.muddy ? null : this.scene.surfaceAt(car.position.x, car.position.z), dt)
    this.particles.update(dt)

    this.soccer?.update(dt, localCar)
    if (this.roundActive) this.race?.update(dt)

    this.scene.animateItemBoxes(dt, this._elapsed)
    this.scene.animateMap(dt, this._elapsed)
    this.abilityManager?.update(dt, this.cars)
    this._checkAbilityHits(localCar)

    if (localCar) this.scene.updateCamera(localCar, dt)
    this.scene.render()

    this._maybeSendState()

    if (this.mode !== 'soccer' && this.mode !== 'race' && this.mode !== 'derby') {
      this._checkTagging()
      this._updateTimerUI()
    }
    this._updateMinimap()
  }

  _updateLocalAudio(car) {
    audio.setListener(car.position.x, car.position.z, car.heading)
    audio.updateDriving({ speedFraction: car.speedFraction, skid: car.animator.skid, boosted: car.isBoosted() })
    if (car.animator.consumeLevelUp()) audio.play('drift_charge')
    const shielded = car.isShielded()
    if (this._wasShielded && !shielded) audio.play('shield_end')
    this._wasShielded = shielded
  }

  _checkItemPickup(localCar) {
    if (this.inventory || !this.scene) return
    const now = Date.now()
    this.scene.itemBoxes.forEach((box, i) => {
      const respawnAt = this.itemBoxState.get(i) || 0
      if (now < respawnAt) return
      const dist = Math.hypot(localCar.position.x - box.x, localCar.position.z - box.z)
      if (dist > ITEM_BOX_RADIUS + PHYSICS.carRadius) return
      this.inventory = randomAbilityId()
      audio.play('item_pickup')
      ui.setInventory(abilityName(this.inventory))
      this.itemBoxState.set(i, now + ITEM_BOX_RESPAWN_MS)
      this.scene.setItemBoxVisible(i, false)
      this.network.sendItemPickup({ boxId: i, timestamp: now })
    })
  }

  _checkAbilityHits(localCar) {
    if (!localCar || !this.abilityManager) return
    const hits = this.abilityManager.checkLocalHits(localCar, this.localId)
    for (const hit of hits) {
      if (hit.useId) this.abilityManager.removeProjectile(hit.useId)
      const applied = localCar.applyEffect(hit.effectType)
      if (applied) this.race?.hurt?.(this.localId, 22)
      if (applied && this.particles) this.particles.spawnTagBurst(localCar.position.x, localCar.position.z, 0xff8c69)
      audio.play(!applied ? 'shield_block' : hit.effectType === 'slip' ? 'hit_slip' : 'hit_stun')
      if (hit.useId) {
        this.network.sendAbilityHit({ targetId: this.localId, effectType: hit.effectType, useId: hit.useId, casterId: hit.casterId, timestamp: Date.now() })
      }
    }
  }

  /** Activate whatever's in the local player's inventory slot. */
  useAbility() {
    if (!this.roundActive || !this.inventory) return
    const localCar = this.cars.get(this.localId)
    if (!localCar) return

    const abilityId = this.inventory
    const behind = abilityId === 'oilslick'
    const payload = {
      abilityId,
      useId: `${this.localId}-${Date.now()}`,
      casterId: this.localId,
      x: localCar.position.x - (behind ? Math.sin(localCar.heading) * 1.4 : 0),
      z: localCar.position.z - (behind ? Math.cos(localCar.heading) * 1.4 : 0),
      heading: localCar.heading,
      timestamp: Date.now(),
    }

    this.network.sendAbilityUse(payload)
    audio.play(`ability_use_${abilityId}`)
    if (abilityId === 'shockwave') this._resolveShockwave(payload)
    this.abilityManager?.handleUse(payload, this.cars)

    this.inventory = null
    ui.setInventory(null)
  }

  _resolveShockwave({ casterId, x, z, timestamp, useId }) {
    const localCar = this.cars.get(this.localId)
    if (!localCar || this.localId === casterId) return
    const dist = Math.hypot(localCar.position.x - x, localCar.position.z - z)
    if (dist > SHOCKWAVE_RADIUS) return
    const applied = localCar.applyEffect('stun', timestamp)
    if (applied && this.particles) this.particles.spawnTagBurst(localCar.position.x, localCar.position.z, 0xff8c69)
    audio.play(applied ? 'hit_stun' : 'shield_block')
    this.network.sendAbilityHit({ targetId: this.localId, effectType: 'stun', casterId, useId, timestamp: Date.now() })
  }

  _updateSpeedometer(car) {
    const maxSpeed = PHYSICS.maxForwardSpeed * (car.isChaser ? CHASER_SPEED_MULTIPLIER : 1)
    const speed = Math.abs(car.speed)
    ui.setSpeedometer(speed / maxSpeed, speed * SPEED_DISPLAY_SCALE)
  }

  _resolveCollisions(car) {
    const racing = car === this.cars.get(this.localId) && this.scene.ramps
    const onImpact = (speed) => {
      if (racing && speed >= CRASH_SPEED) this._wreck(car)
      else this._bump('bump_wall', speed)
    }
    const pond = this.scene.pond // no barrier beside the pond
    const off = racing ? nearest(car.position.x, car.position.z).d : 0
    if (racing) this._offRoad(car, off)
    const flying = racing && (car.loose || (car.stunt?.air && car.stunt.jump)) // a ramp jump clears the barriers
    if (!atWater(car, pond, off, EDGE) && !flying) constrainToBounds(this.scene.bounds, car.position, car.velocity, PHYSICS.carRadius, onImpact)
    resolveColliders(this.scene.colliders, car.position, car.velocity, PHYSICS.carRadius, onImpact)

    for (const [, other] of this.cars) {
      if (other === car) continue
      const contact = touch(car, other)
      if (!contact) continue
      const { nx, nz, depth } = contact
      const closing = -((car.velocity.x - other.velocity.x) * nx + (car.velocity.z - other.velocity.z) * nz)
      const hard = this.race instanceof Race || this.race instanceof Derby // tag modes keep their bots in this.race too
      const mine = hard && !!this.race.practice // bots are simulated on this device, so the hit moves them too
      if (racing) this._takedown(car, other, judge(car, other, contact), mine)
      this.race?.crash?.(car, other, closing, nx, nz)
      car.position.x += nx * depth * 0.5
      car.position.z += nz * depth * 0.5
      if (mine) { other.position.x -= nx * depth * 0.5; other.position.z -= nz * depth * 0.5 }
      if (closing > 0 && hard) { // race and derby: shoved apart. Tag modes keep their gentle contact
        car.velocity.x += nx * closing * 0.7
        car.velocity.z += nz * closing * 0.7
        if (mine) { other.velocity.x -= nx * closing * 0.7; other.velocity.z -= nz * closing * 0.7 }
      }
      this._bump('bump_car', closing)
    }
  }

  /** Impact sound, louder with harder hits; a cooldown stops a car grinding along a wall from machine-gunning it. */
  _bump(soundId, impactSpeed) {
    const now = performance.now()
    if (impactSpeed < 3 || now - this._lastBump < BUMP_COOLDOWN_MS) return
    this._lastBump = now
    audio.play(soundId, { volume: Math.min(1, impactSpeed / 14) })
    this.scene?.cameraRig.nudge(impactSpeed)
  }

  /**
   * A touch between a chaser and a runner passes the chase to the runner, whoever
   * drove into whom. Each player's own game checks the touches that involve them:
   *  - a chaser touching a runner tags that runner, and
   *  - a runner touching a chaser tags THEMSELVES.
   * Before, only the chaser's game looked, so a runner ramming the chaser did nothing
   * unless the chaser's own screen also showed the contact. Both games can fire for the
   * same touch; that's fine, a repeat tag of someone already it is ignored.
   */
  _checkTagging() {
    if (!this.roundActive || this.roundEnded || this.race?.tagging) return
    const localCar = this.cars.get(this.localId)
    if (!localCar) return
    const now = Date.now()

    if (!this.chaserSet.has(this.localId)) {
      if (localCar.isShielded(now)) return // a shield stops a tag from this side too
      for (const chaserId of this.chaserSet) {
        if (now < (this.immunityUntil.get(chaserId) || 0)) continue // they were only just tagged
        const chaserCar = this.cars.get(chaserId)
        if (!chaserCar) continue
        if (tags(localCar, chaserCar)) {
          this.network.sendTagEvent({ targetId: this.localId, timestamp: now })
          this._applyTag(this.localId, now)
          break
        }
      }
      return
    }

    if (now < (this.immunityUntil.get(this.localId) || 0)) return

    for (const p of this.roundPlayers) {
      if (p.id === this.localId || this.chaserSet.has(p.id)) continue
      const otherCar = this.cars.get(p.id)
      if (!otherCar || otherCar.isShielded()) continue
      if (tags(localCar, otherCar)) {
        const timestamp = Date.now()
        this.network.sendTagEvent({ targetId: p.id, timestamp })
        this._applyTag(p.id, timestamp)
        break
      }
    }
  }

  /**
   * Classic mode: two runners can touch the chaser in the same instant, each on their own
   * screen, and the two tag messages cross on the way. Every screen has to keep the SAME new
   * chaser or the results would disagree, so the earlier tag wins (then the lower id).
   * Returns true if this tag lost and must be ignored. If it beats one already applied here,
   * that one is taken back first.
   */
  _loses(targetId, timestamp) {
    const prev = this._lastTag
    if (!prev || prev.targetId === targetId || Math.abs(timestamp - prev.timestamp) >= SIMULTANEOUS_TAG_MS) return false
    const wins = timestamp < prev.timestamp || (timestamp === prev.timestamp && targetId < prev.targetId)
    if (!wins) return true
    this.chaserSet = prev.before.chaserSet
    this.chaserIntervals = prev.before.intervals
    this.immunityUntil = prev.before.immunity
    return false
  }

  _applyTag(targetId, timestamp) {
    if (!this.roundActive || this.roundEnded || this.chaserSet.has(targetId)) return
    if (this.mode !== 'infection' && this._loses(targetId, timestamp)) return

    const targetCar = this.cars.get(targetId)
    if (targetCar && this.particles) {
      this.particles.spawnTagBurst(targetCar.position.x, targetCar.position.z, 0xffffff)
    }
    if (targetCar) audio.playAt('tag_hit', targetCar.position.x, targetCar.position.z)
    if (targetId === this.localId) audio.play('tag_you_are_it')

    if (this.mode === 'infection') {
      this.chaserSet.add(targetId)
      this.catchOrder.push(targetId)
      this.immunityUntil.set(targetId, timestamp + CHASER_IMMUNITY_MS)
      this._updateChaserVisuals()
      this._updateStatusBanner()

      const survivorCount = this.roundPlayers.length - this.chaserSet.size
      if (survivorCount <= 1 && this.network.isHost) this._hostEndRound(timestamp)
    } else {
      this._lastTag = {
        targetId, timestamp,
        before: { chaserSet: new Set(this.chaserSet), intervals: this.chaserIntervals.map((i) => ({ ...i })), immunity: new Map(this.immunityUntil) },
      }
      const prevChaserId = [...this.chaserSet][0]
      this.chaserSet = new Set([targetId])
      this.immunityUntil.set(targetId, timestamp + CHASER_IMMUNITY_MS)

      const last = this.chaserIntervals[this.chaserIntervals.length - 1]
      if (last && last.id === prevChaserId && last.end === null) last.end = timestamp
      this.chaserIntervals.push({ id: targetId, start: timestamp, end: null })

      this._updateChaserVisuals()
      this._updateStatusBanner()
    }
  }

  _maybeSendState() {
    if (this.isPractice) return
    const now = performance.now()
    if (now - this._lastStateSend < STATE_SEND_INTERVAL_MS) return
    this._lastStateSend = now
    const car = this.cars.get(this.localId)
    if (!car) return
    this.network.sendCarState({ x: car.position.x, z: car.position.z, h: car.heading, d: car.isDrifting, hp: this.race?.hpOf?.(this.localId) })
  }

  _updateTimerUI() {
    if (!this.roundActive || this.roundEnded || this.isPractice || this.mode === 'soccer') return
    const remaining = this.roundDurationMs - (Date.now() - this.roundStartTime)
    ui.setHudTimer(Math.max(0, remaining))
    const secsLeft = Math.ceil(remaining / 1000)
    if (secsLeft <= 10 && secsLeft > 0 && secsLeft !== this._lastTickSecond) {
      this._lastTickSecond = secsLeft
      audio.play('timer_tick')
    }
    if (remaining <= 0 && this.network.isHost) this._hostEndRound(Date.now())
  }

  _updateMinimap() {
    const soccer = this.mode === 'soccer'
    const players = this.roundPlayers.map((p) => {
      const car = this.cars.get(p.id)
      return {
        id: p.id,
        x: car ? car.position.x : 0,
        z: car ? car.position.z : 0,
        color: soccer ? TEAMS[this.teams[p.id]]?.css || p.color : p.color,
        isChaser: this.chaserSet.has(p.id),
      }
    })
    const extras = this.soccer ? [{ x: this.soccer.ball.x, z: this.soccer.ball.z, color: '#ffffff', size: 4 }] : []
    this.minimap.render(players, this.localId, extras)
  }

  // ---------------- round end ----------------

  /** The score so far, as a final result (used if a match has to stop early). */
  _soccerFinal() {
    const m = this.soccer?.match
    const scores = m ? [...m.scores] : [0, 0]
    return { scores, winner: scores[0] === scores[1] ? null : scores[0] > scores[1] ? 0 : 1, goals: this.soccer?.goalsBy || {}, own: this.soccer?.ownGoalsBy || {} }
  }

  _hostEndRound(timestamp, extra = {}) {
    if (this.roundEnded) return
    this.roundEnded = true
    const payload = { endTime: timestamp, ...extra }
    this.network.sendRoundEnd(payload)
    this._finishRound(payload)
  }

  _finishRound({ endTime, soccer, race }) {
    if (!this.roundActive) return
    this.roundActive = false
    this.roundEnded = true
    audio.stopDriving()
    audio.play('round_end')

    let results
    let title
    if ((this.mode === 'race' || this.mode === 'derby')) {
      results = raceResults(race, this.roundPlayers)
      title = this.mode === 'derby' ? 'Derby Results' : 'Race Results'
      this.race = null
    } else if (this.mode === 'soccer') {
      const final = this._validSoccerFinal(soccer)
      ;({ title, rows: results } = buildSoccerResults(final, this.roundPlayers, this.teams))
      this.soccer?.dispose()
      this.soccer = null
    } else {
      const last = this.chaserIntervals[this.chaserIntervals.length - 1]
      if (last && last.end === null) last.end = endTime
      results = this.mode === 'infection' ? this._computeInfectionResults() : this._computeClassicResults(endTime)
      title = this.mode === 'infection' ? 'Infection Results' : 'Round Results'
    }

    ui.setResults({ title, rows: results, isHost: this.network.isHost })
    ui.showScreen('results')
  }

  /** The host's final score, checked before we show it (it arrives over the network). */
  _validSoccerFinal(raw) {
    const num = (v) => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0)
    const book = (o) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).map(([k, v]) => [k, num(v)]))
    const scores = Array.isArray(raw?.scores) ? [num(raw.scores[0]), num(raw.scores[1])] : [0, 0]
    // Normally the winner is whoever has more goals. But when a whole side leaves, the host names the
    // side that stayed as the winner whatever the score was, and that has to be kept: working it out
    // from the score alone showed a team that had walked out as the winner.
    const decided = raw?.winner === 0 || raw?.winner === 1 ? raw.winner : null
    const winner = decided ?? (scores[0] === scores[1] ? null : scores[0] > scores[1] ? 0 : 1)
    return { scores, winner, goals: book(raw?.goals), own: book(raw?.own) }
  }

  _computeClassicResults(endTime) {
    const totals = new Map(this.roundPlayers.map((p) => [p.id, 0]))
    for (const interval of this.chaserIntervals) {
      const end = interval.end ?? endTime
      const dur = Math.max(0, end - interval.start)
      totals.set(interval.id, (totals.get(interval.id) || 0) + dur)
    }
    return this.roundPlayers
      .map((p) => ({ ...p, ms: totals.get(p.id) || 0 }))
      .sort((a, b) => a.ms - b.ms)
      .map((p) => ({ name: p.name, color: p.color, detail: this._fmtDuration(p.ms) + ' as it' }))
  }

  _computeInfectionResults() {
    const survivors = this.roundPlayers.filter((p) => !this.chaserSet.has(p.id))
    const caughtOrderDesc = [...this.catchOrder].reverse()
    const caught = caughtOrderDesc.map((id) => this.roundPlayers.find((p) => p.id === id)).filter(Boolean)
    return [
      ...survivors.map((p) => ({ name: p.name, color: p.color, detail: 'Survived' })),
      ...caught.map((p, i) => ({ name: p.name, color: p.color, detail: `Caught #${caughtOrderDesc.length - i}` })),
    ]
  }

  _fmtDuration(ms) {
    const s = Math.round(ms / 1000)
    return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`
  }

  playAgain() {
    if (!this.network.isHost) return
    this.network.sendModeSelect(this.mode)
    this.network.sendMapSelect(this.mapId)
    ui.showScreen('lobby')
    ui.setLobbyRoomCode(this.roomCode)
    this._refreshLobbyUI()
  }

  leaveToMenu() {
    clearInterval(this._diagInterval)
    this.network.leave()
    this.roundActive = false
    this.isPractice = false
    this.roster.clear()
    if (this.scene) {
      for (const car of this.cars.values()) this.scene.removeCar(car.mesh)
    }
    this.driftFx?.clear()
    this.cars.clear()
    this.abilityManager?.clear()
    this.race = null
    this.soccer?.dispose()
    this.soccer = null
    audio.stopDriving()
    this.inventory = null
    ui.setInventory(null)
    ui.setPracticeHud(false)
    try {
      history.replaceState(null, '', location.pathname)
    } catch (e) { /* not fatal */ }
    ui.showScreen('menu')
  }
}
