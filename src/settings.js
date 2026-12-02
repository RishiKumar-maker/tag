// Everything the player chooses that should survive a reload: name, car,
// colour, preferred mode/map, volumes, control scheme and a few options.
// Stored as one JSON blob in localStorage. Reads are validated, so a
// corrupted or hand-edited value falls back to its default instead of
// breaking the game.

const KEY = 'drift-tag-arena:settings:v1'

export const SCHEMES = ['stickdrive', 'stick', 'buttons']
export const STICK_MODES = ['dynamic', 'fixed']

const DEFAULTS = {
  name: '',
  carId: 'roadster',
  color: null, // a PLAYER_COLORS hex number, or null = a random one each time
  mode: 'classic',
  mapId: 'arena',
  musicVolume: 0.8, // 0..1
  sfxVolume: 1,
  scheme: 'stickdrive', // touch controls: see SCHEMES
  stickMode: 'dynamic', // joystick style: 'dynamic' appears under your thumb and follows it, 'fixed' stays put
  ballCam: true, // Car Soccer starts with the ball camera on
  reduceMotion: false, // tone down camera and body motion
  stayFullscreen: true, // touch devices: re-enter fullscreen on the next tap if it was left
}

const VALIDATORS = {
  name: (v) => (typeof v === 'string' ? v.slice(0, 16) : undefined),
  carId: (v) => (typeof v === 'string' && /^[a-z0-9_-]{1,40}$/i.test(v) ? v : undefined),
  color: (v) => (v === null || (Number.isInteger(v) && v >= 0 && v <= 0xffffff) ? v : undefined),
  mode: (v) => (['classic', 'infection', 'soccer'].includes(v) ? v : undefined),
  mapId: (v) => (['arena', 'harbor', 'stadium'].includes(v) ? v : undefined),
  musicVolume: (v) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : undefined),
  sfxVolume: (v) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : undefined),
  scheme: (v) => (SCHEMES.includes(v) ? v : undefined),
  stickMode: (v) => (STICK_MODES.includes(v) ? v : undefined),
  ballCam: (v) => (typeof v === 'boolean' ? v : undefined),
  reduceMotion: (v) => (typeof v === 'boolean' ? v : undefined),
  stayFullscreen: (v) => (typeof v === 'boolean' ? v : undefined),
}

let values = load()
const listeners = []

function load() {
  const out = { ...DEFAULTS }
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}')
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
  try { localStorage.removeItem(KEY) } catch (e) { /* ignore */ }
  listeners.forEach((fn) => fn('*', null))
}
