// Soft shadows: one sun shadow that follows your car (Medium and High), plus cheap soft patches
// under cars and solid obstacles (every level).
import * as THREE from '../lib/three.module.min.js'

export const SHADOW_SIZE = { low: 0, medium: 1024, high: 2048 }
const REACH = 22 // metres from the car that real shadows cover

let soft = null
/** A black rounded patch that fades out towards its edges. */
function softTexture() {
  if (soft) return soft
  const n = 64, data = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const d = Math.hypot(Math.max(Math.abs((x + 0.5) / n * 2 - 1) - 0.45, 0), Math.max(Math.abs((y + 0.5) / n * 2 - 1) - 0.45, 0))
    const t = Math.min(1, d / 0.55)
    data[(y * n + x) * 4 + 3] = Math.round(255 * (1 - t * t * (3 - 2 * t)))
  }
  soft = new THREE.DataTexture(data, n, n)
  soft.magFilter = soft.minFilter = THREE.LinearFilter
  soft.needsUpdate = true
  return soft
}

const patchMaterial = (opacity) => new THREE.MeshBasicMaterial({ map: softTexture(), transparent: true, opacity, depthWrite: false })
const flatPlane = () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)

/** The contact patch under a car, and a simple invisible hull that casts its sun shadow. */
export function carShadow(vehicle) {
  const size = vehicle ? new THREE.Box3().setFromObject(vehicle).getSize(new THREE.Vector3()) : new THREE.Vector3()
  const w = size.x || 1.8, h = size.y || 1.2, l = size.z || 3.2
  const patch = new THREE.Mesh(flatPlane(), patchMaterial(0.65))
  patch.scale.set(w * 1.8, 1, l * 1.4)
  patch.position.y = 0.065 // above the Mud Pit's puddles (0.05)
  // the painted shell casts the sun shadow; a simple hull stands in only for cars without one
  let painted = false
  vehicle?.traverse((o) => { if (o.isMesh && o.material.userData?.paint) o.castShadow = painted = true })
  if (painted) return [patch]
  const side = new THREE.Shape([[-0.5, 0.2], [-0.5, 0.65], [-0.25, 1], [0.1, 1], [0.27, 0.65], [0.5, 0.5], [0.5, 0.2]]
    .map(([z, y]) => new THREE.Vector2(z * l, y * h)))
  const geometry = new THREE.ExtrudeGeometry(side, { depth: w * 0.9, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(w * 0.45, 0, 0)
  const hull = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }))
  hull.castShadow = true
  return [patch, hull]
}

/** One draw call of soft patches under every obstacle, nudged away from the sun. */
export function obstacleShadows(colliders, towardSun, heightAt) {
  const mesh = new THREE.InstancedMesh(flatPlane(), patchMaterial(0.4), colliders.length)
  const at = new THREE.Object3D()
  const lean = Math.min(1.6, 0.9 / Math.max(towardSun.y, 0.1)) // longer when the sun is low
  colliders.forEach((c, i) => {
    const x = c.x - towardSun.x * lean, z = c.z - towardSun.z * lean
    at.position.set(x, (heightAt?.(x, z) || 0) + 0.06, z)
    if (c.radius) at.scale.set(c.radius * 3.6, 1, c.radius * 3.6)
    else at.scale.set(c.hx * 2 + 2, 1, c.hz * 2 + 2)
    at.updateMatrix()
    mesh.setMatrixAt(i, at.matrix)
  })
  mesh.computeBoundingSphere()
  return mesh
}

export function sunShadows(sun, scene) {
  const toward = sun.position.clone().sub(sun.target.position).normalize()
  scene.add(sun.target)
  Object.assign(sun.shadow.camera, { left: -REACH, right: REACH, top: REACH, bottom: -REACH, near: 1, far: 140 })
  sun.shadow.camera.updateProjectionMatrix()
  Object.assign(sun.shadow, { radius: 4, bias: -0.0005, normalBias: 0.04 })
  const right = new THREE.Vector3(0, 1, 0).cross(toward).normalize()
  const up = toward.clone().cross(right)
  const at = new THREE.Vector3()
  return {
    toward,
    level(name) {
      const size = SHADOW_SIZE[name]
      sun.castShadow = size > 0
      if (!size || sun.shadow.mapSize.x === size) return
      sun.shadow.mapSize.set(size, size)
      sun.shadow.map?.dispose()
      sun.shadow.map = null
    },
    /** Keeps the shadowed square on the car, moving in whole shadow pixels so edges don't shimmer. */
    follow(p) {
      const texel = 2 * REACH / sun.shadow.mapSize.x
      const snap = (v) => Math.round(v / texel) * texel
      at.copy(right).multiplyScalar(snap(p.dot(right))).addScaledVector(up, snap(p.dot(up))).addScaledVector(toward, p.dot(toward))
      sun.target.position.copy(at)
      sun.position.copy(at).addScaledVector(toward, 70)
    }
  }
}
