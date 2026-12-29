// Tilt steering: turn the phone like a steering wheel.
const LOCK = 25, DEAD = 2.5 // degrees: full steering, and the slack around level
export const tilt = { live: false, steer: 0 }

/** Steering from the phone's orientation. +1 is full left, as the game counts it.
 * Uses how far the screen's sideways axis has tipped, so it works held upright or nearly flat. */
export function steerFromTilt(beta, gamma, angle) {
  const b = beta * Math.PI / 180, g = gamma * Math.PI / 180
  const x = -Math.cos(b) * Math.sin(g), y = Math.sin(b) // "up", along the phone's own two edges
  const right = angle === 90 ? -y : angle === 270 || angle === -90 ? y : angle === 180 ? -x : x // along the screen
  const roll = Math.asin(Math.max(-1, Math.min(1, -right))) * 180 / Math.PI // positive: turned clockwise
  const amount = Math.min(1, Math.max(0, Math.abs(roll) - DEAD) / (LOCK - DEAD))
  return amount ? -Math.sign(roll) * amount : 0
}

function read(e) {
  if (e.beta === null || e.gamma === null) return // no sensor (most computers)
  const next = steerFromTilt(e.beta, e.gamma, screen.orientation?.angle ?? window.orientation ?? 0)
  tilt.steer += (next - tilt.steer) * 0.5 // take the jitter out
  if (!tilt.live) document.body.classList.add('tilt-live')
  tilt.live = true
}

let listening = false
/** Must be called from a tap: iPhones (and newer Android Chrome) ask before motion can be read.
 * Listening is harmless meanwhile, because no readings arrive until it is allowed. */
export function enableTilt() {
  if (!window.DeviceOrientationEvent) return
  if (!listening) window.addEventListener('deviceorientation', read)
  listening = true
  if (!tilt.live) DeviceOrientationEvent.requestPermission?.().catch(() => {})
}
