// Everything the player chooses that should survive a reload: name, car,
// colour, preferred mode/map, volumes, control scheme and a few options.
// Stored as one JSON blob in localStorage. Reads are validated, so a
// corrupted or hand-edited value falls back to its default instead of
// breaking the game.

import { DEFAULT_CAR_ID } from './constants.js'
import { isView, DEFAULT_VIEW, DISTANCE_PRESETS, FOV_MIN, FOV_MAX } from './cameraMath.js'
import { isMapId } from './maps.js'

const KEY = 'drift-tag-arena:settings:v2'
const OLD_KEY = 'drift-tag-arena:settings:v1' // v1 saves are carried over once, minus car and controls (see load)

export const SCHEMES = ['stickdrive', 'stick', 'buttons']
export const STICK_MODES = ['dynamic', 'fixed']

const DEFAULTS = {
  name: '',
  carId: DEFAULT_CAR_ID, // the Lamborghini Aventador
  color: null, // a PLAYER_COLORS hex number, or null = a random one each time
  mode: 'classic',
  mapId: 'arena',
  musicVolume: 0.8, // 0..1
  sfxVolume: 1,
  scheme: 'buttons', // touch controls: see SCHEMES. Arrow buttons are the default
  stickMode: 'dynamic', // joystick style: 'dynamic' appears under your thumb and follows it, 'fixed' stays put
  ballCam: true, // Car Soccer starts with the ball camera on
  cameraView: DEFAULT_VIEW, // 'chase' | 'near' | 'far' | 'bumper' | 'top' (a mode can offer fewer, see cameraRig.js)
  cameraDistance: 'normal', // 'near' | 'normal' | 'far': how far back the chase and top-down views sit
  fov: 'auto', // 'auto' (adapts to the screen shape) or a number, FOV_MIN..FOV_MAX degrees
  lookAround: true, // swipe (phone) or drag with the mouse (computer) to look round the car
  topDownNorthUp: false, // top-down view: false = turns with the car, true = north is always up
  reduceMotion: false, // tone down camera and body motion
  stayFullscreen: true, // touch devices: re-enter fullscreen on the next tap if it was left
}

const VALIDATORS = {
  name: (v) => (typeof v === 'string' ? v.slice(0, 16) : undefined),
  carId: (v) => (typeof v === 'string' && /^[a-z0-9_-]{1,40}$/i.test(v) ? v : undefined),
  color: (v) => (v === null || (Number.isInteger(v) && v >= 0 && v <= 0xffffff) ? v : undefined),
  mode: (v) => (['classic', 'infection', 'soccer'].includes(v) ? v : undefined),
  mapId: (v) => (isMapId(v) ? v : undefined), // maps.js is the one list of maps
  musicVolume: (v) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : undefined),
  sfxVolume: (v) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : undefined),
  scheme: (v) => (SCHEMES.includes(v) ? v : undefined),
  stickMode: (v) => (STICK_MODES.includes(v) ? v : undefined),
  ballCam: (v) => (typeof v === 'boolean' ? v : undefined),
  cameraView: (v) => (isView(v) ? v : undefined),
  cameraDistance: (v) => (DISTANCE_PRESETS.includes(v) ? v : undefined),
  fov: (v) => (v === 'auto' ? v : Number.isFinite(v) ? Math.round(Math.min(FOV_MAX, Math.max(FOV_MIN, v))) : undefined),
  topDownNorthUp: (v) => (typeof v === 'boolean' ? v : undefined),
  lookAround: (v) => (typeof v === 'boolean' ? v : undefined),
  reduceMotion: (v) => (typeof v === 'boolean' ? v : undefined),
  stayFullscreen: (v) => (typeof v === 'boolean' ? v : undefined),
}

let values = load()
const listeners = []

function load() {
  const out = { ...DEFAULTS }
  try {
    let raw = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (!raw) {
      // First run of v2: keep the player's name, volumes and options from v1, but let the
      // new default car and button controls apply (the old car may not exist any more).
      raw = JSON.parse(localStorage.getItem(OLD_KEY) || '{}')
      if (raw && typeof raw === 'object') { delete raw.carId; delete raw.scheme }
    }
    if (raw && typeof raw === 'object') {
      for (const k of Object.keys(DEFAULTS)) {
        const v = VALIDATORS[k](raw[k])
        if (v !== undefined) out[k] = v
      }
    }
  } catch (e) { /* private mode or corrupt JSON: use the defaults */ }
  return out
}

export function get(key) {
  return values[key]
}

/** Set one value (ignored if it isn't valid for that key) and save. */
export function set(key, value) {
  const check = VALIDATORS[key]
  if (!check) return
  const v = check(value)
  if (v === undefined || values[key] === v) return
  values[key] = v
  try { localStorage.setItem(KEY, JSON.stringify(values)) } catch (e) { /* storage unavailable: not fatal */ }
  listeners.forEach((fn) => fn(key, v))
}

/** fn(key, value) after any setting changes. */
export function onChange(fn) {
  listeners.push(fn)
}

export function reset() {
  values = { ...DEFAULTS }
  try { localStorage.removeItem(KEY); localStorage.removeItem(OLD_KEY) } catch (e) { /* ignore */ }
  listeners.forEach((fn) => fn('*', null))
}
