// The material library. Medium and High graphics use physically based materials for cars and the
// ground; Low keeps the flat Lambert look. All maps here are made in code: nothing to download.
import * as THREE from '../lib/three.module.min.js'
import * as settings from './settings.js'

export const pbrLevel = () => (settings.get('graphics') === 'low' ? null : settings.get('graphics'))

const skies = new Map()
/** A small sky-and-ground gradient for reflections, tinted by the map's sky colour. */
export function skyMap(background) {
  const key = background?.isColor ? background.getHex() : 0x9fc4ee
  if (skies.has(key)) return skies.get(key)
  const w = 128, h = 64, data = new Uint8Array(w * h * 4), c = new THREE.Color()
  const horizon = new THREE.Color(key), zenith = horizon.clone().lerp(new THREE.Color(0x3a6fc4), 0.6), ground = new THREE.Color(0x4a4238)
  for (let y = 0; y < h; y++) {
    const up = (y + 0.5) / h * 2 - 1
    if (up < 0) c.copy(ground).lerp(horizon, Math.max(0, 1 + up * 6))
    else c.copy(horizon).lerp(zenith, up)
    const hex = c.getHex(THREE.SRGBColorSpace)
    for (let x = 0; x < w; x++) data.set([hex >> 16, (hex >> 8) & 255, hex & 255, 255], (y * w + x) * 4)
  }
  const texture = new THREE.DataTexture(data, w, h)
  Object.assign(texture, { colorSpace: THREE.SRGBColorSpace, mapping: THREE.EquirectangularReflectionMapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, needsUpdate: true })
  skies.set(key, texture)
  return texture
}

// cells: size of the coarse and fine grain; bump: how deep; rough: 0 mirror .. 1 chalk
const SURFACES = {
  grassMap: { cells: [16, 64], bump: 0.9, rough: 0.95 },
  earthMap: { cells: [8, 32], bump: 1, rough: 0.85 },
  rockMap: { cells: [16, 64], bump: 0.6, rough: 0.7 },
  asphaltMap: { cells: [32, 96], bump: 0.35, rough: 0.75 }
}
const hash = (i, j) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v) }
/** Value noise that wraps, so the texture tiles without seams. */
function noise(u, v, cells) {
  const x = u * cells, y = v * cells, i = Math.floor(x), j = Math.floor(y)
  const fx = (x - i) ** 2 * (3 - 2 * (x - i)), fy = (y - j) ** 2 * (3 - 2 * (y - j))
  const at = (a, b) => hash(a % cells, b % cells)
  return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy
}

/** Builds the ground textures now, so the first frame of a race doesn't stall on them. */
export const warmSurfaces = (level) => { surfaceMaps(level === 'high' ? 512 : 256) }

const made = new Map()
/** One texture per surface: red and green = slope (the normal map), blue = shade, alpha = roughness. */
function surfaceMaps(n) {
  if (made.has(n)) return made.get(n)
  const out = {}
  for (const [name, { cells, bump, rough }] of Object.entries(SURFACES)) {
    const height = new Float32Array(n * n), data = new Uint8Array(n * n * 4)
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) height[y * n + x] = 0.65 * noise(x / n, y / n, cells[0]) + 0.35 * noise(x / n, y / n, cells[1])
    const h = (x, y) => height[((y + n) % n) * n + ((x + n) % n)]
    const byte = (v) => Math.round(255 * Math.min(1, Math.max(0, v)))
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const k = bump * n / 32
      data.set([byte(0.5 + (h(x + 1, y) - h(x - 1, y)) * k / 4), byte(0.5 + (h(x, y + 1) - h(x, y - 1)) * k / 4), byte(h(x, y)), byte(rough + (h(x, y) - 0.5) * 0.3)], (y * n + x) * 4)
    }
    const texture = new THREE.DataTexture(data, n, n)
    Object.assign(texture, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 4, needsUpdate: true })
    out[name] = { value: texture }
  }
  made.set(n, out)
  return out
}

// Picks a surface from the pixel's colour (green = grass, brown = earth, grey = rock or asphalt).
const PICK = `
  vec3 sc = diffuseColor.rgb;
  float hi = max(sc.r, max(sc.g, sc.b));
  float grass = smoothstep(0.0, 0.04, sc.g - max(sc.r, sc.b));
  float earth = (1.0 - grass) * step(sc.g, sc.r) * step(sc.b, sc.g) * smoothstep(0.02, 0.07, sc.r - sc.b) * step(sc.r, 0.6);
  float stone = (1.0 - grass) * (1.0 - earth) * (1.0 - smoothstep(0.02, 0.09, hi - min(sc.r, min(sc.g, sc.b)))) * step(0.01, hi);
  float tar = stone * (1.0 - smoothstep(0.22, 0.4, hi));
  vec3 fn = normalize(cross(dFdx(vSurfaceWorld), dFdy(vSurfaceWorld)));
  float flatness = step(0.6, abs(fn.y));
  vec2 suv = (flatness > 0.5 ? vSurfaceWorld.xz : abs(fn.x) > abs(fn.z) ? vSurfaceWorld.zy : vSurfaceWorld.xy) / 5.0;
  vec4 surf = grass * texture2D(grassMap, suv) + earth * texture2D(earthMap, suv) + (stone - tar) * texture2D(rockMap, suv)
    + tar * texture2D(asphaltMap, suv) + (1.0 - grass - earth - stone) * mix(vec4(0.5, 0.5, 0.5, 0.6), texture2D(rockMap, suv), 0.5); // coloured paving and paint: a light grain
  diffuseColor.rgb *= 1.0 + (surf.b - 0.5) * (0.4 + 0.8 * flatness); // gentler on walls
`
const HEAD = 'uniform sampler2D grassMap, earthMap, rockMap, asphaltMap;\nvarying vec3 vSurfaceWorld;\n'

const keep = (m) => ({ name: m.name, color: m.color, map: m.map, side: m.side, flatShading: m.flatShading, vertexColors: m.vertexColors, emissive: m.emissive, emissiveMap: m.emissiveMap, emissiveIntensity: m.emissiveIntensity, transparent: m.transparent, opacity: m.opacity })
const untouched = THREE.Material.prototype.onBeforeCompile

function ground(m, level, sky, cache) {
  // leaves (cut-outs), glowing, see-through and already-patched (swaying) materials stay as they are
  const plainStandard = m.isMeshStandardMaterial && !m.map && !m.normalMap // some kit pieces arrive like this
  if (!(m.isMeshLambertMaterial || plainStandard) || m.transparent || m.alphaTest > 0 || m.fog === false || m.emissive.getHex() || m.onBeforeCompile !== untouched) return m
  if (cache.has(m)) return cache.get(m)
  const out = new THREE.MeshStandardMaterial({ ...keep(m), metalness: 0, envMap: sky, envMapIntensity: 0.25 })
  const maps = surfaceMaps(level === 'high' ? 512 : 256)
  out.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, maps)
    shader.vertexShader = 'varying vec3 vSurfaceWorld;\n' + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec4 surfacePos = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
      surfacePos = instanceMatrix * surfacePos;
      #endif
      vSurfaceWorld = (modelMatrix * surfacePos).xyz;`)
    shader.fragmentShader = HEAD + shader.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>' + PICK)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = surf.a;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal - (viewMatrix * vec4(surf.r - 0.5, 0.0, surf.g - 0.5, 0.0)).xyz * 2.0 * flatness);')
  }
  out.customProgramCacheKey = () => 'surface'
  cache.set(m, out)
  return out
}

/** Swaps the world's flat materials for surfaced ones. Safe to call again as models arrive. */
export function upgradeWorld(node, cars, level, sky, cache) {
  if (node === cars) return
  if (node.isMesh) node.material = Array.isArray(node.material) ? node.material.map((m) => ground(m, level, sky, cache)) : ground(node.material, level, sky, cache)
  for (const child of node.children) upgradeWorld(child, cars, level, sky, cache)
}

// car parts by material name; anything the player paints is handled first
const PAINT = { roughness: 0.35, metalness: 0.05 } // more metal dulls the player's colour
const PARTS = [
  [/glass|window/i, { roughness: 0.08, metalness: 0.1 }, 0.5],
  [/tyre|tire|rubber|trim|black|interior|plastic/i, { roughness: 0.85, metalness: 0 }],
  [/rim|chrome|metal|silver/i, { roughness: 0.3, metalness: 1 }],
  [/light|lamp/i, { roughness: 0.4, metalness: 0 }]
]
const cars = { medium: new WeakMap(), high: new WeakMap() }

function carMaterial(m, level) {
  if (!m.isMeshLambertMaterial) return m
  if (cars[level].has(m)) return cars[level].get(m)
  const paint = m.userData.paint
  const [, look, shade] = (!paint && PARTS.find(([re]) => re.test(m.name))) || [null, paint ? PAINT : { roughness: 0.7, metalness: 0 }]
  const coat = paint && level === 'high'
  const out = new (coat ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial)({ ...keep(m), ...look, envMap: skyMap(), envMapIntensity: 0.8, ...(coat && { clearcoat: 1, clearcoatRoughness: 0.1 }) })
  if (shade) out.color.multiplyScalar(shade)
  out.userData = { ...m.userData }
  cars[level].set(m, out)
  return out
}

export function upgradeCar(vehicle, level) {
  vehicle.traverse((o) => {
    if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map((m) => carMaterial(m, level)) : carMaterial(o.material, level)
  })
}
