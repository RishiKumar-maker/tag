// Each map's contrast settings. Light colours and sun direction stay in the map files.
// fill / sun: light strength. world: brightness of everything that isn't a car, so cars stand out.
export const LOOK = {
  grove: { fill: 0.9, sun: 4.5, exposure: 1, world: 0.65 },
  arena: { fill: 0.8, sun: 2.5, exposure: 1, world: 0.5 },
  harbor: { fill: 0.85, sun: 4.25, exposure: 1, world: 0.6 },
  stadium: { fill: 1.2, sun: 1.3, exposure: 1, world: 0.4 },
  speedway: { fill: 0.85, sun: 2.1, exposure: 1, world: 0.5 },
  forest: { fill: 1.3, sun: 1.2, exposure: 1, world: 0.8 },
  touge: { fill: 0.85, sun: 2.5, exposure: 1, world: 0.75 },
  mudpit: { fill: 1.0, sun: 1.9, exposure: 1, world: 0.8 }
}

export function lightWith(scene, look) {
  let sun = null
  scene.traverse((o) => {
    if (o.isHemisphereLight) o.intensity = look.fill
    else if (o.isDirectionalLight) { o.intensity = look.sun; sun = o }
  })
  return sun
}

/** Darkens world materials in the shader, after their colour has been read, so the surface textures
 * (which are picked by colour) don't change. Skips cars, anything glowing or see-through, and skies. */
export function dimWorld(node, cars, k, done) {
  if (node === cars) return
  if (node.isMesh) node.receiveShadow = true
  if (node.isMesh) for (const m of [node.material].flat()) {
    if (done.has(m) || m.transparent || m.fog === false || m.toneMapped === false || m.emissive?.getHex()) continue
    done.add(m)
    const previous = m.onBeforeCompile, key = m.customProgramCacheKey()
    m.onBeforeCompile = (shader, renderer) => {
      previous.call(m, shader, renderer)
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `outgoingLight *= ${k.toFixed(3)};\n#include <opaque_fragment>`)
    }
    m.customProgramCacheKey = () => `${key}|world${k}`
    m.needsUpdate = true
  }
  for (const child of node.children) dimWorld(child, cars, k, done)
}
