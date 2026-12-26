// Speedway geometry and lap counting, in metres. No three.js, so it runs in Node too.
export const CELL = 14
export let EDGE = 10 // road width, centreline-to-barrier
export let LAPS = 3 // race length
const V = [[42,170,35],[260,170,35],[260,0,35],[190,0,21],[190,90,21],[130,90,21],[130,30,21],[0,30,21],[0,90,21],[42,90,21]].map(([x,z,r]) => [x-130, z-85, r])
const unit = (a, b) => { const d = Math.hypot(b[0]-a[0], b[1]-a[1]); return [(b[0]-a[0])/d, (b[1]-a[1])/d] }
export const corners = V.map((p, i) => {
  const r = p[2], u = unit(p, V.at(i-1)), v = unit(p, V[(i+1)%V.length])
  return { r, x: p[0], z: p[1], s: [p[0]+u[0]*r, p[1]+u[1]*r], e: [p[0]+v[0]*r, p[1]+v[1]*r], c: [p[0]+(u[0]+v[0])*r, p[1]+(u[1]+v[1])*r] }
})
export const straights = corners.map((k, i) => [k.e, corners[(i+1)%corners.length].s])
const pts = []
corners.forEach((k, i) => {
  const a = Math.atan2(k.s[1]-k.c[1], k.s[0]-k.c[0])
  let d = Math.atan2(k.e[1]-k.c[1], k.e[0]-k.c[0]) - a
  d = Math.atan2(Math.sin(d), Math.cos(d))
  for (let j = 0, n = Math.ceil(Math.abs(d)*k.r/1.5); j < n; j++) pts.push([k.c[0]+Math.cos(a+d*j/n)*k.r, k.c[1]+Math.sin(a+d*j/n)*k.r])
  const [p, q] = straights[i]
  for (let j = 0, n = Math.ceil(Math.hypot(q[0]-p[0], q[1]-p[1])/1.5); j < n; j++) pts.push([p[0]+(q[0]-p[0])*j/n, p[1]+(q[1]-p[1])*j/n])
})
export const START = [-10, 85]
const dist = (p) => Math.hypot(p[0]-START[0], p[1]-START[1])
// the forest track: a flowing curve through these points
const F = [[-60,80],[40,80],[95,62],[115,15],[90,-27],[106,-68],[75,-90],[22,-58],[-28,-86],[-90,-80],[-118,-40],[-95,-4],[-118,34],[-105,72]]
function spline(F) {
  return F.flatMap((p1, i) => {
  const [p0, p2, p3] = [-1, 1, 2].map((k) => F[(i+k+F.length)%F.length])
  const n = Math.ceil(Math.hypot(p2[0]-p1[0], p2[1]-p1[1])/1.5)
  return Array.from({ length: n }, (_, j) => { const t = j/n; return [0, 1].map((a) => 0.5*(2*p1[a] + (p2[a]-p0[a])*t + (2*p0[a]-5*p1[a]+4*p2[a]-p3[a])*t*t + (3*p1[a]-p0[a]-3*p2[a]+p3[a])*t*t*t)) })
})
}
const curve = spline(F)

export let samples
export let N
function load(line, start) {
  const gap = (p) => Math.hypot(p[0]-start[0], p[1]-start[1])
  const first = line.reduce((best, p, i) => gap(p) < gap(line[best]) ? i : best, 0)
  const order = [...line.slice(first), ...line.slice(0, first)]
  samples = order.map((p, i) => { const t = unit(p, order[(i+1)%order.length]); return { x: p[0], z: p[1], tx: t[0], tz: t[1] } })
  N = samples.length
}
// Mountain Pass, traced from a world map: [x, z] in picture pixels
const MAP = [[640,650],[560,648],[505,633],[494,598],[520,560],[556,522],[543,486],[510,430],[503,385],[530,367],[556,385],[586,427],[628,429],[664,418],[706,440],[722,424],[668,376],[660,354],[686,348],[724,396],[743,381],[698,327],[710,303],[734,308],[766,368],[812,416],[862,431],[938,438],[966,480],[954,520],[910,528],[852,516],[812,473],[788,472],[783,500],[834,548],[850,580],[796,640],[797,672],[830,678],[882,647],[907,662],[894,695],[818,706],[800,726],[816,750],[797,768],[766,756],[738,712],[750,655],[775,620],[772,595],[742,590],[708,566],[690,582],[728,628],[712,690],[690,708],[668,668]]
const touge = spline(MAP.map(([x, y]) => [(x - 730)*0.65, (y - 540)*0.65]))
/** What the Mountain Pass is paved with at sample i. */
const STRETCHES = [[0.13, 'asphalt'], [0.25, 'soil'], [0.45, 'asphalt'], [0.57, 'mud'], [0.7, 'asphalt'], [0.8, 'soil'], [0.88, 'mud'], [1, 'asphalt']]
export const sectionAt = (i) => STRETCHES.find(([to]) => i / N < to)?.[1] || 'asphalt'
export function useTrack(id) {
  const hard = id === 'touge'
  EDGE = hard ? 6.5 : 10
  LAPS = hard ? 2 : 3
  if (hard) load(touge, [-78, 70])
  else if (id === 'forest') load(curve, [-20, 82])
  else load(pts, START)
}
useTrack('speedway')

export function nearest(x, z) {
  let i = 0, best = Infinity
  for (let j = 0; j < N; j++) { const d = (samples[j].x-x)**2 + (samples[j].z-z)**2; if (d < best) { best = d; i = j } }
  return { i, d: Math.sqrt(best) }
}

/** Keeps a car between the barriers. */
export function constrain(pos, vel, radius, onImpact) {
  const p = samples[nearest(pos.x, pos.z).i]
  const side = (pos.x-p.x)*-p.tz + (pos.z-p.z)*p.tx
  const over = Math.abs(side) - (EDGE - 0.6 - radius)
  if (over <= 0) return
  const nx = -p.tz*Math.sign(side), nz = p.tx*Math.sign(side)
  pos.x -= nx*over; pos.z -= nz*over
  const out = vel.x*nx + vel.z*nz
  if (out > 0) { vel.x -= nx*out*1.3; vel.z -= nz*out*1.3; onImpact?.(out) }
}

/** Distance driven in samples (negative on the grid). Reversing takes it away again. */
export function advance(state, x, z) {
  const i = nearest(x, z).i
  if (!state) return { i, total: i > N/2 ? i - N : i }
  let d = i - state.i
  if (d > N/2) d -= N
  if (d < -N/2) d += N
  state.total += d; state.i = i
  return state
}
