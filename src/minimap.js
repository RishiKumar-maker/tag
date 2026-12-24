const BASE_SIZE = 140 // the size the line widths and dots below were drawn for; a bigger canvas scales them up (k)

export class Minimap {
  /** bounds: the map's { shape: 'circle' | 'rect', ... } (see maps.js).
   * colliders: box colliders are drawn so a map's lanes are readable at a glance.
   * backdrop: optional { url, halfSize }: a picture of the whole map from straight above, covering the world
   * square +-halfSize (x to the right, z down), drawn instead of the plain shapes (the Autumn Grove has one).
   * Until it has loaded, or if it fails to, the plain shapes are used. */
  constructor(canvas, bounds, colliders = [], backdrop = null) {
    this.ctx = canvas.getContext('2d')
    this.size = canvas.width
    this.k = this.size / BASE_SIZE
    this.bounds = bounds
    this.boxes = colliders.filter((c) => c.hx !== undefined)
    const room = this.size / 2 - 10 * this.k
    this.scale = bounds.shape === 'circle' ? room / bounds.radius : room / Math.max(bounds.halfX, bounds.halfZ)
    this.backdrop = backdrop
    this.image = null
    if (backdrop) {
      this.scale = this.size / 2 / backdrop.halfSize // the picture fills the canvas, so this is its exact scale
      const img = document.createElement('img')
      img.onload = () => { this.image = img }
      img.src = backdrop.url
    }
  }

  /** extras: other things to mark, e.g. the soccer ball: [{ x, z, color, size }] */
  render(players, localId, extras = []) {
    const ctx = this.ctx
    const s = this.size
    const scale = this.scale
    const k = this.k
    ctx.clearRect(0, 0, s, s)

    if (this.image) {
      // the picture of the map, clipped round, with a dashed ring where the drivable area ends
      ctx.save()
      ctx.beginPath()
      ctx.arc(s / 2, s / 2, s / 2 - 2 * k, 0, Math.PI * 2)
      ctx.clip()
      ctx.drawImage(this.image, 0, 0, s, s)
      ctx.restore()
      if (this.bounds.shape === 'circle') {
        ctx.beginPath()
        ctx.arc(s / 2, s / 2, this.bounds.radius * scale, 0, Math.PI * 2)
        ctx.strokeStyle = 'rgba(255,255,255,0.7)'
        ctx.lineWidth = 1.5 * k
        ctx.setLineDash([4 * k, 3 * k])
        ctx.stroke()
        ctx.setLineDash([])
      }
      ctx.beginPath()
      ctx.arc(s / 2, s / 2, s / 2 - 2 * k, 0, Math.PI * 2)
      ctx.strokeStyle = 'rgba(255,255,255,0.55)'
      ctx.lineWidth = 2 * k
      ctx.stroke()
    } else {
      ctx.fillStyle = 'rgba(0,0,0,0.15)'
      ctx.beginPath()
      if (this.bounds.shape === 'circle') {
        ctx.arc(s / 2, s / 2, s / 2 - 2 * k, 0, Math.PI * 2)
      } else {
        const w = this.bounds.halfX * scale * 2 + 8 * k
        const h = this.bounds.halfZ * scale * 2 + 8 * k
        const r = this.bounds.shape === 'rrect' ? this.bounds.radius * scale + 4 * k : 8 * k
        ctx.roundRect(s / 2 - w / 2, s / 2 - h / 2, w, h, r)
      }
      ctx.fill()

      ctx.fillStyle = 'rgba(255,255,255,0.32)'
      for (const b of this.boxes) {
        ctx.fillRect(s / 2 + (b.x - b.hx) * scale, s / 2 + (b.z - b.hz) * scale, b.hx * 2 * scale, b.hz * 2 * scale)
      }
    }

    if (this.bounds.path) {
      ctx.beginPath()
      this.bounds.path.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](s / 2 + p.x * scale, s / 2 + p.z * scale))
      ctx.closePath()
      ctx.strokeStyle = '#d5d8df'
      ctx.lineWidth = 5 * k
      ctx.stroke()
    }

    for (const e of extras) {
      ctx.beginPath()
      ctx.arc(s / 2 + e.x * scale, s / 2 + e.z * scale, (e.size || 3) * k, 0, Math.PI * 2)
      ctx.fillStyle = e.color
      ctx.fill()
      ctx.strokeStyle = 'rgba(0,0,0,0.5)'
      ctx.lineWidth = k
      ctx.stroke()
    }

    for (const p of players) {
      const x = s / 2 + p.x * scale
      const y = s / 2 + p.z * scale

      if (p.isChaser) {
        ctx.beginPath()
        ctx.arc(x, y, 7 * k, 0, Math.PI * 2)
        ctx.strokeStyle = '#ff8c69'
        ctx.lineWidth = 2 * k
        ctx.stroke()
      }

      ctx.beginPath()
      ctx.arc(x, y, (p.id === localId ? 5 : 4) * k, 0, Math.PI * 2)
      if (this.image) { // on a busy picture a dark rim keeps every dot readable, whatever its colour
        ctx.strokeStyle = 'rgba(20, 12, 36, 0.85)'
        ctx.lineWidth = 3 * k
        ctx.stroke()
      }
      ctx.fillStyle = p.color
      ctx.fill()

      if (p.id === localId) {
        ctx.strokeStyle = '#fff'
        ctx.lineWidth = 1.5 * k
        ctx.stroke()
      }
    }
  }
}
