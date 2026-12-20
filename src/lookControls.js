// Look around: one finger swiping on the game (phone) or one mouse button dragging (computer) orbits the
// camera round the car; let go and it eases back behind it. Both are plain pointer events on the game
// canvas, so a touch that lands on a button, the joystick or the HUD never gets here, and a second finger
// is ignored while one is already looking.

export function initLookControls(canvas, { enabled, onDrag, onEnd }) {
  let active = null // { id, x, y }

  canvas.addEventListener('pointerdown', (e) => {
    if (active || !enabled()) return
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return
    active = { id: e.pointerId, x: e.clientX, y: e.clientY }
    try { canvas.setPointerCapture(e.pointerId) } catch (err) { /* the pointer already ended */ }
  })
  canvas.addEventListener('pointermove', (e) => {
    if (!active || e.pointerId !== active.id) return
    if (!enabled()) { finish(); return }
    const dx = e.clientX - active.x
    const dy = e.clientY - active.y
    active.x = e.clientX
    active.y = e.clientY
    if (dx || dy) onDrag(dx, dy)
  })
  const finish = () => {
    if (!active) return
    active = null
    onEnd()
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, (e) => { if (active && e.pointerId === active.id) finish() })
  }
  canvas.addEventListener('contextmenu', (e) => e.preventDefault()) // right-drag must not open a menu
  window.addEventListener('blur', finish)
  return { cancel: finish }
}
