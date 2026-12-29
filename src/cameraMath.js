// Pure camera maths: plain numbers, no three.js, so it runs in Node tests
// (tools/test-camera.mjs). cameraRig.js turns these poses into a real camera.
//
// Conventions match car.js: heading 0 faces +Z, x = sin(heading), z = cos(heading),
// and "steer left" increases the heading. The car's left is (cos h, -sin h).

export const DEG = Math.PI / 180

// ----------------------------------------------------------------- the views
// chase family: d and h multiply the map's own follow distance and height
// (scene.followDistance / followHeight), so every map keeps its proportions.
export const VIEWS = {
  chase: { id: 'chase', name: 'Chase', kind: 'chase', d: 1, h: 1, fov: 64, lookY: 0.6 },
  near: { id: 'near', name: 'Near chase', kind: 'chase', d: 0.72, h: 0.61, fov: 68, lookY: 0.8 },
  close: { id: 'close', name: 'Close-up', kind: 'chase', d: 0.46, h: 0.4, fov: 74, lookY: 0.95 },
  far: { id: 'far', name: 'Far chase', kind: 'chase', d: 1.46, h: 1.7, fov: 64, lookY: 0.4 },
  bumper: { id: 'bumper', name: 'Bumper', kind: 'bumper', fov: 72, eyeY: 0.75, lookY: 0.55, lookDist: 20 },
  top: { id: 'top', name: 'Top-down', kind: 'top', fov: 45, height: 18, pitch: 75 * DEG },
}
export const VIEW_IDS = ['chase', 'near', 'close', 'far', 'bumper', 'top']
export const DEFAULT_VIEW = 'chase'

export const DISTANCE_PRESETS = ['near', 'normal', 'far']
export const DISTANCE_SCALE = { near: 0.82, normal: 1, far: 1.22 }

export const BASE_FOV = 64 // what the "fov" setting is measured against
export const FOV_MIN = 55
export const FOV_MAX = 85

// tuning
export const SPEED_DISTANCE_GAIN = 0.12 // chase pulls back 12% from standstill to top speed
export const LOOK_AHEAD_SECONDS = 0.12 // the camera looks this far ahead along the velocity...
export const LOOK_AHEAD_MAX = 3 // ...but never more than this
export const LEAN = 1.5 // look this far toward the inside of a corner at full steering
export const DRIFT_SWING = 0.3 // share of the slide angle the chase camera swings toward
export const FOV_SPEED_KICK = 5
export const FOV_BOOST_KICK = 5
export const ROLL_GAIN = 0.25 // camera banks with the body roll
export const TOP_SPEED_HEIGHT_GAIN = 0.45 // top-down rises 45% at top speed to show more road
export const TOP_LOOK_AHEAD_SECONDS = 0.35
export const TOP_LOOK_AHEAD_MAX = 7
// look around (swipe on a phone, drag with the mouse): the camera orbits the car, then eases back behind it
export const LOOK_PITCH_MIN = -0.22 // radians: how far the camera may drop below its normal height...
export const LOOK_PITCH_MAX = 0.95 // ...and how far it may climb (looking down on the car)
export const LOOK_IDLE_DELAY = 0.9 // seconds after letting go before it starts to return
export const LOOK_RETURN_RATE = 2.8
export const LOOK_YAW_PER_PIXEL = 0.0055
export const LOOK_PITCH_PER_PIXEL = 0.004
export const MAX_DT = 0.05 // a long frame (tab switch) must not fling the camera

// ------------------------------------------------------------------- helpers
export const smoothFactor = (k, dt) => 1 - Math.exp(-k * Math.max(0, dt))

/** Wraps an angle to [-PI, PI). */
export function wrapAngle(a) {
  const t = Math.PI * 2
  return ((((a + Math.PI) % t) + t) % t) - Math.PI
}

/** Moves `cur` toward `target` the short way round, frame-rate independent. */
export const approachAngle = (cur, target, k, dt) => cur + wrapAngle(target - cur) * smoothFactor(k, dt)

export const forwardOf = (h) => ({ x: Math.sin(h), z: Math.cos(h) })
export const leftOf = (h) => ({ x: Math.cos(h), z: -Math.sin(h) })

/** Keeps a point inside the map's cameraBounds: a rectangle { halfX, halfZ } or a circle { radius }. */
export function clampToBounds(x, z, bounds, margin = 1.5) {
  if (!bounds) return { x, z }
  if (bounds.radius !== undefined) { // a round map: pull the point back toward the centre
    const lim = bounds.radius - margin
    const d = Math.hypot(x, z)
    return d > lim && d > 0 ? { x: (x / d) * lim, z: (z / d) * lim } : { x, z }
  }
  return {
    x: Math.max(-bounds.halfX + margin, Math.min(bounds.halfX - margin, x)),
    z: Math.max(-bounds.halfZ + margin, Math.min(bounds.halfZ - margin, z)),
  }
}

/** Is this a view id we know? */
export const isView = (id) => Object.prototype.hasOwnProperty.call(VIEWS, id)

// --------------------------------------------------------------------- FOV
/** Vertical FOV that keeps the horizontal FOV inside [minH, maxH] degrees.
 * A phone (20:9) and a 16:9 laptop are left alone; a 4:3 tablet is widened and a
 * 32:9 monitor is narrowed, so every screen sees a similar width. */
export function fovForAspect(vfov, aspect, minH = 84, maxH = 112) {
  if (!(aspect > 0) || !Number.isFinite(aspect)) return vfov
  const hfov = 2 * Math.atan(Math.tan((vfov * DEG) / 2) * aspect) / DEG
  if (hfov < minH) return 2 * Math.atan(Math.tan((minH * DEG) / 2) / aspect) / DEG
  if (hfov > maxH) return 2 * Math.atan(Math.tan((maxH * DEG) / 2) / aspect) / DEG
  return vfov
}

/** The FOV the camera is easing toward.
 * o: { fovSetting: 'auto' | 55..85, motion: 0|1, speedFraction, boosted }
 * 'auto' fits the screen shape (fovForAspect). A number is the player's own choice of
 * vertical FOV for the Chase view (the other views keep their offset from it) and is used
 * exactly as given, whatever the screen shape. */
export function targetFov(view, aspect, o = {}) {
  const top = view.kind === 'top'
  const manual = !top && Number.isFinite(o.fovSetting)
  let f = manual
    ? view.fov + (o.fovSetting - BASE_FOV)
    : fovForAspect(view.fov, aspect, top ? 60 : 84, top ? 100 : 112)
  if (!top && o.motion) f += (o.speedFraction || 0) * FOV_SPEED_KICK + (o.boosted ? FOV_BOOST_KICK : 0)
  return f
}

// -------------------------------------------------------------------- poses
// Each returns { px, py, pz, lx, ly, lz }: where the camera sits and what it looks at.
// s = { x, z, heading, vx, vz, speed, speedFraction, driftBlend, lean }

/** Chase, Near chase and Far chase.
 * o: { baseD, baseH, distScale, introScale, minY, bounds, motion, lookBack, camHeading, lookOverride } */
export function chasePose(s, view, o) {
  const motion = o.motion ?? 1
  const lookBack = o.lookBack ?? 0

  // follow where the car points; part-way toward the direction of travel while sliding
  let camHeading = o.camHeading ?? s.heading
  if (o.camHeading === undefined && motion && s.speed > 3 && s.driftBlend > 0.01) {
    camHeading += wrapAngle(Math.atan2(s.vx, s.vz) - s.heading) * DRIFT_SWING * s.driftBlend
  }
  camHeading += Math.PI * lookBack // 0 = behind the car, 1 = in front, looking back
  const lookYaw = o.lookYaw ?? 0
  const lookPitch = o.lookPitch ?? 0
  camHeading += lookYaw // the player's own swipe or drag round the car

  const scale = (o.distScale ?? 1) * (o.introScale ?? 1)
  const dist = o.baseD * view.d * scale * (1 + SPEED_DISTANCE_GAIN * (s.speedFraction || 0) * motion)
  const py = Math.max(o.minY ?? 0, o.baseH * view.h * scale + lookPitch * dist * 1.1) // dragging down lifts the camera
  const p = clampToBounds(s.x - Math.sin(camHeading) * dist, s.z - Math.cos(camHeading) * dist, o.bounds)
  const looking = Math.min(1, Math.abs(lookYaw) / 0.5) // while you look round, the look-ahead and corner lean step aside

  let ax = 0
  let az = 0
  if (o.lookOverride) {
    ax = o.lookOverride.x
    az = o.lookOverride.z
  } else if (motion) {
    // look a little ahead along the velocity (behind the car while looking back)...
    const ahead = LOOK_AHEAD_SECONDS * (1 - 2 * lookBack) * (1 - looking)
    ax = s.vx * ahead
    az = s.vz * ahead
    const len = Math.hypot(ax, az)
    if (len > LOOK_AHEAD_MAX) { ax *= LOOK_AHEAD_MAX / len; az *= LOOK_AHEAD_MAX / len }
    // ...and toward the inside of the corner
    const left = leftOf(s.heading)
    const lean = (s.lean || 0) * (1 - lookBack) * (1 - looking)
    ax += left.x * lean
    az += left.z * lean
  }
  return { px: p.x, py, pz: p.z, lx: s.x + ax, ly: view.lookY, lz: s.z + az }
}

/** Bumper: the eye sits at the nose, looking straight ahead (or back, while held).
 * o: { nose, lookBack } */
export function bumperPose(s, view, o = {}) {
  const back = (o.lookBack ?? 0) >= 0.5
  const f = forwardOf(s.heading + (back ? Math.PI : 0) + (o.lookYaw ?? 0)) // turn your head
  const nose = o.nose ?? 1.7
  const px = s.x + f.x * nose
  const pz = s.z + f.z * nose
  const ly = Math.max(0.05, view.lookY - (o.lookPitch ?? 0) * view.lookDist * 0.4) // dragging down looks down
  return { px, py: view.eyeY, pz, lx: px + f.x * view.lookDist, ly, lz: pz + f.z * view.lookDist }
}

/** Top-down: high above, tilted about 75 degrees, rising a little with speed.
 * o: { heading (already smoothed), northUp, distScale, motion } */
export function topPose(s, view, o = {}) {
  const motion = o.motion ?? 1
  const height = view.height * (o.distScale ?? 1) * (1 + TOP_SPEED_HEIGHT_GAIN * (s.speedFraction || 0) * motion)
  const back = height / Math.tan(view.pitch) // how far behind the target the camera sits

  let ax = s.vx * TOP_LOOK_AHEAD_SECONDS * motion
  let az = s.vz * TOP_LOOK_AHEAD_SECONDS * motion
  const len = Math.hypot(ax, az)
  if (len > TOP_LOOK_AHEAD_MAX) { ax *= TOP_LOOK_AHEAD_MAX / len; az *= TOP_LOOK_AHEAD_MAX / len }
  const tx = s.x + ax
  const tz = s.z + az

  if (o.northUp) return { px: tx, py: height, pz: tz - back, lx: tx, ly: 0, lz: tz } // up on screen = +Z
  const f = forwardOf(o.heading ?? s.heading)
  return { px: tx - f.x * back, py: height, pz: tz - f.z * back, lx: tx, ly: 0, lz: tz }
}

// ------------------------------------------------------------ view selection
/** The next id in `list` after `current` (wraps). Unknown current gives the first. */
export function nextView(list, current) {
  if (!list.length) return DEFAULT_VIEW
  const i = list.indexOf(current)
  return list[(i + 1) % list.length]
}

/** Keeps only known ids, in the order given, without duplicates. */
export function cleanViewList(list) {
  const out = []
  for (const id of list || []) if (isView(id) && !out.includes(id)) out.push(id)
  return out.length ? out : [DEFAULT_VIEW]
}

/** The view to start in: the saved choice if this mode offers it, else the mode's default. */
export function pickStartView(list, preferred, modeDefault) {
  if (list.includes(preferred)) return preferred
  return list.includes(modeDefault) ? modeDefault : list[0]
}

/** One step through near > normal > far (dir -1 = closer, +1 = further). */
export function stepDistance(current, dir) {
  const i = Math.max(0, DISTANCE_PRESETS.indexOf(current))
  return DISTANCE_PRESETS[Math.max(0, Math.min(DISTANCE_PRESETS.length - 1, i + dir))]
}
