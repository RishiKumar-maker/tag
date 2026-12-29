import * as settings from './settings.js'
import * as audio from './audio.js'
import * as ui from './ui.js'
import { CAR_TYPES } from './carLibrary.js'
import { CarPreview, renderCarThumbnail } from './carPreview.js'
import { PLAYER_COLORS, hexToCss, randomPlayerName } from './constants.js'
import { MAPS } from './maps.js'
import { openEditor } from './touchControls.js'
import { mapGroup, modeGroup, RACE_MAPS } from './maps.js'

/** The map a mode will really play, given the one last picked. */
function mapFor(mode) {
  const picked = settings.get('mapId'), racing = RACE_MAPS.includes(picked)
  if (mode === 'soccer') return 'stadium'
  if (mode === 'race') return racing ? picked : 'speedway'
  if (mode === 'derby') return 'mudpit'
  return mapGroup(picked) !== 'any' ? 'grove' : picked
}

// The Home / Garage / Settings screen. Everything the player chooses here is
// saved in settings.js, so it's still there next visit.

const $ = (id) => document.getElementById(id)
const DEFAULT_PAINT = 0xff8c69
const SCHEME_NOTES = {
  stickdrive: 'One thumb steers and drives: push the stick up for gas, pull it down to brake. Keep holding it once you have stopped and the car reverses. The other thumb drifts.',
  stick: 'The stick only steers. GAS and BRAKE are buttons on the other side.',
  buttons: 'Arrow buttons for steering, gas and brake.',
  tilt: 'Turn the phone like a steering wheel. Gas is automatic; hold BRAKE to slow down. If the arrows stay on screen, allow motion access and open the game over https.',
}
const CAMERA_NOTES = {
  chase: 'Behind the car. The all-rounder, and the default.',
  near: 'Low and close behind the car. Feels the fastest.',
  close: 'Right on the bumper, seeing the whole car. The most intense.',
  far: 'High and wide. Easy to see what is around you.',
  bumper: 'From the front bumper, with your car hidden. Hold the look-back button to see behind.',
  top: 'Looking down from above. Great for tight spaces.',
}
const STICK_NOTES = {
  dynamic: 'The stick appears wherever you put your thumb (on its half of the screen) and follows it, so you never run out of room.',
  fixed: 'The stick stays where it is drawn. Start your thumb on it.',
}

export function initMenu({ game, openHelp }) {
  const screenEl = $('screen-menu')
  const tabs = [...document.querySelectorAll('.menu-tab')]
  const nameInput = $('input-name')
  const codeInput = $('input-room-code')

  // ----------------------------------------------------------- the player
  nameInput.placeholder = randomPlayerName() // used if the box is left empty
  nameInput.value = settings.get('name')
  nameInput.addEventListener('input', () => settings.set('name', nameInput.value))
  const playerName = () => nameInput.value.trim().slice(0, 16) || nameInput.placeholder

  const paint = () => settings.get('color') ?? DEFAULT_PAINT
  const carId = () => settings.get('carId')

  // ----------------------------------------------------------- the 3D hero
  let preview = null
  try {
    preview = new CarPreview($('car-preview-canvas'))
  } catch (e) {
    console.warn('Car preview unavailable (no WebGL). Car selection still works without it.', e)
    $('car-preview-canvas').style.display = 'none'
  }

  let carIndex = Math.max(0, CAR_TYPES.findIndex((c) => c.id === carId()))
  if (CAR_TYPES[carIndex].id !== carId()) settings.set('carId', CAR_TYPES[carIndex].id)

  function showCar() {
    const type = CAR_TYPES[carIndex]
    $('car-name').textContent = type.name
    $('car-count').textContent = `${carIndex + 1} / ${CAR_TYPES.length}`
    $('player-avatar').style.setProperty('--paint', hexToCss(paint()))
    for (const el of document.querySelectorAll('.car-item')) {
      el.classList.toggle('selected', el.dataset.car === type.id)
      if (el.dataset.car === type.id) keepInView(el)
    }
    preview?.setCar(type.id, paint()).catch(() => {})
  }

  /** Scroll the Garage list (not the page) just enough to show the chosen car, e.g. after the arrows next to the preview. */
  function keepInView(item) {
    const list = $('car-list')
    if (!list.clientHeight) return // the Garage tab isn't showing
    const top = item.offsetTop - list.offsetTop
    if (top < list.scrollTop) list.scrollTop = top
    else if (top + item.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = top + item.offsetHeight - list.clientHeight
    updateMore()
  }

  /** Fade the bottom of the list while there are more cars below, so it's obvious it scrolls. */
  function updateMore() {
    const list = $('car-list')
    list.classList.toggle('more', list.scrollHeight - list.scrollTop - list.clientHeight > 6)
  }

  function selectCar(index) {
    carIndex = (index + CAR_TYPES.length) % CAR_TYPES.length
    settings.set('carId', CAR_TYPES[carIndex].id)
    showCar()
  }
  $('btn-car-prev').addEventListener('click', () => selectCar(carIndex - 1))
  $('btn-car-next').addEventListener('click', () => selectCar(carIndex + 1))

  // ------------------------------------------------------------- the tabs
  let tab = 'home'
  function setTab(next) {
    if (!['home', 'garage', 'settings'].includes(next)) return
    tab = next
    screenEl.dataset.tab = next
    for (const t of tabs) {
      const on = t.dataset.tab === next
      t.classList.toggle('active', on)
      t.setAttribute('aria-selected', String(on))
    }
    requestAnimationFrame(() => preview?.resize()) // the canvas moves and changes size between tabs
    if (next === 'garage') {
      refreshThumbnails()
      requestAnimationFrame(() => {
        const sel = document.querySelector('.car-item.selected')
        if (sel) keepInView(sel)
        updateMore()
      })
    }
  }
  for (const t of tabs) t.addEventListener('click', () => setTab(t.dataset.tab))

  // --------------------------------------------------------------- Garage
  const list = $('car-list')
  for (const [i, type] of CAR_TYPES.entries()) {
    const item = document.createElement('button')
    item.type = 'button'
    item.className = 'car-item'
    item.dataset.car = type.id
    item.setAttribute('role', 'option')
    const img = document.createElement('img')
    img.className = 'car-thumb'
    img.alt = ''
    const text = document.createElement('span')
    text.className = 'car-item-text'
    const strong = document.createElement('strong')
    strong.textContent = type.name
    const small = document.createElement('small')
    small.textContent = type.blurb
    text.append(strong, small)
    item.append(img, text)
    item.addEventListener('click', () => selectCar(i))
    list.appendChild(item)
  }
  $('car-total').textContent = `\u00B7 ${CAR_TYPES.length}`
  list.addEventListener('scroll', updateMore, { passive: true })
  window.addEventListener('resize', updateMore)

  // thumbnails: drawn one at a time, only when the Garage is open, and redone when the paint changes
  let thumbsFor = null // the paint the thumbnails were last drawn with
  let thumbToken = 0
  async function refreshThumbnails() {
    const wanted = paint()
    if (thumbsFor === wanted) return
    thumbsFor = wanted
    const token = ++thumbToken
    for (const type of CAR_TYPES) {
      const url = await renderCarThumbnail(type.id, wanted)
      if (token !== thumbToken) return // the paint changed again: a newer pass took over
      const img = list.querySelector(`.car-item[data-car="${type.id}"] .car-thumb`)
      if (img && url) img.src = url
    }
  }

  const swatchBox = $('swatches')
  const swatches = [{ value: null, label: 'Random colour', cls: 'random' }, ...PLAYER_COLORS.map((c) => ({ value: c, label: hexToCss(c) }))]
  for (const sw of swatches) {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = `swatch ${sw.cls || ''}`
    b.setAttribute('role', 'radio')
    b.setAttribute('aria-label', sw.label)
    b.title = sw.label
    if (sw.value !== null) b.style.setProperty('--swatch', hexToCss(sw.value))
    b.dataset.value = sw.value === null ? '' : String(sw.value)
    b.addEventListener('click', () => {
      settings.set('color', sw.value)
      showSwatches()
      showCar()
      if (tab === 'garage') refreshThumbnails()
    })
    swatchBox.appendChild(b)
  }
  // Any colour at all: the browser's own colour picker, sitting invisibly on top of a rainbow swatch, so
  // a tap goes straight to it (on a phone that is the system picker). Costs nothing to load.
  const custom = document.createElement('label')
  custom.className = 'swatch custom'
  custom.dataset.custom = '1'
  custom.title = 'Pick any colour'
  custom.setAttribute('role', 'radio')
  custom.setAttribute('aria-label', 'Pick any colour')
  const picker = document.createElement('input')
  picker.type = 'color'
  picker.className = 'paint-picker'
  picker.value = hexToCss(paint())
  let previewTimer = 0
  picker.addEventListener('input', () => { // fires many times a second while dragging
    settings.set('color', parseInt(picker.value.slice(1), 16))
    showSwatches()
    $('player-avatar').style.setProperty('--paint', picker.value)
    clearTimeout(previewTimer)
    previewTimer = setTimeout(showCar, 110) // the 3D car repaints a few times a second, not on every pixel of drag
  })
  picker.addEventListener('change', () => { showCar(); if (tab === 'garage') refreshThumbnails() })
  custom.appendChild(picker)
  swatchBox.appendChild(custom)
  function showSwatches() {
    const current = settings.get('color')
    for (const b of swatchBox.children) {
      let on
      if (b.dataset.custom) {
        on = current !== null && !PLAYER_COLORS.includes(current) // a colour of your own, not one of the presets
        b.style.setProperty('--swatch', on ? hexToCss(current) : '')
        if (current !== null) picker.value = hexToCss(current)
      } else on = (b.dataset.value === '' ? null : Number(b.dataset.value)) === current
      b.classList.toggle('selected', on)
      b.classList.toggle('has-colour', !!b.dataset.custom && on)
      b.setAttribute('aria-checked', String(on))
    }
  }

  // ----------------------------------------------------------------- Home
  const modeChips = [...document.querySelectorAll('#mode-chips .chip')]
  const mapChips = [...document.querySelectorAll('#map-chips .chip')]
  function showSetup() {
    const mode = settings.get('mode')
    if (mode === 'soccer') settings.set('mapId', 'stadium') // Car Soccer is only played on the stadium
    const map = mapFor(mode)
    for (const c of modeChips) c.classList.toggle('active', c.dataset.mode === mode)
    for (const c of mapChips) {
      c.classList.toggle('active', c.dataset.map === map)
      c.disabled = mode === 'soccer' && c.dataset.map !== 'stadium'
      c.classList.toggle('hidden', mapGroup(c.dataset.map) !== modeGroup(mode))
    }
    $('mode-desc-menu').textContent = ui.MODE_DESCRIPTIONS[mode] || ''
    $('map-desc-menu').textContent = MAPS[map] ? `${MAPS[map].name}. ${MAPS[map].blurb}` : ''
  }
  for (const c of modeChips) c.addEventListener('click', () => { settings.set('mode', c.dataset.mode); showSetup() })
  for (const c of mapChips) c.addEventListener('click', () => { settings.set('mapId', c.dataset.map); showSetup() })
  $('card-soccer').addEventListener('click', () => {
    settings.set('mode', 'soccer')
    showSetup()
    ui.toast('Car Soccer selected. Create a room to play it.')
  })

  const room = () => ({ color: settings.get('color'), mode: settings.get('mode'), mapId: settings.get('mapId') })
  $('btn-create').addEventListener('click', () => game.createRoom(playerName(), carId(), room()))
  $('btn-join').addEventListener('click', () => game.joinRoom(playerName(), ui.getCodeInput(), carId(), room()))
  $('btn-practice').addEventListener('click', () => {
    const map = mapFor(settings.get('mode'))
    game.startPractice(playerName(), carId(), map, settings.get('color'), settings.get('mode'))
  })
  nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') nameInput.blur() })
  codeInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btn-join').click() })
  codeInput.addEventListener('input', () => { codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); ui.setMenuHint('') })

  // an invite link (?room=CODE) pre-fills the code
  const prefill = new URLSearchParams(location.search).get('room')
  if (prefill) codeInput.value = prefill.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5)

  // ------------------------------------------------------------- Settings
  const musicSlider = $('set-music')
  const sfxSlider = $('set-sfx')
  musicSlider.addEventListener('input', () => { audio.setMusicVolume(musicSlider.value / 100); showSettings() })
  sfxSlider.addEventListener('input', () => { audio.setSfxVolume(sfxSlider.value / 100); showSettings() })
  sfxSlider.addEventListener('change', () => audio.play('ui_click')) // so you can hear the new level

  for (const [id, key] of [['set-ballcam', 'ballCam'], ['set-reduce', 'reduceMotion'], ['set-stayfs', 'stayFullscreen']]) {
    $(id).addEventListener('change', () => settings.set(key, $(id).checked))
  }
  const graphicsButtons = [...document.querySelectorAll('#set-graphics .segment')]
  for (const b of graphicsButtons) b.addEventListener('click', () => { settings.set('graphics', b.dataset.level); showSettings() })
  const schemeButtons = [...document.querySelectorAll('#set-scheme .segment')]
  for (const b of schemeButtons) b.addEventListener('click', () => settings.set('scheme', b.dataset.scheme))
  const stickModeButtons = [...document.querySelectorAll('#set-stickmode .segment')]
  for (const b of stickModeButtons) b.addEventListener('click', () => settings.set('stickMode', b.dataset.mode))
  const camViewButtons = [...document.querySelectorAll('#set-camview .segment')]
  for (const b of camViewButtons) b.addEventListener('click', () => settings.set('cameraView', b.dataset.view))
  const camDistButtons = [...document.querySelectorAll('#set-camdist .segment')]
  for (const b of camDistButtons) b.addEventListener('click', () => settings.set('cameraDistance', b.dataset.dist))
  $('set-fov-auto').addEventListener('change', () => settings.set('fov', $('set-fov-auto').checked ? 'auto' : Number($('set-fov').value)))
  $('set-fov').addEventListener('input', () => settings.set('fov', Number($('set-fov').value)))
  $('set-northup').addEventListener('change', () => settings.set('topDownNorthUp', $('set-northup').checked))
  $('set-lookaround').addEventListener('change', () => settings.set('lookAround', $('set-lookaround').checked))
  $('btn-edit-controls').addEventListener('click', openEditor)
  $('btn-settings-help').addEventListener('click', openHelp)

  const resetBtn = $('btn-settings-reset')
  let resetArmed = null
  resetBtn.addEventListener('click', () => {
    if (!resetArmed) { // two taps, so it can't happen by accident
      resetBtn.textContent = 'Tap again to confirm'
      resetArmed = setTimeout(() => { resetBtn.textContent = 'Reset settings'; resetArmed = null }, 3000)
      return
    }
    clearTimeout(resetArmed)
    resetArmed = null
    resetBtn.textContent = 'Reset settings'
    settings.reset()
    audio.setMusicVolume(settings.get('musicVolume'))
    audio.setSfxVolume(settings.get('sfxVolume'))
    syncAll()
    ui.toast('Settings reset.')
  })

  function showSettings() {
    musicSlider.value = String(Math.round(settings.get('musicVolume') * 100))
    sfxSlider.value = String(Math.round(settings.get('sfxVolume') * 100))
    $('set-music-val').textContent = `${musicSlider.value}%`
    $('set-sfx-val').textContent = `${sfxSlider.value}%`
    $('set-ballcam').checked = settings.get('ballCam')
    $('set-reduce').checked = settings.get('reduceMotion')
    $('set-stayfs').checked = settings.get('stayFullscreen')
    for (const b of graphicsButtons) b.classList.toggle('active', b.dataset.level === settings.get('graphics'))
    const scheme = settings.get('scheme')
    for (const b of schemeButtons) b.classList.toggle('active', b.dataset.scheme === scheme)
    $('set-scheme-note').textContent = SCHEME_NOTES[scheme] || ''
    const camView = settings.get('cameraView')
    for (const b of camViewButtons) b.classList.toggle('active', b.dataset.view === camView)
    $('set-camview-note').textContent = CAMERA_NOTES[camView] || ''
    const camDist = settings.get('cameraDistance')
    for (const b of camDistButtons) b.classList.toggle('active', b.dataset.dist === camDist)
    const fov = settings.get('fov')
    $('set-fov-auto').checked = fov === 'auto'
    $('set-fov').value = String(fov === 'auto' ? 64 : fov)
    $('set-fov').disabled = fov === 'auto'
    $('set-fov-row').classList.toggle('disabled', fov === 'auto')
    $('set-fov-val').textContent = fov === 'auto' ? 'Auto' : `${fov}\u00b0`
    $('set-northup').checked = settings.get('topDownNorthUp')
    $('set-lookaround').checked = settings.get('lookAround')
    const stickMode = settings.get('stickMode')
    for (const b of stickModeButtons) b.classList.toggle('active', b.dataset.mode === stickMode)
    $('set-stickmode').classList.toggle('hidden', scheme === 'buttons') // no stick in the arrow-buttons scheme
    $('set-stickmode-note').classList.toggle('hidden', scheme === 'buttons')
    $('set-stickmode-note').textContent = STICK_NOTES[stickMode] || ''
  }

  function syncAll() {
    nameInput.value = settings.get('name')
    carIndex = Math.max(0, CAR_TYPES.findIndex((c) => c.id === carId()))
    showSwatches()
    showSetup()
    showSettings()
    showCar()
    thumbsFor = null
    if (tab === 'garage') refreshThumbnails()
  }
  settings.onChange((key) => { if (key === 'scheme' || key === 'stickMode') showSettings() })

  syncAll()
  setTab('home')

  return {
    /** Called every frame while the menu is showing. */
    render(dt) {
      if (tab !== 'settings') preview?.render(dt)
    },
    setTab,
  }
}
