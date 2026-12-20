// Settings while you play. The very same controls as the menu's Settings tab (the panel is moved
// into a see-through overlay and back again, so every slider and button keeps working) opened with
// the gear in the HUD or Esc. The game keeps running behind it, and your car coasts, because other
// players are still playing; the overlay says so.

const $ = (id) => document.getElementById(id)

export function initIngameSettings({ canPlay, onOpen, onClose }) {
  const overlay = $('ingame-settings')
  const body = $('ingame-settings-body')
  const panel = document.querySelector('.settings-panel')
  const home = panel.parentElement
  let open = false

  function openIt() {
    if (open || !canPlay()) return
    open = true
    body.appendChild(panel)
    overlay.classList.remove('hidden')
    document.body.classList.add('ingame-settings-open')
    onOpen()
  }
  function closeIt() {
    if (!open) return
    open = false
    home.appendChild(panel)
    overlay.classList.add('hidden')
    document.body.classList.remove('ingame-settings-open')
    onClose()
  }

  $('btn-settings-hud').addEventListener('click', openIt)
  $('btn-ingame-close').addEventListener('click', closeIt)
  overlay.addEventListener('click', (e) => { if (e.target === overlay) closeIt() }) // tap outside the card
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Escape' || e.repeat) return
    if (!$('help-overlay').classList.contains('hidden')) return // Esc closes the help sheet first
    if (open) closeIt()
    else openIt()
  })
  // the round ending (or leaving) while it is open: put the panel home and hide the overlay
  new MutationObserver(() => { if (open && !canPlay()) closeIt() }).observe(document.body, { attributes: true, attributeFilter: ['data-screen'] })

  return { isOpen: () => open, open: openIt, close: closeIt }
}
