// Build original alpine relief from intersecting ridges, rock folds and meltwater erosion.
// The runtime adds local, route-specific snow, paths and crevasses to the shared massif.
import { writeFileSync, mkdirSync } from 'node:fs'
import { GRID as N, CELL, WEST, BEHIND, noise, randomSource, smooth } from '../src/scene/noise.ts'

const rng = randomSource(884886)
const h = new Float32Array(N * N)
// position, elevation, flank steepness, azimuth and ridge asymmetry
const peaks = [
  [-255, 940, 319, 1.18, -0.56, 0.68], [-200, 1100, 358, 1.05, -0.7, 0.73],
  [349, 845, 290, 1.15, 0.7, 0.68], [-382, 640, 215, 1.18, 0.45, 0.7],
  [-550, 498, 240, 1.1, -0.51, 0.56], [430, 398, 176, 1.14, -0.35, 0.72],
  [773, 813, 375, 0.93, -0.56, 0.81], [-807, 422, 399, 1.02, -1.11, 0.68],
  [841, 37, 311, 0.82, 0.5, 0.75], [-605, -109, 260, 0.98, -0.4, 0.66],
  [470, -445, 147, 0.84, -0.9, 0.59], [-520, -670, 230, 1.02, 0.7, 0.59],
  [-140, -1040, 298, 0.84, 0.4, 0.79], [300, -1010, 281, 0.8, 0.9, 0.63],
  [-1157, 852, 450, 0.85, 0.5, 0.72], [1175, 550, 418, 0.9, 0.23, 0.82],
  [-787, 1298, 468, 0.9, -0.8, 0.58], [690, 1510, 480, 0.92, 0.2, 0.65],
]
for (let i = 0; i < 42; i++) {
  const a = i * 2.4, d = 1290 + rng() * 690
  peaks.push([Math.sin(a) * d, 460 + Math.cos(a) * d, 240 + rng() * 250, 0.66 + rng() * 0.52, rng() * 3, 0.6 + rng() * 0.35])
}
const ridges = peaks.map(([x, z, y, slope, angle, k]) => ({ x, z, y, slope, cos: Math.cos(angle), sin: Math.sin(angle), k }))
function height(x: number, z: number) {
  const near = smooth(0, 255, Math.hypot(x - 56, z - 960))
  let ax = x + (noise(x * 0.004, z * 0.003) * 54 + noise(x * 0.012, z * 0.012) * 15) * near
  let az = z + (noise(x * 0.003 + 11, z * 0.003) * 51 + noise(x / 90 + 14, z / 120) * 22) * near
  const fold = noise(x / 38, z / 51) * 5 + noise(x / 18, z / 21) * 2
  ax += fold; az += fold * 0.56
  const u0 = ax - 56, v0 = az - 960
  const ridge = Math.abs(u0 + .25 * v0)
  const shoulder = Math.max(.83 * ridge + .33 * Math.abs(v0), .64 * Math.abs(u0 - .27 * v0) - .85 * v0, .91 * v0 + .34 * ridge)
  let y = 528 - shoulder - 0.055 * u0
  for (const r of ridges) {
    const dx = ax - r.x, dz = az - r.z
    if (r.y - 0.24 * (Math.abs(dx) + Math.abs(dz)) < y - 100) continue
    const u = dx * r.cos + dz * r.sin
    const v = dz * r.cos - dx * r.sin
    const fall = Math.max(Math.abs(u) * r.k + v * 0.18, -v * 0.89 + u * 0.15, v * 1.18 - u * 0.22)
    y = Math.max(y, r.y - fall * r.slope)
  }
  const broad = noise(ax * 0.006, az * 0.005) * 35
  let flakes = 0
  const twist = noise(x / 200, z / 175) * 25
  for (let scale = 105, amp = 40, i = 0; i < 6; ++i, scale *= 0.51, amp *= 0.52) {
    const n = noise((ax + twist + az * (i % 2 ? -0.32 : 0.18)) / scale, (az - 0.29 * ax) / (1.47 * scale))
    flakes += amp * (0.34 - Math.abs(n))
  }
  const mountain = y + (broad * .8 + flakes * 1.24) * (0.19 + 0.81 * near)
  const valley = 15 + z * 0.068 + noise(ax / 130, az / 160) * 23 + flakes * 0.38
  return Math.max(mountain, valley)
}
for (let j = 0; j < N; j++) {
  for (let i = 0; i < N; i++) h[i + j * N] = height(WEST + i * CELL, BEHIND + j * CELL)
}

// A particle carries sediment downslope. Inertia joins the small rills into gullies.
function erode() {
  let x = rng() * (N - 6) + 3, y = rng() * (N - 6) + 3
  let vx = 0, vy = 0, water = 1, load = 0, speed = 1
  for (let i = 0; i < 95; ++i) {
    const xx = Math.floor(x), yy = Math.floor(y)
    const p = yy * N + xx
    const dx = x - xx, dy = y - yy
    const a = h[p], b = h[p + 1], c = h[p + N], d = h[p + N + 1]
    const gx = (b - a) * (1 - dy) + (d - c) * dy
    const gy = (c - a) * (1 - dx) + (d - b) * dx
    const ground = (a * (1 - dx) + b * dx) * (1 - dy) + (c * (1 - dx) + d * dx) * dy
    vx = 0.49 * vx - 0.51 * gx
    vy = 0.49 * vy - 0.51 * gy
    const mag = Math.sqrt(vx * vx + vy * vy)
    if (mag < 0.0001) break
    vx /= mag; vy /= mag
    x += vx; y += vy
    if (x <= 2 || y <= 2 || x >= N - 3 || y >= N - 3) break
    const tx = Math.floor(x), ty = Math.floor(y), q = ty * N + tx, u = x - tx, v = y - ty
    const next = (h[q] * (1 - u) + h[q + 1] * u) * (1 - v) + (h[q + N] * (1 - u) + h[q + N + 1] * u) * v
    const dh = next - ground
    const capacity = Math.max(0.02, -dh) * speed * water * 1.32
    const delta = dh > 0 ? Math.min(load, dh) : load > capacity
      ? (load - capacity) * 0.28 : -Math.min((capacity - load) * 0.15, -dh * 0.58)
    load -= delta
    h[p] += delta * (1 - dx) * (1 - dy)
    h[p + 1] += delta * dx * (1 - dy)
    h[p + N] += delta * (1 - dx) * dy
    h[p + N + 1] += delta * dx * dy
    water *= 0.969
    speed = Math.min(3.5, Math.sqrt(Math.max(0.18, speed * speed - dh * 0.27)))
  }
}
for (let i = 0; i < 198000; i++) erode()
const elevation = new Uint16Array(N * N)
for (let i = 0; i < h.length; ++i) elevation[i] = Math.round((h[i] + 512) * 32)
mkdirSync('public/art', { recursive: true })
writeFileSync('public/art/massif.bin', elevation)
console.log('Wrote', N, 'x', N, 'height samples,', elevation.byteLength, 'bytes')
