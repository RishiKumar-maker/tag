/**
 * One surface-texture system for every map and every car. Maps get grass, dirt or asphalt grain with bumps,
 * picked from the surface's own colour; cars get paint flakes and a glossy sky reflection.
 * It is added to the existing materials' shaders, so colour changes (teams, chasers, damage) still work.
 */
import * as THREE from '../lib/three.module.min.js'

const SIZE = 256
let detail = null
/** Tileable noise: R grass blades, G dirt clumps, B grit and paint flake, A broad patches. */
function makeDetail() {
  let seed = 9
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const layer = (nx, ny) => {
    const grid = Array.from({ length: nx * ny }, rnd)
    const at = (x, y) => grid[(y % ny) * nx + (x % nx)]
    return (u, v) => {
      const x = u * nx, y = v * ny, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j
      return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
    }
  }
  const blades = layer(96, 24), tufts = layer(16, 16), clods = layer(12, 12), pebbles = layer(48, 48), grit = layer(128, 128), patches = layer(5, 5)
  const data = new Uint8Array(SIZE * SIZE * 4)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const u = x / SIZE, v = y / SIZE
      data.set([0.65 * blades(u, v) + 0.35 * tufts(u, v), 0.55 * clods(u, v) + 0.45 * pebbles(u, v), grit(u, v), patches(u, v)].map((n) => n * 255), (y * SIZE + x) * 4)
    }
  }
  const tex = new THREE.DataTexture(data, SIZE, SIZE)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.anisotropy = 8
  tex.needsUpdate = true
  return tex
}

const HEAD = `
uniform sampler2D detailMap;
varying vec3 vDetailWorld;
varying vec3 vDetailLocal;
vec4 triDetail(vec3 p, vec3 n) {
  vec3 w = pow(abs(n), vec3(4.0));
  w /= w.x + w.y + w.z;
  return texture2D(detailMap, p.zy) * w.x + texture2D(detailMap, p.xz) * w.y + texture2D(detailMap, p.xy) * w.z;
}
`
const COMMON = `
  vec3 dn = normalize(cross(dFdx(vDetailWorld), dFdy(vDetailWorld)));
  vec3 dv = normalize(cameraPosition - vDetailWorld);
  vec3 dr = reflect(-dv, dn);
  float fres = pow(1.0 - clamp(abs(dot(dn, dv)), 0.0, 1.0), 3.0);
  float glint = max(dot(dr, normalize(vec3(0.4, 0.8, 0.3))), 0.0);
`
const GROUND = `{${COMMON}
  vec3 c = diffuseColor.rgb;
  vec3 p = vDetailWorld / 6.0;
  vec4 t = triDetail(p, dn), u = triDetail(p + 0.012, dn), wide = triDetail(p * 0.13, dn);
  float grass = smoothstep(0.0, 0.04, c.g - max(c.r, c.b));
  float earth = (1.0 - grass) * step(c.g, c.r) * step(c.b, c.g) * smoothstep(0.02, 0.07, c.r - c.b) * step(c.r, 0.6);
  float stone = (1.0 - grass) * (1.0 - earth) * (1.0 - smoothstep(0.02, 0.09, max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b))));
  float other = 1.0 - grass - earth - stone;
  float hi = max(c.r, max(c.g, c.b));
  stone *= step(0.06, hi) * (1.0 - 0.75 * smoothstep(0.3, 0.7, hi)); // paintwork stays smooth, black water stays glassy
  float tone = grass * ((t.r - 0.5) * 1.1 + (wide.a - 0.5) * 0.45) + earth * ((t.g - 0.5) * 0.95 + (t.b - 0.5) * 0.35)
    + stone * ((t.b - 0.5) * 0.4 + (wide.g - 0.5) * 0.25) + other * (t.g - 0.5) * 0.25;
  float bump = grass * (t.r - u.r) + earth * (t.g - u.g) + stone * (t.b - u.b) * 0.25 + other * (t.g - u.g) * 0.3;
  gl_FragColor.rgb *= clamp(1.0 + tone + bump * 1.8, 0.45, 1.6);
  float wet = smoothstep(0.52, 0.72, wide.a);
  gl_FragColor.rgb += vec3(0.45, 0.58, 0.75) * fres * (stone * 0.07 + earth * wet * 0.22) + pow(glint, 24.0) * earth * wet * 0.2;
}
`
const PAINT = `{${COMMON}
  vec4 t = triDetail(vDetailLocal / 0.9, dn);
  gl_FragColor.rgb *= 0.9 + 0.2 * t.b;
  vec3 sky = mix(vec3(0.02, 0.02, 0.03), vec3(0.45, 0.6, 0.85), smoothstep(-0.1, 0.55, dr.y));
  gl_FragColor.rgb += sky * (0.05 + 0.45 * fres) + vec3(1.0, 0.95, 0.85) * pow(glint, 28.0) * 0.55;
}
`

const done = new WeakSet()

export function texturize(root, isCar = false) {
  detail ||= makeDetail()
  root.traverse((o) => {
    if (!o.isMesh) return
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      // see-through things (shadows, smoke, markers) and already bump-mapped materials are left alone
      if (done.has(m) || m.transparent || m.normalMap || !(m.isMeshLambertMaterial || m.isMeshStandardMaterial || m.isMeshPhongMaterial || m.isMeshBasicMaterial)) continue
      done.add(m)
      m.onBeforeCompile = (shader) => {
        shader.uniforms.detailMap = { value: detail }
        shader.vertexShader = 'varying vec3 vDetailWorld;\nvarying vec3 vDetailLocal;\n' + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
          vec4 detailPos = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
          detailPos = instanceMatrix * detailPos;
          #endif
          vDetailWorld = (modelMatrix * detailPos).xyz;
          vDetailLocal = transformed * length(modelMatrix[0].xyz);`)
        const before = shader.fragmentShader.includes('#include <tonemapping_fragment>') ? '#include <tonemapping_fragment>' : '#include <fog_fragment>'
        shader.fragmentShader = HEAD + shader.fragmentShader.replace(before, (isCar ? PAINT : GROUND) + before)
      }
      m.customProgramCacheKey = () => (isCar ? 'detail-car' : 'detail-ground')
      m.needsUpdate = true
    }
  })
}
