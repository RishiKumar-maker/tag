// Phones: landscape only, fullscreen. Browsers only allow fullscreen from a tap, so a "Tap to play"
// screen does it (and returns if the player leaves fullscreen). iPhone Safari has no fullscreen API:
// there, "Add to Home Screen" gives the fullscreen landscape app (see manifest.webmanifest).
const fsElement = () => document.fullscreenElement || document.webkitFullscreenElement
const standalone = () => navigator.standalone || matchMedia('(display-mode: fullscreen)').matches || matchMedia('(display-mode: standalone)').matches

export async function enterFullscreen() {
  const el = document.documentElement
  try { await (el.requestFullscreen?.({ navigationUI: 'hide' }) ?? el.webkitRequestFullscreen?.()) } catch (e) { /* refused */ }
  try { await screen.orientation?.lock?.('landscape') } catch (e) { /* not supported here */ }
}
export function toggleFullscreen() {
  if (fsElement()) (document.exitFullscreen || document.webkitExitFullscreen)?.call(document)
  else enterFullscreen()
}
export function isFullscreen() { return !!fsElement() }

export function initMobile(hasTouch) {
  if (!hasTouch) return
  const gate = document.getElementById('start-gate')
  const go = async () => { await enterFullscreen(); gate.classList.add('hidden') }
  gate.addEventListener('click', go)
  gate.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') go() })
  document.addEventListener('fullscreenchange', () => { if (!fsElement() && !standalone()) gate.classList.remove('hidden') })
  if (!standalone()) gate.classList.remove('hidden')
}
