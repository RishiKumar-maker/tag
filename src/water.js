import * as THREE from '../lib/three.module.min.js'

const data = (w, h, pixel) => {
  const bytes = new Uint8Array(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) bytes.set(pixel(x / w, y / h), (y * w + x) * 4)
  const tex = new THREE.DataTexture(bytes, w, h)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}
// tileable ripples: a few crossing waves, stored as a normal map
const WAVES = [[3, 1, 1], [1, 4, 0.8], [-5, 2, 0.5], [7, 6, 0.3], [-9, -11, 0.15]]
const ripples = () => data(256, 256, (u, v) => {
  let dx = 0, dy = 0
  for (const [fx, fy, a] of WAVES) { const c = a * Math.cos(2 * Math.PI * (fx * u + fy * v) + fx * fy); dx += c * fx * 0.05; dy += c * fy * 0.05 }
  const len = Math.hypot(dx, dy, 1)
  return [-dx, -dy, 1].map((n) => (n / len * 0.5 + 0.5) * 255).concat(255)
})
/** A little sky for the water to mirror. */
function sky() {
  const tex = data(4, 64, (u, v) => (v < 0.5 ? [50, 70, 55, 255] : [255 - (v - 0.5) * 260, 244 - (v - 0.5) * 100, 225 + (v - 0.5) * 60, 255]))
  tex.mapping = THREE.EquirectangularReflectionMapping
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/** Gives a flat mesh moving ripples. `repeat` is how many times the pattern tiles across its UVs. */
export function ripple(mesh, repeat, strength = 0.6) {
  const map = ripples()
  map.repeat.set(repeat, repeat)
  Object.assign(mesh.material, { normalMap: map, normalScale: new THREE.Vector2(strength, strength), needsUpdate: true })
  mesh.onBeforeRender = () => { const t = performance.now() / 1000; map.offset.set(t * 0.02, t * 0.013) }
}

/** Turns a flat mesh into glossy, rippling water. */
export function shinyWater(mesh, color, repeat, metalness = 0.35) {
  mesh.material = new THREE.MeshStandardMaterial({ color, roughness: 0.12, metalness, envMap: sky(), envMapIntensity: 1.3 })
  ripple(mesh, repeat, 0.9)
}
