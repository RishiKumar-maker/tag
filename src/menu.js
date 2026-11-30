import * as settings from './settings.js'
import * as audio from './audio.js'
import * as ui from './ui.js'
import { CAR_TYPES } from './carLibrary.js'
import { CarPreview, renderCarThumbnail } from './carPreview.js'
import { PLAYER_COLORS, hexToCss, randomPlayerName } from './constants.js'
import { MAPS } from './maps.js'
import { openEditor } from './touchControls.js'

// The Home / Garage / Settings screen. Everything the player chooses here is
// saved in settings.js, so it's still there next visit.

const $ = (id) => document.getElementById(id)
const DEFAULT_PAINT = 0xff8c69
const SCHEME_NOTES = {
  stickdrive: 'One thumb steers and drives: push the stick up for gas, down to brake or reverse. The other thumb drifts.',
  stick: 'The stick only steers. GAS and BRAKE are buttons on the other side.',
  buttons: 'Arrow buttons for steering, gas and brake.',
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
    $('player-avatar').style.setProperty('--paint', hexToCss(paint()))
    for (const el of document.querySelectorAll('.car-item')) el.classList.toggle('selected', el.dataset.car === type.id)
    preview?.setCar(type.id, paint()).catch(() => {})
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
    if (next === 'garage') refreshThumbnails()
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
  function showSwatches() {
    const current = settings.get('color')
    for (const b of swatchBox.children) {
      const on = (b.dataset.value === '' ? null : Number(b.dataset.value)) === current
      b.classList.toggle('selected', on)
      b.setAttribute('aria-checked', String(on))
    }
  }

  // ----------------------------------------------------------------- Home
  const modeChips = [...document.querySelectorAll('#mode-chips .chip')]
  const mapChips = [...document.querySelectorAll('#map-chips .chip')]
  function showSetup() {
    const mode = settings.get('mode')
    if (mode === 'soccer') settings.set('mapId', 'stadium') // Car Soccer is only played on the stadium
    const map = settings.get('mapId')
    for (const c of modeChips) c.classList.toggle('active', c.dataset.mode === mode)
    for (const c of mapChips) {
      c.classList.toggle('active', c.dataset.map === map)
      c.disabled = mode === 'soccer' && c.dataset.map !== 'stadium'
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
    const map = settings.get('mode') === 'soccer' ? 'stadium' : settings.get('mapId')
    game.startPractice(playerName(), carId(), map, settings.get('color'))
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
  const schemeButtons = [...document.querySelectorAll('#set-scheme .segment')]
  for (const b of schemeButtons) b.addEventListener('click', () => settings.set('scheme', b.dataset.scheme))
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
    const scheme = settings.get('scheme')
    for (const b of schemeButtons) b.classList.toggle('active', b.dataset.scheme === scheme)
    $('set-scheme-note').textContent = SCHEME_NOTES[scheme] || ''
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
  settings.onChange((key) => { if (key === 'scheme') showSettings() })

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
