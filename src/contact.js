// Car against car. Bodies are long, so contact is judged along their length, not between centres.
const SPOTS = [-1.2, 0, 1.2], REACH = 1.9 // three circles of radius 0.95 down each car
export const TAKEDOWN_SPEED = 29 // only boost or nitro gets a car this fast

/** Where two cars touch: nx, nz point from b to a. null when they don't, or one is jumping over. */
export function touch(a, b, dt = 1 / 60, reach = REACH) {
  if (Math.abs(a.position.y - b.position.y) > 1.4) return null
  let hit = null
  for (const back of [0, dt / 2]) for (const i of SPOTS) for (const j of SPOTS) { // half a frame ago too, so fast cars can't pass through
    const dx = a.position.x + Math.sin(a.heading) * i - a.velocity.x * back - (b.position.x + Math.sin(b.heading) * j - b.velocity.x * back)
    const dz = a.position.z + Math.cos(a.heading) * i - a.velocity.z * back - (b.position.z + Math.cos(b.heading) * j - b.velocity.z * back)
    const d = Math.hypot(dx, dz)
    if (d < reach && (!hit || reach - d > hit.depth)) hit = { nx: d ? dx / d : 1, nz: d ? dz / d : 0, depth: reach - d }
  }
  return hit
}

/** Close enough to tag: touching, with a little grace because the bump has already pushed the cars apart. */
export const tags = (a, b) => !!touch(a, b, 1 / 60, REACH + 0.35)

/** Who is wrecked by this hit: 'a', 'b', 'both' or null for a plain bump. */
export function judge(a, b, { nx, nz }) {
  const closing = -((a.velocity.x - b.velocity.x) * nx + (a.velocity.z - b.velocity.z) * nz)
  const speed = (c) => Math.hypot(c.velocity.x, c.velocity.z)
  const sideOn = (c) => Math.abs(nx * Math.cos(c.heading) - nz * Math.sin(c.heading)) > 0.75
  // takedown: clearly faster, and either on nitro or into the other car's flank
  const beats = (fast, slow, victim) => fast - slow >= 5 && closing >= 4 && (fast >= TAKEDOWN_SPEED || (sideOn(victim) && closing >= 9))
  if (beats(speed(a), speed(b), b)) return 'b'
  if (beats(speed(b), speed(a), a)) return 'a'
  return closing >= 20 ? 'both' : null
}
