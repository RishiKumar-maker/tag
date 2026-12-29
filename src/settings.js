// Everything the player chooses that should survive a reload: name, car,
// colour, preferred mode/map, volumes, control scheme and a few options.
// Stored as one JSON blob in localStorage. Reads are validated, so a
// corrupted or hand-edited value falls back to its default instead of
// breaking the game.

import { DEFAULT_CAR_ID } from './constants.js'
import { isView, DEFAULT_VIEW, DISTANCE_PRESETS, FOV_MIN, FOV_MAX } from './cameraMath.js'
import { isMapId, DEFAULT_MAP } from './maps.js'

const KEY = 'drift-tag-arena:settings:v3'
// Older saves are carried over once (name, volumes, options...), minus the choices whose default has since changed,
// so players who never chose them on purpose get the new default.
const OLD_SAVES = [
  { key: 'drift-tag-arena:settings:v2', forget: ['mapId'] }, // the Autumn Grove became the default map
  { key: 'drift-tag-arena:settings:v1', forget: ['mapId', 'carId', 'scheme'] }, // and the Aventador and Buttons the default car and controls
]

export const SCHEMES = ['stickdrive', 'stick', 'buttons', 'tilt']
export const STICK_MODES = ['dynamic', 'fixed']
export const PIXEL_RATIO = { low: 1, medium: 1.25, high: 1.5 } // the render resolution cap for each graphics level
const touchDevice = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

const DEFAULTS = {
  name: '',
  carId: DEFAULT_CAR_ID, // the Lamborghini Aventador
  color: null, // a PLAYER_COLORS hex number, or null = a random one each time
  mode: 'classic',
  mapId: DEFAULT_MAP,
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
  graphics: touchDevice ? 'medium' : 'high', // see PIXEL_RATIO
  stayFullscreen: true, // touch devices: re-enter fullscreen on the next tap if it was left
}

const VALIDATORS = {
  name: (v) => (typeof v === 'string' ? v.slice(0, 16) : undefined),
  carId: (v) => (typeof v === 'string' && /^[a-z0-9_-]{1,40}$/i.test(v) ? v : undefined),
  color: (v) => (v === null || (Number.isInteger(v) && v >= 0 && v <= 0xffffff) ? v : undefined),
  mode: (v) => (['classic', 'infection', 'soccer', 'race', 'derby'].includes(v) ? v : undefined),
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
  graphics: (v) => (Object.hasOwn(PIXEL_RATIO, v) ? v : undefined),
  stayFullscreen: (v) => (typeof v === 'boolean' ? v : undefined),
}

let values = load()
const listeners = []

function load() {
  const out = { ...DEFAULTS }
  try {
    let raw = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (!raw) {
      for (const old of OLD_SAVES) {
        const saved = JSON.parse(localStorage.getItem(old.key) || 'null')
        if (saved && typeof saved === 'object') {
          for (const k of old.forget) delete saved[k]
          raw = saved
          break
        }
      }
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
  try { localStorage.removeItem(KEY); for (const old of OLD_SAVES) localStorage.removeItem(old.key) } catch (e) { /* ignore */ }
  listeners.forEach((fn) => fn('*', null))
}
