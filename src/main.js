import { tilt, enableTilt } from './tilt.js'
import { Game } from './game.js'
import * as ui from './ui.js'
import { preloadModels } from './carLibrary.js'
import { ABILITY_TYPES } from './abilities.js'
import { touchState, initTouchControls, openEditor, applyLayout, setStickGear, releaseAll as releaseTouchControls } from './touchControls.js'
import { StickDriver } from './stickDrive.js'
import * as audio from './audio.js'
import { initDisplay } from './display.js'
import { initMenu } from './menu.js'
import * as settings from './settings.js'
import { initLookControls } from './lookControls.js'
import { initIngameSettings } from './ingameSettings.js'

const game = new Game()
if (new URLSearchParams(location.search).has('debug')) { window.__game = game; window.__touch = touchState } // console/test access: add ?debug to the URL
preloadModels() // fetch the GLB car in the background as early as possible

// ---------------- keyboard input ----------------
const keys = new Set()
const DRIVE_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyE']

window.addEventListener('keydown', (e) => {
  keys.add(e.code)
  if (ui.getCurrentScreen() === 'game' && DRIVE_KEYS.includes(e.code)) e.preventDefault()
  if (e.code === 'KeyE' && ui.getCurrentScreen() === 'game' && !e.repeat) game.useAbility()
  if (e.code === 'KeyN' && ui.getCurrentScreen() === 'game' && !e.repeat) game.useNitro()
})
window.addEventListener('keyup', (e) => keys.delete(e.code))
window.addEventListener('blur', () => keys.clear())
function releaseKeys() {
  keys.clear()
  releaseTouchControls()
}

const stickDriver = new StickDriver() // joystick -> steering, gas, brake and (smart) reverse

function readInput(dt) {
  if (ingameSettings.isOpen()) return { throttle: 0, steer: 0, drift: false } // the settings are open: the car coasts
  const up = keys.has('KeyW') || keys.has('ArrowUp') || touchState.forward
  const down = keys.has('KeyS') || keys.has('ArrowDown') || touchState.reverse
  const left = keys.has('KeyA') || keys.has('ArrowLeft') || touchState.left
  const right = keys.has('KeyD') || keys.has('ArrowRight') || touchState.right
  const drift = keys.has('Space') || keys.has('ShiftLeft') || keys.has('ShiftRight') || touchState.drift
  let throttle = (up ? 1 : 0) - (down ? 1 : 0)
  let steer = (left ? 1 : 0) - (right ? 1 : 0)
  // the touch joystick is analog: it only speaks when no key or button is steering/driving.
  // The driver needs the car's real speed: pulling back is a brake while rolling forward and
  // only becomes reverse once the car has stopped (see stickDrive.js).
  const car = game.cars.get(game.localId)
  const stick = touchState.stickActive ? { x: touchState.stickX, y: touchState.stickY } : null
  const drive = stickDriver.update(dt, stick, car ? car.speed : 0, touchState.driveStick)
  setStickGear(stick ? drive.gear : 'idle')
  if (steer === 0 && drive.steer !== 0) steer = -drive.steer // stick right = steer right = a negative turn (eases back to 0 after lift-off)
  if (stick && throttle === 0 && touchState.driveStick) throttle = drive.throttle
  // tilt: the phone steers and the gas is automatic, as in Asphalt. Hold BRAKE to slow or reverse.
  if (settings.get('scheme') === 'tilt' && tilt.live) {
    if (steer === 0) steer = tilt.steer
    if (!down) throttle = 1
  }
  return { throttle, steer, drift }
}

// ---------------- touch controls ----------------
// Add ?touch to the URL to force the on-screen controls on a desktop browser (handy for testing the layout editor).
const hasTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0 || new URLSearchParams(location.search).has('touch')
if (hasTouch) document.body.classList.add('has-touch')

initTouchControls({ onUse: () => game.useAbility(), onCamera: () => game.cycleCamera(), onLookBack: (held) => game.setLookBack(held) })
ui.onScreenChange(() => requestAnimationFrame(applyLayout)) // buttons can only be measured once the game screen is showing
document.getElementById('btn-edit-controls-lobby').addEventListener('click', openEditor)

// ---------------- Car Soccer: ball camera ----------------
document.getElementById('btn-ballcam').addEventListener('click', () => game.soccer?.toggleBallCam())
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyB' && !e.repeat && !(e.target instanceof HTMLInputElement)) game.soccer?.toggleBallCam()
})

// ---------------- cameras ----------------
// C cycles the views, 1-5 pick one, hold V to look back, the wheel moves the camera in and out, and dragging the
// mouse (or swiping on a phone) looks round the car. On a phone the camera and look-back buttons are on-screen
// controls (touchControls.js) that can be moved in the layout editor; computers have the pill in the HUD.
const inGame = () => ui.getCurrentScreen() === 'game'
const playing = () => inGame() && !ingameSettings.isOpen() // false while the settings overlay is open
const isTyping = (e) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement
window.addEventListener('keydown', (e) => {
  if (!playing() || isTyping(e) || e.ctrlKey || e.metaKey || e.altKey) return
  if (e.code === 'KeyC' && !e.repeat) game.cycleCamera()
  else if (e.code === 'KeyV') game.setLookBack(true)
  else if (!e.repeat) {
    const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)
    if (m) game.selectCamera(Number(m[1]))
  }
})
window.addEventListener('keyup', (e) => { if (e.code === 'KeyV') game.setLookBack(false) })
window.addEventListener('blur', () => game.setLookBack(false))

let lastWheel = 0
window.addEventListener('wheel', (e) => {
  if (!playing() || e.ctrlKey || !e.deltaY) return
  e.preventDefault()
  const now = performance.now()
  if (now - lastWheel < 220) return // a trackpad sends a burst; take one step per flick
  lastWheel = now
  game.stepCameraDistance(e.deltaY > 0 ? 1 : -1)
}, { passive: false })

document.getElementById('btn-camera').addEventListener('click', () => game.cycleCamera())

const lookControls = initLookControls(ui.getGameCanvas(), {
  enabled: () => playing() && settings.get('lookAround') && !document.body.classList.contains('editing-controls'),
  onDrag: (dx, dy) => game.lookAround(dx, dy),
  onEnd: () => game.endLookAround(),
})

// ---------------- settings while playing ----------------
const ingameSettings = initIngameSettings({
  canPlay: () => inGame(),
  onOpen: () => { lookControls.cancel(); game.setLookBack(false); releaseKeys() },
  onClose: () => {},
})

// ---------------- sound ----------------
// Browsers only allow audio after a tap/click/key press, so the first one wakes it up.
for (const type of ['pointerdown', 'keydown', 'touchend']) {
  window.addEventListener(type, () => audio.unlock(), { capture: true })
}
ui.onScreenChange((name) => audio.setMusicScene(name === 'game' ? 'game' : 'menu'))
audio.setMusicScene('menu')

// small click for every menu button (not the driving buttons: those aren't "clicks")
document.addEventListener('click', (e) => {
  if (e.target.closest?.('button') && !e.target.closest('.touch-btn')) audio.play('ui_click')
})

// the mute buttons only appear once at least one sound file actually exists
const soundButtons = ['btn-sound', 'btn-sound-hud', 'btn-sound-menu'].map((id) => document.getElementById(id))
function paintSoundButtons() {
  for (const b of soundButtons) {
    b.textContent = audio.isMuted() ? '\u{1F507}' : '\u{1F50A}'
    b.classList.toggle('is-muted', audio.isMuted())
  }
}
audio.onAudioAvailable(() => document.body.classList.add('has-audio'))
for (const b of soundButtons) b.addEventListener('click', () => { audio.toggleMuted(); paintSoundButtons() })
paintSoundButtons()

// ---------------- display: splash, fullscreen, landscape ----------------
initDisplay()

// ---------------- how to play ----------------
const helpOverlay = document.getElementById('help-overlay')
const helpAbilityList = document.getElementById('help-ability-list')
for (const a of ABILITY_TYPES) {
  const li = document.createElement('li')
  const strong = document.createElement('strong')
  strong.textContent = a.name
  li.appendChild(strong)
  li.appendChild(document.createTextNode(' — ' + a.hint))
  helpAbilityList.appendChild(li)
}

function openHelp() {
  helpOverlay.classList.remove('hidden')
}
function closeHelp() {
  helpOverlay.classList.add('hidden')
}
document.getElementById('btn-how-to-play').addEventListener('click', openHelp)
document.getElementById('btn-how-to-play-lobby').addEventListener('click', openHelp)
document.getElementById('btn-close-help').addEventListener('click', closeHelp)
helpOverlay.addEventListener('click', (e) => {
  if (e.target === helpOverlay) closeHelp()
})
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && !helpOverlay.classList.contains('hidden')) closeHelp()
})

// ---------------- menu screen (Home / Garage / Settings) ----------------
const menu = initMenu({ game, openHelp })

// ---------------- lobby screen ----------------
document.getElementById('btn-copy-link').addEventListener('click', async () => {
  const url = `${location.origin}${location.pathname}?room=${game.roomCode}`
  try {
    await navigator.clipboard.writeText(url)
    ui.toast('Invite link copied!')
  } catch (e) {
    ui.toast(url)
  }
})
document.querySelectorAll('#mode-segmented .segment').forEach((btn) => {
  btn.addEventListener('click', () => game.setMode(btn.dataset.mode))
})
document.querySelectorAll('#map-segmented .segment').forEach((btn) => {
  btn.addEventListener('click', () => game.setMap(btn.dataset.map))
})
document.getElementById('btn-start').addEventListener('click', () => game.startRound())
document.getElementById('btn-leave-lobby').addEventListener('click', () => game.leaveToMenu())

// ---------------- game screen ----------------
document.getElementById('btn-leave-game').addEventListener('click', () => game.leaveToMenu())

// ---------------- results screen ----------------
document.getElementById('btn-play-again').addEventListener('click', () => game.playAgain())
document.getElementById('btn-leave-results').addEventListener('click', () => game.leaveToMenu())

// ---------------- main loop ----------------
let lastTime = performance.now()
function loop(now) {
  const dt = Math.min((now - lastTime) / 1000, 0.05)
  lastTime = now
  const screen = ui.getCurrentScreen()
  if (screen === 'game') {
    game.tick(dt, readInput(dt))
  } else if (screen === 'menu') {
    menu.render(dt)
  }
  requestAnimationFrame(loop)
}
requestAnimationFrame(loop)

document.getElementById('btn-nitro')?.addEventListener('pointerdown', (e) => { e.preventDefault(); game.useNitro() })

// motion access has to be asked for from a tap, so ride along with any click while Tilt is chosen
document.addEventListener('click', () => { if (settings.get('scheme') === 'tilt') enableTilt() })
