// On-screen controls for touch devices (the game is landscape-only on touch).
//
// Three schemes, chosen in Settings (or in the layout editor):
//   buttons     arrow buttons for steering, gas and brake. The default.
//   stickdrive  a round joystick steers AND drives (push up = gas, pull down =
//               brake, then reverse), leaving the right thumb free for DRIFT
//               and USE.
//   stick       the joystick only steers; GAS and BRAKE are buttons.
//
// The joystick comes in two styles (setting "stickMode"):
//   dynamic     the stick appears wherever the thumb lands, on its half of the
//               screen, and its base follows the thumb if it is dragged past the
//               edge, so you never run out of room (reversing is just pulling
//               back, from wherever you are). The default.
//   fixed       the stick stays where it is drawn; start the thumb on it.
// This file only reports where the thumb is (touchState.stickX / stickY).
// What that means (gas, brake, reverse) is decided in stickDrive.js.
//
// Two small extra buttons sit with the driving controls, so they can be moved and resized like
// the rest: CAM (tap: next camera view) and BACK (hold: look behind you).
//
// Players can drag every control anywhere on the screen, resize each one and
// set opacity. Positions are fractions of the screen (x from the left, y from
// the top, of the control's CENTRE), so a saved layout survives different phone sizes.

import * as settings from './settings.js'

const STORE_KEY = 'drift-tag-arena:touch-layout:v2'
const IDS = ['stick', 'accel', 'reverse', 'left', 'right', 'drift', 'use', 'camera', 'back']
const HOLD_KEYS = { accel: 'forward', reverse: 'reverse', left: 'left', right: 'right', drift: 'drift' }
const SCHEME_CONTROLS = {
  stickdrive: ['stick', 'drift', 'use', 'camera', 'back'],
  stick: ['stick', 'accel', 'reverse', 'drift', 'use', 'camera', 'back'],
  buttons: ['accel', 'reverse', 'left', 'right', 'drift', 'use', 'camera', 'back'],
}
SCHEME_CONTROLS.tilt = SCHEME_CONTROLS.buttons // arrows stay until the phone's sensor answers
const SCALE_MIN = 0.6
const SCALE_MAX = 1.7
const EDGE = 6 // px kept clear around the screen edge

const STICK_DEADZONE = 0.1
const STICK_TRAVEL = 0.62 // knob travel as a fraction of the stick's radius
const ZONE_TOP = 0.3 // dynamic stick: its touch area starts this far down the screen, clear of the top-row HUD buttons

/** Read by main.js's readInput() every frame. */
export const touchState = {
  left: false, right: false, forward: false, reverse: false, drift: false,
  stickActive: false,
  stickX: 0, // -1 (full left) .. 1 (full right), after dead zone and response curve
  stickY: 0, // -1 (pulled all the way back) .. 1 (pushed all the way up); raw, StickDriver decides what it means
  driveStick: false, // true while the stick also controls gas
  gear: 'idle', // what the stick is doing: 'idle' | 'drive' | 'brake' | 'reverse' (see setStickGear)
}

// ------------------------------------------------------------------ layouts

const at = (x, y, s = 1) => ({ x, y, s })
// bottom centre: free in every scheme (the minimap is top-right, the speedometer top-left)
const CAM = at(0.42, 0.9, 0.9)
const BACK = at(0.53, 0.9, 0.9)

// Every scheme lists all nine controls (unused ones just aren't shown), so
// switching schemes never leaves a control without a position. The spacing is
// chosen so nothing touches down to a 568x320 phone, the smallest landscape size.
const DEFAULTS = {
  stickdrive: {
    stick: at(0.14, 0.68), drift: at(0.87, 0.66), use: at(0.7, 0.82, 0.9),
    accel: at(0.89, 0.68), reverse: at(0.745, 0.85), left: at(0.8, 0.87), right: at(0.93, 0.87),
    camera: CAM, back: BACK,
  },
  stick: {
    stick: at(0.14, 0.68), accel: at(0.89, 0.68), reverse: at(0.745, 0.85), drift: at(0.72, 0.6), use: at(0.6, 0.64, 0.9),
    left: at(0.8, 0.87), right: at(0.93, 0.87),
    camera: CAM, back: BACK,
  },
  buttons: {
    accel: at(0.07, 0.62, 0.8), reverse: at(0.07, 0.86, 0.95), use: at(0.74, 0.6, 0.8),
    drift: at(0.9, 0.63, 0.9), left: at(0.8, 0.87, 0.94), right: at(0.93, 0.87, 0.94),
    stick: at(0.14, 0.68),
    camera: CAM, back: BACK,
  },
}

DEFAULTS.tilt = DEFAULTS.buttons

/** Left-handed: every x mirrored, with left/right swapped back so "left" stays on the left. */
function mirrored(layout) {
  const out = {}
  for (const id of IDS) out[id] = at(1 - layout[id].x, layout[id].y, layout[id].s)
  const lx = out.left.x
  out.left.x = out.right.x
  out.right.x = lx
  return out
}

const clone = (v) => JSON.parse(JSON.stringify(v))
const clampNum = (v, lo, hi, fallback) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback)

function freshLayout() {
  return { opacity: 0.85, layouts: clone(DEFAULTS) }
}

/** Accept only well-formed saved data; anything odd falls back to the default for that control. */
function sanitize(raw) {
  const out = freshLayout()
  if (!raw || typeof raw !== 'object') return out
  out.opacity = clampNum(raw.opacity, 0.35, 1, out.opacity)
  for (const scheme of Object.keys(DEFAULTS)) {
    for (const id of IDS) {
      const c = raw.layouts?.[scheme]?.[id]
      if (!c) continue
      out.layouts[scheme][id] = {
        x: clampNum(c.x, 0, 1, out.layouts[scheme][id].x),
        y: clampNum(c.y, 0, 1, out.layouts[scheme][id].y),
        s: clampNum(c.s, SCALE_MIN, SCALE_MAX, 1),
      }
    }
  }
  return out
}

function loadLayout() {
  try { return sanitize(JSON.parse(localStorage.getItem(STORE_KEY))) } catch (e) { return freshLayout() }
}

function saveLayout() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(layout)) } catch (e) { /* private mode: layout just won't persist */ }
}

// -------------------------------------------------------------------- state

let layout = loadLayout()
let draft = null // working copy while the editor is open
let editing = false
let selectedId = null
let drag = null // { id, pointerId, dx, dy }
let onUse = () => {}
let onCamera = () => {}
let onLookBack = () => {}
let container = null
const els = {}
// cx/cy: where the stick's centre is on screen during a touch (it moves in dynamic mode)
const stick = { pointerId: null, cx: 0, cy: 0, radius: 1, follow: false }

const scheme = () => settings.get('scheme')
const stickMode = () => settings.get('stickMode')
const current = () => (editing ? draft : layout)

let probe = null
function safeInsets() {
  if (!probe) {
    probe = document.createElement('div')
    probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'
    document.body.appendChild(probe)
  }
  const cs = getComputedStyle(probe)
  return { top: parseFloat(cs.paddingTop) || 0, right: parseFloat(cs.paddingRight) || 0, bottom: parseFloat(cs.paddingBottom) || 0, left: parseFloat(cs.paddingLeft) || 0 }
}

/** Keep a control of size w*h fully on screen, clear of notches. That is the only limit: the editor's
 *  toolbar fades out while you drag, so every part of the screen can hold a control. */
function clampCentre(cx, cy, w, h) {
  const inset = safeInsets()
  return {
    x: Math.min(window.innerWidth - inset.right - w / 2 - EDGE, Math.max(inset.left + w / 2 + EDGE, cx)),
    y: Math.min(window.innerHeight - inset.bottom - h / 2 - EDGE, Math.max(inset.top + h / 2 + EDGE, cy)),
  }
}

/** Show the controls this scheme uses, and label the pedals to suit it. */
function applyScheme() {
  const s = scheme()
  const used = SCHEME_CONTROLS[s]
  for (const id of IDS) els[id].classList.toggle('off', !used.includes(id))
  const arrows = s === 'buttons' || s === 'tilt'
  els.accel.textContent = arrows ? '\u25B2' : 'GAS'
  els.reverse.textContent = s === 'tilt' ? 'BRAKE' : arrows ? '\u25BC' : 'REV'
  document.body.classList.toggle('scheme-tilt', s === 'tilt')
  els.stick.classList.toggle('drives', s === 'stickdrive') // only then do the stick's gas / reverse hints make sense
  touchState.driveStick = s === 'stickdrive'
  for (const btn of els.schemeButtons) btn.classList.toggle('active', btn.dataset.scheme === s)
  releaseAll()
  applyStickMode()
  applyLayout()
}

/** Dynamic or fixed stick. The touch area (zone) only exists for a dynamic stick that this scheme shows. */
function applyStickMode() {
  const usesStick = SCHEME_CONTROLS[scheme()].includes('stick')
  container.classList.toggle('dynamic', usesStick && stickMode() === 'dynamic')
  for (const btn of els.stickModeButtons) btn.classList.toggle('active', btn.dataset.mode === stickMode())
  els.stickModeRow.classList.toggle('hidden', !usesStick)
}

/** Put one control where the active layout says (kept on screen). False if it can't be measured right now. */
function placeControl(id) {
  const c = current().layouts[scheme()][id]
  const el = els[id]
  el.style.setProperty('--s', String(c.s))
  const w = el.offsetWidth
  const h = el.offsetHeight
  if (!w || !h) return false // hidden (not in a game or editor right now)
  const p = clampCentre(c.x * window.innerWidth, c.y * window.innerHeight, w, h)
  el.style.left = `${p.x}px`
  el.style.top = `${p.y}px`
  return true
}

/** The dynamic stick's touch area: the half of the screen its resting spot is on, from just below the top-row HUD buttons down. */
function placeZone() {
  const W = window.innerWidth
  const H = window.innerHeight
  const home = current().layouts[scheme()].stick
  const top = Math.max(0, Math.min(ZONE_TOP * H, home.y * H - els.stick.offsetHeight / 2))
  els.zone.style.left = `${home.x < 0.5 ? 0 : W / 2}px`
  els.zone.style.top = `${top}px`
  els.zone.style.width = `${W / 2}px`
  els.zone.style.height = `${H - top}px`
}

/** Place every visible control from the active layout. Needs the container visible to measure. */
// exported for tools/test-touch-layout.mjs
export { DEFAULTS as TOUCH_DEFAULTS, SCHEME_CONTROLS as TOUCH_SCHEME_CONTROLS, IDS as TOUCH_IDS, sanitize as sanitizeTouchLayout }

export function applyLayout() {
  container.style.setProperty('--tc-opacity', String(current().opacity))
  for (const id of SCHEME_CONTROLS[scheme()]) placeControl(id)
  placeZone()
}

// ------------------------------------------------------------ hold buttons

export function releaseAll() {
  for (const key of ['left', 'right', 'forward', 'reverse', 'drift']) touchState[key] = false
  onLookBack(false)
  resetStick()
  for (const id of IDS) els[id]?.classList.remove('pressed')
}

function bindButton(id) {
  const el = els[id]
  const key = HOLD_KEYS[id]

  el.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    if (e.pointerId != null) el.setPointerCapture(e.pointerId)
    if (editing) return beginDrag(e, id)
    el.classList.add('pressed')
    if (key) touchState[key] = true
    else if (id === 'back') onLookBack(true) // held
    else if (id === 'camera') onCamera() // a tap
    else onUse()
  })

  const release = (e) => {
    if (editing) return endDrag(e)
    if (key) touchState[key] = false
    if (id === 'back') onLookBack(false)
    el.classList.remove('pressed')
  }
  el.addEventListener('pointerup', release)
  el.addEventListener('pointercancel', release)
  el.addEventListener('lostpointercapture', release)
  el.addEventListener('pointermove', (e) => { if (editing) moveDrag(e) })
  el.addEventListener('contextmenu', (e) => e.preventDefault())
}

// ------------------------------------------------------------------ joystick

function resetStick() {
  const wasDown = stick.pointerId != null
  stick.pointerId = null
  touchState.stickActive = false
  touchState.stickX = 0
  touchState.stickY = 0
  if (els.knob) els.knob.style.transform = 'translate(0px, 0px)'
  els.stick?.classList.remove('pressed')
  if (wasDown && container?.classList.contains('dynamic')) {
    // a dynamic stick slides back to its resting spot
    els.stick.classList.add('homing')
    placeControl('stick')
    setTimeout(() => els.stick.classList.remove('homing'), 220)
  }
}

function placeStick(cx, cy) {
  els.stick.style.left = `${cx}px`
  els.stick.style.top = `${cy}px`
}

/**
 * Turn a finger position into steering and a raw up/down value.
 * A dynamic stick also drags its base along when the finger goes past the edge
 * of the ring, so the base is always one radius behind the thumb: pulling back
 * to reverse never needs more than a short, fixed pull, wherever you started.
 */
function updateStick(e) {
  let dx = e.clientX - stick.cx
  let dy = e.clientY - stick.cy
  const len = Math.hypot(dx, dy)
  if (len > stick.radius) {
    if (stick.follow) {
      const over = len - stick.radius
      stick.cx += (dx / len) * over
      stick.cy += (dy / len) * over
      placeStick(stick.cx, stick.cy)
    }
    dx = (dx / len) * stick.radius
    dy = (dy / len) * stick.radius
  }
  els.knob.style.transform = `translate(${dx}px, ${dy}px)`

  const nx = dx / stick.radius
  const ny = -dy / stick.radius // up is positive
  const mag = Math.hypot(nx, ny)
  // radial dead zone, then re-scale so full deflection still reads as 1
  const k = mag < STICK_DEADZONE ? 0 : (mag - STICK_DEADZONE) / (1 - STICK_DEADZONE) / (mag || 1)
  const sx = nx * k
  // a gentle curve: fine control near the centre, full lock at the edge
  touchState.stickX = Math.sign(sx) * Math.pow(Math.abs(sx), 1.3)
  touchState.stickY = ny // raw: stickDrive.js has its own dead zones, and wants the true pull
}

/** A finger went down on the stick (fixed) or in its zone (dynamic). */
function startStick(e, dynamic) {
  const el = els.stick
  el.classList.remove('homing')
  const r = el.getBoundingClientRect()
  stick.pointerId = e.pointerId
  stick.radius = (r.width / 2) * STICK_TRAVEL
  stick.follow = dynamic
  if (dynamic) {
    stick.cx = e.clientX // the stick appears right under the thumb, even half off the screen
    stick.cy = e.clientY
    placeStick(stick.cx, stick.cy)
  } else {
    stick.cx = r.left + r.width / 2
    stick.cy = r.top + r.height / 2
  }
  touchState.stickActive = true
  el.classList.add('pressed')
  updateStick(e)
}

/**
 * main.js calls this every frame: it shows what the stick is doing on the
 * stick itself (the knob turns coral for BRAKE and mint with an R for REVERSE).
 */
export function setStickGear(gear) {
  if (touchState.gear === gear) return
  touchState.gear = gear
  if (els.stick) els.stick.dataset.gear = gear
}

function bindStick() {
  const el = els.stick
  // Fixed stick, and the editor (where the stick is dragged like any other control).
  // A dynamic stick ignores touches on itself in play: its zone takes them (CSS).
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    if (e.pointerId != null) el.setPointerCapture(e.pointerId)
    if (editing) return beginDrag(e, 'stick')
    if (stick.pointerId == null) startStick(e, false)
  })
  el.addEventListener('pointermove', (e) => {
    if (editing) return moveDrag(e)
    if (e.pointerId === stick.pointerId) updateStick(e)
  })
  const end = (e) => {
    if (editing) return endDrag(e)
    if (e.pointerId === stick.pointerId) resetStick()
  }
  el.addEventListener('pointerup', end)
  el.addEventListener('pointercancel', end)
  el.addEventListener('lostpointercapture', end)
  el.addEventListener('contextmenu', (e) => e.preventDefault())
}

/** Dynamic stick: a thumb anywhere in the zone starts the stick right there. */
function bindZone() {
  const z = els.zone
  z.addEventListener('pointerdown', (e) => {
    if (editing || stick.pointerId != null) return
    e.preventDefault()
    z.setPointerCapture(e.pointerId)
    startStick(e, true)
  })
  z.addEventListener('pointermove', (e) => { if (e.pointerId === stick.pointerId) updateStick(e) })
  const end = (e) => { if (e.pointerId === stick.pointerId) resetStick() }
  z.addEventListener('pointerup', end)
  z.addEventListener('pointercancel', end)
  z.addEventListener('lostpointercapture', end)
  z.addEventListener('contextmenu', (e) => e.preventDefault())
}

// ------------------------------------------------------------------- editor
// The whole screen is the canvas. The toolbar is one slim bar (with an Options
// drawer you open when you need it), and it fades out of the way while you drag,
// so a control can be dropped anywhere, even under the bar itself.

function beginDrag(e, id) {
  const r = els[id].getBoundingClientRect()
  drag = { id, pointerId: e.pointerId, dx: e.clientX - (r.left + r.width / 2), dy: e.clientY - (r.top + r.height / 2) }
  document.body.classList.add('dragging-control')
  select(id)
}

function endDrag(e) {
  if (!drag || e.pointerId !== drag.pointerId) return
  drag = null
  document.body.classList.remove('dragging-control')
}

function moveDrag(e) {
  if (!drag || e.pointerId !== drag.pointerId) return
  const el = els[drag.id]
  const p = clampCentre(e.clientX - drag.dx, e.clientY - drag.dy, el.offsetWidth, el.offsetHeight)
  el.style.left = `${p.x}px`
  el.style.top = `${p.y}px`
  const c = draft.layouts[scheme()][drag.id]
  c.x = p.x / window.innerWidth
  c.y = p.y / window.innerHeight
}

function select(id) {
  selectedId = id
  for (const k of IDS) els[k].classList.toggle('selected', k === id)
  syncSize()
}

/** Show the selected control's size in the slider and in the bar's - / + stepper. */
function syncSize() {
  const pct = selectedId ? Math.round(draft.layouts[scheme()][selectedId].s * 100) : null
  els.size.disabled = pct === null
  els.sizeRow.classList.toggle('disabled', pct === null)
  els.size.value = String(pct ?? 100)
  els.sizeValue.textContent = pct === null ? '\u2014' : `${pct}%`
  els.stepper.classList.toggle('idle', pct === null)
  els.stepDown.disabled = els.stepUp.disabled = pct === null
  els.stepValue.textContent = pct === null ? '' : `${pct}%`
}

function setSelectedScale(s) {
  if (!selectedId) return
  draft.layouts[scheme()][selectedId].s = clampNum(Math.round(s * 20) / 20, SCALE_MIN, SCALE_MAX, 1) // 5% steps
  syncSize()
  applyLayout()
}

function refreshEditorLabels() {
  const op = Math.round(draft.opacity * 100)
  els.opacity.value = String(op)
  els.opacityValue.textContent = `${op}%`
}

function setDrawer(open) {
  els.panel.classList.toggle('open', open)
  els.drawer.classList.toggle('hidden', !open)
  els.optionsBtn.setAttribute('aria-expanded', String(open))
  els.optionsBtn.textContent = open ? 'Options \u25B4' : 'Options \u25BE'
}

/** The bar sits at the top; flip it to the bottom if you want to put something up there. */
function setDock(bottom) {
  els.panel.classList.toggle('dock-bottom', bottom)
  els.dockBtn.textContent = bottom ? '\u2191' : '\u2193'
  const label = bottom ? 'Move this bar to the top' : 'Move this bar to the bottom'
  els.dockBtn.title = label
  els.dockBtn.setAttribute('aria-label', label)
}

export function openEditor() {
  draft = clone(layout)
  editing = true
  releaseAll()
  document.body.classList.add('editing-controls')
  els.editor.classList.remove('hidden')
  els.panel.classList.remove('hidden')
  setDrawer(false)
  setDock(false)
  select(null)
  refreshEditorLabels()
  applyScheme()
}

function closeEditor(save) {
  if (save) {
    layout = sanitize(draft)
    saveLayout()
  }
  editing = false
  draft = null
  drag = null
  document.body.classList.remove('editing-controls', 'dragging-control')
  els.editor.classList.add('hidden')
  els.panel.classList.add('hidden')
  applyLayout()
}

function applyPreset(name) {
  const base = DEFAULTS[scheme()]
  draft.layouts[scheme()] = clone(name === 'swapped' ? mirrored(base) : base)
  select(null)
  applyLayout()
}

// --------------------------------------------------------------------- init

export function initTouchControls({ onUse: useHandler, onCamera: cameraHandler, onLookBack: lookBackHandler }) {
  onUse = useHandler
  onCamera = cameraHandler || onCamera
  onLookBack = lookBackHandler || onLookBack
  container = document.getElementById('touch-controls')
  for (const id of IDS) els[id] = document.getElementById(`btn-touch-${id}`)
  els.knob = els.stick.querySelector('.stick-knob')
  Object.assign(els, {
    zone: document.getElementById('touch-stick-zone'),
    editor: document.getElementById('controls-editor'),
    panel: document.getElementById('controls-editor-panel'),
    drawer: document.getElementById('controls-drawer'),
    optionsBtn: document.getElementById('btn-ctl-options'),
    dockBtn: document.getElementById('btn-ctl-dock'),
    stepper: document.getElementById('ctl-stepper'),
    stepDown: document.getElementById('ctl-step-down'),
    stepUp: document.getElementById('ctl-step-up'),
    stepValue: document.getElementById('ctl-step-value'),
    size: document.getElementById('ctl-size'),
    sizeValue: document.getElementById('ctl-size-value'),
    sizeRow: document.getElementById('ctl-size-row'),
    opacity: document.getElementById('ctl-opacity'),
    opacityValue: document.getElementById('ctl-opacity-value'),
    schemeButtons: [...document.querySelectorAll('#ctl-scheme-segmented .segment')],
    stickModeRow: document.getElementById('ctl-stickmode-row'),
    stickModeButtons: [...document.querySelectorAll('#ctl-stickmode-segmented .segment')],
  })
  IDS.filter((id) => id !== 'stick').forEach(bindButton)
  bindStick()
  bindZone()

  els.size.addEventListener('input', () => setSelectedScale(Number(els.size.value) / 100))
  els.stepDown.addEventListener('click', () => selectedId && setSelectedScale(draft.layouts[scheme()][selectedId].s - 0.1))
  els.stepUp.addEventListener('click', () => selectedId && setSelectedScale(draft.layouts[scheme()][selectedId].s + 0.1))
  els.opacity.addEventListener('input', () => {
    draft.opacity = clampNum(Number(els.opacity.value) / 100, 0.35, 1, 0.85)
    els.opacityValue.textContent = `${Math.round(draft.opacity * 100)}%`
    applyLayout()
  })
  els.optionsBtn.addEventListener('click', () => setDrawer(!els.panel.classList.contains('open')))
  els.dockBtn.addEventListener('click', () => setDock(!els.panel.classList.contains('dock-bottom')))
  for (const btn of els.schemeButtons) btn.addEventListener('click', () => settings.set('scheme', btn.dataset.scheme))
  for (const btn of els.stickModeButtons) btn.addEventListener('click', () => settings.set('stickMode', btn.dataset.mode))
  document.getElementById('btn-ctl-classic').addEventListener('click', () => applyPreset('classic'))
  document.getElementById('btn-ctl-swapped').addEventListener('click', () => applyPreset('swapped'))
  document.getElementById('btn-ctl-reset').addEventListener('click', () => applyPreset('classic'))
  document.getElementById('btn-ctl-cancel').addEventListener('click', () => closeEditor(false))
  document.getElementById('btn-ctl-save').addEventListener('click', () => closeEditor(true))
  els.editor.addEventListener('pointerdown', (e) => { if (e.target === els.editor) select(null) })

  settings.onChange((key) => {
    if (key === 'scheme' || key === '*') { select(null); applyScheme() }
    else if (key === 'stickMode') { releaseAll(); applyStickMode(); applyLayout() }
  })

  const relayout = () => requestAnimationFrame(applyLayout)
  window.addEventListener('resize', relayout)
  window.addEventListener('orientationchange', relayout)
  window.addEventListener('blur', releaseAll)
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll() })
  applyScheme()
}
