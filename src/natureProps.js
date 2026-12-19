import * as THREE from '../lib/three.module.min.js'
import { GLTFLoader } from '../lib/GLTFLoader.min.js'
import { NATURE, NATURE_FILE } from './natureData.js'

// Loads assets/models/nature/autumn_pack.glb (made by tools/optimize-nature.py) and places
// copies of its trees, rocks and plants as InstancedMeshes: one draw call per kind of thing
// per chunk, however many there are. Leaves are alpha cut-out (never blended), the materials
// are plain Lambert like the rest of the game, and leaves, flowers and grass sway a little in a
// shader (switched off by Reduce motion).
//
// If the file cannot be loaded (offline, a typo) a stand-in pack of simple cones and balls is
// used, so a map always starts.

// how far each kind of material sways: amplitude in metres at full height, and the height that counts as "full"
const SWAY = {
  MapleTree_Leaves: [0.07, 7], BirchTree_Leaves: [0.07, 6], NormalTree_Leaves: [0.06, 5], PineTree_Leaves: [0.04, 6],
  Bush_Leaves: [0.04, 1], Flowers: [0.05, 0.6], Grass: [0.07, 0.5],
}

let packPromise = null

/** Loads the pack once. Resolves to { variants, uniforms, fallback }. */
export function loadNaturePack(url = NATURE_FILE) {
  packPromise ||= new Promise((resolve) => {
    new GLTFLoader().load(
      url,
      (gltf) => resolve(buildPack(gltf.scene)),
      undefined,
      (err) => {
        console.warn('Nature pack failed to load, using simple stand-ins:', err?.message || err)
        resolve(buildFallbackPack())
      },
    )
  })
  return packPromise
}

function shared() {
  return { uTime: { value: 0 }, uScale: { value: 1 } }
}

function leafMaterial(src, uniforms) {
  const m = new THREE.MeshLambertMaterial({
    map: src.map || null,
    color: src.color ? src.color.clone() : new THREE.Color(0xffffff),
    side: src.side,
    alphaTest: src.alphaTest > 0 ? 0.42 : 0, // a touch under the file's 0.5 so thin leaves survive mipmapping
  })
  if (m.map) { m.map.anisotropy = 2; m.map.colorSpace = THREE.SRGBColorSpace }
  const sway = SWAY[src.name]
  if (sway) {
    m.userData.sway = sway
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uniforms.uTime
      shader.uniforms.uScale = uniforms.uScale
      shader.uniforms.uAmp = { value: sway[0] }
      shader.uniforms.uSwayH = { value: sway[1] }
      shader.vertexShader = 'uniform float uTime;\nuniform float uScale;\nuniform float uAmp;\nuniform float uSwayH;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          float h = clamp(position.y / uSwayH, 0.0, 1.0);
          float s = uAmp * uScale * h * h;
          #ifdef USE_INSTANCING
            float ph = instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.47;
          #else
            float ph = 0.0;
          #endif
          transformed.x += sin(uTime * 1.25 + ph + position.y * 0.6) * s;
          transformed.z += cos(uTime * 1.05 + ph * 1.3 + position.y * 0.5) * s * 0.8;
        }`,
      )
    }
    m.customProgramCacheKey = () => 'nature-sway'
  }
  return m
}

function buildPack(root) {
  const uniforms = shared()
  const materials = new Map()
  const variants = new Map()
  root.updateMatrixWorld(true)
  for (const node of root.children) {
    const prims = []
    node.traverse((o) => {
      if (!o.isMesh) return
      let mat = materials.get(o.material)
      if (!mat) { mat = leafMaterial(o.material, uniforms); materials.set(o.material, mat) }
      prims.push({ geometry: o.geometry, material: mat, cutout: mat.alphaTest > 0 })
    })
    if (prims.length) variants.set(node.name, prims)
  }
  return { variants, uniforms, fallback: false }
}

// ----------------------------------------------------------- stand-in pack
function buildFallbackPack() {
  const uniforms = shared()
  const variants = new Map()
  const trunk = new THREE.MeshLambertMaterial({ color: 0x7a5a3c })
  const colours = { maple: 0xd9622b, birch: 0xe6c229, oak: 0x8aa04a, pine: 0x8c9a4a, bush: 0x8aa04a, flower: 0xe58fb3, grass: 0x8fae52, rock: 0x8d8a7a }
  for (const [id, n] of Object.entries(NATURE)) {
    const family = id.split('_')[0]
    const col = new THREE.MeshLambertMaterial({ color: colours[family] ?? colours[n.kind] ?? 0x8aa04a })
    const prims = []
    if (n.kind === 'tree' || n.kind === 'lite') {
      const th = n.height * 0.55
      const t = new THREE.CylinderGeometry(n.trunk * 0.7, n.trunk, th, 6); t.translate(0, th / 2, 0)
      const cone = family === 'pine'
      const c = cone ? new THREE.ConeGeometry(n.canopy, n.height * 0.8, 7) : new THREE.IcosahedronGeometry(n.canopy, 0)
      c.translate(0, cone ? n.height * 0.6 : th + n.canopy * 0.6, 0)
      prims.push({ geometry: t, material: trunk, cutout: false }, { geometry: c, material: col, cutout: true })
    } else if (n.kind === 'rock') {
      const g = new THREE.DodecahedronGeometry(Math.max(0.4, n.canopy), 0); g.translate(0, n.height * 0.4, 0)
      prims.push({ geometry: g, material: col, cutout: false })
    } else {
      const g = new THREE.ConeGeometry(Math.max(0.15, n.canopy * 0.6), Math.max(0.3, n.height), 5); g.translate(0, n.height / 2, 0)
      prims.push({ geometry: g, material: col, cutout: false })
    }
    variants.set(id, prims)
  }
  return { variants, uniforms, fallback: true }
}

// ---------------------------------------------------------------- placing
/**
 * Adds the placements to `parent`. placements: [{ id, x, y?, z, rotY, scale, tint? }].
 * chunk(p) names the chunk a placement belongs to (default one for everything): each chunk gets its
 * own InstancedMeshes, so the camera can skip the ones that are off screen. Returns { meshes, triangles }.
 */
export function placeNature(parent, pack, placements, { chunk = () => 'all' } = {}) {
  const groups = new Map()
  for (const p of placements) {
    if (!pack.variants.has(p.id)) continue
    const key = `${chunk(p)}|${p.id}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(p)
  }
  const dummy = new THREE.Object3D()
  const color = new THREE.Color()
  const meshes = []
  let triangles = 0
  for (const [key, list] of groups) {
    const id = key.split('|')[1]
    for (const prim of pack.variants.get(id)) {
      const mesh = new THREE.InstancedMesh(prim.geometry, prim.material, list.length)
      for (let i = 0; i < list.length; i++) {
        const p = list[i]
        dummy.position.set(p.x, p.y || 0, p.z)
        dummy.rotation.set(0, p.rotY || 0, 0)
        dummy.scale.setScalar(p.scale || 1)
        dummy.updateMatrix()
        mesh.setMatrixAt(i, dummy.matrix)
        if (prim.cutout && p.tint) mesh.setColorAt(i, color.setRGB(p.tint[0], p.tint[1], p.tint[2]))
      }
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      mesh.computeBoundingSphere() // so the camera can skip chunks that are off screen
      mesh.matrixAutoUpdate = false
      parent.add(mesh)
      meshes.push(mesh)
      const idx = prim.geometry.index
      triangles += ((idx ? idx.count : prim.geometry.attributes.position.count) / 3) * list.length
    }
  }
  return { meshes, triangles: Math.round(triangles) }
}

/** Call once a frame: moves the sway. `reduceMotion` freezes it. */
export function updateNature(pack, elapsed, reduceMotion) {
  pack.uniforms.uTime.value = elapsed
  pack.uniforms.uScale.value = reduceMotion ? 0 : 1
}
