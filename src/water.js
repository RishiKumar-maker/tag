import * as THREE from '../lib/three.module.min.js'
import * as settings from './settings.js'
import { LOOK } from './look.js'
import { pbrLevel } from './materials.js'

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
/** Gives a flat mesh moving ripples. `repeat` is how many times the pattern tiles across its UVs. */
export function ripple(mesh, repeat, strength = 0.6) {
  const map = ripples()
  map.repeat.set(repeat, repeat)
  Object.assign(mesh.material, { normalMap: map, normalScale: new THREE.Vector2(strength, strength), needsUpdate: true })
  mesh.onBeforeRender = () => { const t = performance.now() / 1000; map.offset.set(t * 0.02, t * 0.013) }
}

// Refractive water. The view ray bends at the surface (refractive index 1.333) and the shader works out
// where it meets the bed, so the bed is seen through moving waves without drawing the scene twice.
const VERTEX = `
#include <fog_pars_vertex>
attribute float depth;
varying float vDepth;
varying vec3 vWorld;
void main() {
  vDepth = depth;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`

const FRAGMENT = `
#include <fog_pars_fragment>
uniform float time, dim, opacity, rich;
uniform vec3 sunDir, horizon, zenith;
uniform vec2 quay;
varying float vDepth;
varying vec3 vWorld;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
}
// two layers of moving waves (Low graphics uses one)
float wave(vec2 p) {
  return noise(p * 1.3 + time * vec2(0.6, 0.4)) + rich * 0.5 * noise(p * 3.1 - time * vec2(0.5, 0.9));
}
void main() {
  vec3 V = normalize(cameraPosition - vWorld);
  vec2 p = vWorld.xz;
  float h = wave(p);
  vec2 slope = vec2(wave(p + vec2(0.08, 0.0)) - h, wave(p + vec2(0.0, 0.08)) - h) / 0.08;
  vec3 N = normalize(vec3(-slope.x * 0.09, 1.0, -slope.y * 0.09));
  vec3 T = refract(-V, N, 1.0 / 1.333);
  float path = vDepth / max(-T.y, 0.25);
  vec2 hit = p + T.xz * path;
  // the bed: sand and pebbles
  float pebble = smoothstep(0.5, 0.85, noise(hit * 5.5));
  vec3 bed = mix(vec3(0.45, 0.34, 0.17), vec3(0.24, 0.2, 0.13), pebble) * (0.75 + 0.5 * noise(hit * 0.9));
  vec3 through = exp(-path * vec3(1.4, 0.45, 0.3)); // red fades first
  vec3 colour = bed * through + vec3(0.012, 0.1, 0.15) * (1.0 - through);
  vec3 R = reflect(-V, N);
  float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  colour = mix(colour, mix(horizon, zenith, clamp(R.y * 1.5, 0.0, 1.0)), fresnel * (0.6 + 0.4 * rich));
  colour += vec3(1.0, 0.9, 0.7) * pow(max(dot(R, sunDir), 0.0), 220.0) * 1.5;
  // foam where water meets land: the shallows of a lake, or along the quay at sea
  float off = quay.x > 0.0 ? length(max(abs(p) - quay, 0.0)) / 3.0 : vDepth;
  float foam = rich * (1.0 - smoothstep(0.03, 0.28, off)) * smoothstep(0.35, 0.65, noise(p * 4.0 + time));
  colour = mix(colour, vec3(0.8, 0.88, 0.9), foam);
  gl_FragColor = vec4(colour * dim, opacity < 1.0 ? opacity * smoothstep(0.0, 0.05, vDepth) : 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`

/** Turns a mesh into water. Its geometry needs a `depth` value at every point (see the helpers below). */
export function makeWater(mesh, { mapId, background, sun, opacity = 1, quay = [0, 0] }) {
  const horizon = new THREE.Color(background)
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    time: { value: 0 }, dim: { value: 0.5 + 0.5 * LOOK[mapId].world }, opacity: { value: opacity }, rich: { value: pbrLevel() ? 1 : 0 },
    sunDir: { value: new THREE.Vector3(...sun).normalize() }, horizon: { value: horizon },
    zenith: { value: horizon.clone().lerp(new THREE.Color(0x3a6fc4), 0.6) }, quay: { value: new THREE.Vector2(...quay) },
  }])
  mesh.material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, fog: true, transparent: true, depthWrite: opacity >= 1 })
  mesh.onBeforeRender = () => { if (!settings.get('reduceMotion')) uniforms.time.value = (performance.now() / 1000) % 1000 }
  return mesh
}

/** A round lake: depthAt(x, z, r) from its centre; `lift` raises the surface away from the shore. */
export function lakeGeometry(radius, depthAt, lift = 0) {
  const g = new THREE.RingGeometry(0.001, radius, 48, 14).rotateX(-Math.PI / 2), p = g.attributes.position, depth = []
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z)
    depth.push(depthAt(x, z, r))
    p.setY(i, lift * Math.min(1, Math.max(0, radius - r) / 1.2))
  }
  return g.setAttribute('depth', new THREE.Float32BufferAttribute(depth, 1))
}

/** Gives a geometry the same depth everywhere. */
export const deep = (g, metres) => g.setAttribute('depth', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(metres), 1))
