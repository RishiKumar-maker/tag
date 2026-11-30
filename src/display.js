import * as settings from './settings.js'
import * as ui from './ui.js'

// Phones and tablets: the game is landscape-only and fullscreen. Browsers only
// allow fullscreen from a tap, so a touch device opens on a "Tap to play" splash;
// that tap goes fullscreen, locks the orientation to landscape (where the
// browser lets us), and shows the menu. If fullscreen is left later, the next
// tap quietly re-enters it (unless the player left on purpose with our own
// fullscreen button, or turned "Stay in fullscreen" off in Settings).
//
// The "rotate your phone" overlay is pure CSS (index.html + style.css).

const root = document.documentElement
const supported = !!(document.fullscreenEnabled && root.requestFullscreen)
if (!supported) root.classList.add('no-fullscreen') // iPhone Safari has no fullscreen API for pages

let leftOnPurpose = false

export const isFullscreen = () => !!document.fullscreenElement

/** Fullscreen, then ask for landscape. Both are best-effort: never throws. */
export async function enterFullscreen() {
  if (!supported || isFullscreen()) return
  try {
    await root.requestFullscreen({ navigationUI: 'hide' })
  } catch (e) {
    return // not allowed right now (no recent tap); try again on the next one
  }
  try {
    await screen.orientation?.lock?.('landscape') // only honoured while fullscreen, and not everywhere
  } catch (e) { /* ignore */ }
}

/** For the fullscreen buttons. Leaving with the button means "stay out". */
export async function toggleFullscreen() {
  if (isFullscreen()) {
    leftOnPurpose = true
    try { await document.exitFullscreen() } catch (e) { /* ignore */ }
  } else {
    leftOnPurpose = false
    await enterFullscreen()
  }
}

export function initDisplay() {
  const touch = root.classList.contains('is-touch')

  document.addEventListener('fullscreenchange', () => {
    const glyph = isFullscreen() ? '\u2922' : '\u26F6'
    for (const id of ['btn-fullscreen', 'btn-fullscreen-menu']) {
      const b = document.getElementById(id)
      if (b) b.textContent = glyph
    }
  })
  for (const id of ['btn-fullscreen', 'btn-fullscreen-menu']) {
    document.getElementById(id)?.addEventListener('click', toggleFullscreen)
  }

  if (!touch) return

  const standalone = window.matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || navigator.standalone
  const hint = document.getElementById('splash-hint')
  if (!supported && !standalone) {
    hint.textContent = 'Tip: for fullscreen on iPhone, tap Share, then "Add to Home Screen", and open the game from there.'
  }

  document.getElementById('btn-splash-start').addEventListener('click', async () => {
    await enterFullscreen()
    root.classList.remove('needs-splash')
    ui.showScreen('menu')
  })

  // Sticky fullscreen. A tap counts as a user gesture when the finger lifts.
  const reenter = () => {
    if (root.classList.contains('needs-splash')) return
    if (leftOnPurpose || !settings.get('stayFullscreen')) return
    enterFullscreen()
  }
  document.addEventListener('pointerup', reenter, { capture: true })
  document.addEventListener('touchend', reenter, { capture: true })
}
