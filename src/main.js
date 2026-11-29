import { Game } from './game.js'
import * as ui from './ui.js'
import { preloadModels, getCarTypes } from './carLibrary.js'
import { CarPreview } from './carPreview.js'
import { ABILITY_TYPES } from './abilities.js'
import { touchState, initTouchControls, openEditor, applyLayout, isLeftHanded, setLeftHanded } from './touchControls.js'
import { initMobile, toggleFullscreen, isFullscreen } from './mobile.js'
import * as audio from './audio.js'

const game = new Game()
if (new URLSearchParams(location.search).has('debug')) window.__game = game // console/test access: add ?debug to the URL
preloadModels() // fetch the GLB car in the background as early as possible

// ---------------- keyboard input ----------------
const keys = new Set()
const DRIVE_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyE']

window.addEventListener('keydown', (e) => {
  keys.add(e.code)
  if (ui.getCurrentScreen() === 'game' && DRIVE_KEYS.includes(e.code)) e.preventDefault()
  if (e.code === 'KeyE' && ui.getCurrentScreen() === 'game' && !e.repeat) game.useAbility()
})
window.addEventListener('keyup', (e) => keys.delete(e.code))
window.addEventListener('blur', () => keys.clear())

function readInput() {
  const up = keys.has('KeyW') || keys.has('ArrowUp') || touchState.forward
  const down = keys.has('KeyS') || keys.has('ArrowDown') || touchState.reverse
  const left = keys.has('KeyA') || keys.has('ArrowLeft') || touchState.left
  const right = keys.has('KeyD') || keys.has('ArrowRight') || touchState.right
  const drift = keys.has('Space') || keys.has('ShiftLeft') || keys.has('ShiftRight') || touchState.drift
  // keys win; otherwise the joystick: full throttle past a small push, steering stays analogue
  const ay = touchState.axisY || 0
  return {
    throttle: (up ? 1 : 0) - (down ? 1 : 0) || (Math.abs(ay) > 0.3 ? Math.sign(ay) : 0),
    steer: (left ? 1 : 0) - (right ? 1 : 0) || -(touchState.axisX || 0),
    drift,
  }
}

// ---------------- touch controls ----------------
// Add ?touch to the URL to force the on-screen controls on a desktop browser (handy for testing the layout editor).
const hasTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0 || new URLSearchParams(location.search).has('touch')
if (hasTouch) document.body.classList.add('has-touch')
initMobile(hasTouch)

initTouchControls({ onUse: () => game.useAbility() })
ui.onScreenChange(() => requestAnimationFrame(applyLayout)) // buttons can only be measured once the game screen is showing
document.getElementById('btn-edit-controls').addEventListener('click', openEditor)
document.getElementById('btn-edit-controls-lobby').addEventListener('click', openEditor)

// ---------------- Car Soccer: ball camera ----------------
document.getElementById('btn-ballcam').addEventListener('click', () => game.soccer?.toggleBallCam())
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyB' && !e.repeat && !(e.target instanceof HTMLInputElement)) game.soccer?.toggleBallCam()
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
const soundButtons = [document.getElementById('btn-sound'), document.getElementById('btn-sound-hud')]
function paintSoundButtons() {
  for (const b of soundButtons) {
    b.textContent = audio.isMuted() ? '\u{1F507}' : '\u{1F50A}'
    b.classList.toggle('is-muted', audio.isMuted())
  }
}
audio.onAudioAvailable(() => document.body.classList.add('has-audio'))
for (const b of soundButtons) b.addEventListener('click', () => { audio.toggleMuted(); paintSoundButtons() })
paintSoundButtons()

// ---------------- fullscreen ----------------
const fullscreenBtn = document.getElementById('btn-fullscreen')
fullscreenBtn.addEventListener('click', () => {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch(() => {})
  } else {
    document.exitFullscreen?.()
  }
})
document.addEventListener('fullscreenchange', () => {
  fullscreenBtn.textContent = document.fullscreenElement ? '⤢' : '⛶'
})

// ---------------- car picker ----------------
const carTypes = getCarTypes()
let carIndex = 0
const carNameEl = document.getElementById('car-name')
const PREVIEW_COLOR = 0xff8c69

let carPreview = null
try {
  carPreview = new CarPreview(document.getElementById('car-preview-canvas'))
} catch (e) {
  console.warn('Car preview unavailable (no WebGL) -- car selection still works without the live preview.', e)
}

function updateCarPreview() {
  const type = carTypes[carIndex]
  document.querySelectorAll('#garage-list .car-chip').forEach((c, i) => c.classList.toggle('active', i === carIndex))
  if (!carPreview) {
    carNameEl.textContent = type.name
    return
  }
  carNameEl.textContent = 'Loading…'
  carPreview.setCar(type.id, PREVIEW_COLOR)
    .then(() => { carNameEl.textContent = type.name })
    .catch(() => { carNameEl.textContent = type.name })
}

document.getElementById('btn-car-prev').addEventListener('click', () => {
  carIndex = (carIndex - 1 + carTypes.length) % carTypes.length
  updateCarPreview()
})
document.getElementById('btn-car-next').addEventListener('click', () => {
  carIndex = (carIndex + 1) % carTypes.length
  updateCarPreview()
})
updateCarPreview()

function getSelectedCarType() {
  return carTypes[carIndex].id
}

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

// ---------------- menu screen ----------------
const nameInput = document.getElementById('input-name')
const codeInput = document.getElementById('input-room-code')

document.getElementById('btn-create').addEventListener('click', () => {
  game.createRoom(ui.getNameInput(), getSelectedCarType())
})
document.getElementById('btn-join').addEventListener('click', () => {
  game.joinRoom(ui.getNameInput(), ui.getCodeInput(), getSelectedCarType())
})
let practiceMap = 'arena'
document.querySelectorAll('#practice-map-segmented .segment').forEach((btn) => {
  btn.addEventListener('click', () => {
    practiceMap = btn.dataset.map
    ui.setPracticeMapUI(practiceMap)
  })
})
document.getElementById('btn-practice').addEventListener('click', () => {
  game.startPractice(ui.getNameInput(), getSelectedCarType(), practiceMap)
})
nameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') document.getElementById('btn-create').click()
})
codeInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') document.getElementById('btn-join').click()
})

// pre-fill room code when opened from a shared invite link
const prefillRoom = new URLSearchParams(location.search).get('room')
if (prefillRoom) {
  codeInput.value = prefillRoom.toUpperCase()
  nameInput.focus()
}

// menu tabs (Home / Garage) and the avatar badge
const menuEl = document.getElementById('screen-menu')
const menuTabs = [...menuEl.querySelectorAll('[data-tab]')]
function setTab(name) {
  menuTabs.forEach((t) => t.classList.toggle('active', t.dataset.tab === name))
  menuEl.dataset.view = name
  window.dispatchEvent(new Event('resize')) // the car preview re-measures its canvas
}
menuTabs.forEach((t) => t.addEventListener('click', () => setTab(t.dataset.tab)))
const badgeEl = document.getElementById('player-badge')
const syncBadge = () => { badgeEl.textContent = (nameInput.value.trim()[0] || 'R').toUpperCase() }
nameInput.addEventListener('input', syncBadge)
syncBadge()

// garage: one chip per registered car (new GLB cars from carsConfig.js show up on their own)
const garageList = document.getElementById('garage-list')
carTypes.forEach((type, i) => {
  const chip = document.createElement('button')
  chip.type = 'button'
  chip.className = 'car-chip'
  chip.textContent = type.name
  chip.addEventListener('click', () => { carIndex = i; updateCarPreview() })
  garageList.appendChild(chip)
})
updateCarPreview()

// settings
const settingsEl = document.getElementById('settings-overlay')
const setSound = document.getElementById('btn-set-sound')
const setFs = document.getElementById('btn-set-fullscreen')
const setHand = document.getElementById('btn-set-hand')
const refreshSettings = () => {
  setSound.textContent = audio.isMuted() ? 'Off' : 'On'
  setFs.textContent = isFullscreen() ? 'Exit' : 'Enter'
  setHand.textContent = isLeftHanded() ? 'Right' : 'Left'
}
const closeSettings = () => settingsEl.classList.add('hidden')
document.getElementById('btn-settings').addEventListener('click', () => { refreshSettings(); settingsEl.classList.remove('hidden') })
document.getElementById('btn-close-settings').addEventListener('click', closeSettings)
settingsEl.addEventListener('click', (e) => { if (e.target === settingsEl) closeSettings() })
window.addEventListener('keydown', (e) => { if (e.code === 'Escape') closeSettings() })
setSound.addEventListener('click', () => { audio.toggleMuted(); refreshSettings() })
setFs.addEventListener('click', () => { toggleFullscreen(); setTimeout(refreshSettings, 400) })
setHand.addEventListener('click', () => { setLeftHanded(!isLeftHanded()); refreshSettings() })
document.getElementById('btn-edit-controls').addEventListener('click', closeSettings)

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
    game.tick(dt, readInput())
  } else if (screen === 'menu' && carPreview) {
    carPreview.render(dt)
  }
  requestAnimationFrame(loop)
}
requestAnimationFrame(loop)
