// Build original alpine relief from intersecting ridges, rock folds and meltwater erosion.
// The runtime adds local, route-specific snow, paths and crevasses to the shared massif.
import { writeFileSync, mkdirSync } from 'node:fs'
import { GRID as N, noise, randomSource, smooth } from '../src/scene/noise.ts'

// Authored at half scale. The runtime doubles every axis.
const CELL = 3.5, WEST = -1792, BEHIND = -1280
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

// ---- Second pass at twice the resolution: strata ledges, ribs, rills, then where snow would lie. ----
const M = 2048, step = (N - 1) * CELL / M
const at = (g: Float32Array, n: number, x: number, y: number) => {
  const u = Math.min(n - 1.001, Math.max(0, x)), v = Math.min(n - 1.001, Math.max(0, y)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, p = j * n + i
  return (g[p] * (1 - a) + g[p + 1] * a) * (1 - b) + (g[p + n] * (1 - a) + g[p + n + 1] * a) * b
}
function blur(g: Float32Array, n: number, r: number): Float32Array {
  // Three box passes approximate a gaussian.
  let from = g, to: Float32Array = new Float32Array(g.length)
  for (let pass = 0; pass < 6; pass++) {
    const along = pass % 2 ? n : 1, across = pass % 2 ? 1 : n
    for (let k = 0; k < n; k++) {
      let sum = 0
      const o = k * across, get = (i: number) => from[o + Math.min(n - 1, Math.max(0, i)) * along]
      for (let i = -r; i <= r; i++) sum += get(i)
      for (let i = 0; i < n; i++) { to[o + i * along] = sum / (2 * r + 1); sum += get(i + r + 1) - get(i - r) }
    }
    const spare = pass ? from : new Float32Array(g.length)
    from = to; to = spare
  }
  return from
}
let fine: Float32Array = new Float32Array(M * M)
for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) fine[j * M + i] = at(h, N, i * step / CELL, j * step / CELL)
{
  const calm = blur(fine, M, 5), out = new Float32Array(M * M)
  const ridged = (x: number, y: number) => 1 - Math.abs(noise(x, y)) * 2
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const p = j * M + i, x = i * step, z = j * step
    const gx = (at(calm, M, i + 2, j) - at(calm, M, i - 2, j)) / (4 * step), gz = (at(calm, M, i, j + 2) - at(calm, M, i, j - 2)) / (4 * step)
    const slope = Math.hypot(gx, gz), steep = smooth(.42, .95, slope)
    let y = fine[p]
    // Beds dip gently north, as on the real mountain, and weather into steps.
    const warp = noise(x / 90, z / 90) * 9 + noise(x / 31, z / 31) * 3.4
    const bed = (y + .16 * x - .10 * z + warp) / 19, f = bed - Math.floor(bed)
    y += steep * (smooth(.30, .86, f) - f) * 9.5
    const bed2 = (y + .11 * x + warp * .5) / 6.1, f2 = bed2 - Math.floor(bed2)
    y += steep * (smooth(.35, .8, f2) - f2) * 2.5
    // Ribs and buttresses at three scales. The rills below join them into couloirs.
    y += steep * ((ridged(x / 44 + noise(z / 70, 3), z / 44) - .5) * 9 + (ridged(x / 19 + 7, z / 19) - .5) * 4.2 + (ridged(x / 8.3, z / 8.3 + 4) - .5) * 1.7)
    out[p] = y
  }
  fine = out
}
// Meltwater again, now fine enough to cut couloirs between the ribs.
function rill() {
  let x = rng() * (M - 8) + 4, y = rng() * (M - 8) + 4, vx = 0, vy = 0, water = 1, load = 0, speed = 1
  for (let i = 0; i < 110; i++) {
    const xx = Math.floor(x), yy = Math.floor(y), p = yy * M + xx, dx = x - xx, dy = y - yy
    const a = fine[p], b = fine[p + 1], c = fine[p + M], d = fine[p + M + 1]
    const gx = (b - a) * (1 - dy) + (d - c) * dy, gy = (c - a) * (1 - dx) + (d - b) * dx
    const ground = (a * (1 - dx) + b * dx) * (1 - dy) + (c * (1 - dx) + d * dx) * dy
    vx = .32 * vx - .68 * gx; vy = .32 * vy - .68 * gy
    const mag = Math.hypot(vx, vy); if (mag < 1e-4) break
    vx /= mag; vy /= mag; x += vx; y += vy
    if (x <= 3 || y <= 3 || x >= M - 4 || y >= M - 4) break
    const dh = at(fine, M, x, y) - ground, capacity = Math.max(.01, -dh) * speed * water * 1.7
    const delta = dh > 0 ? Math.min(load, dh) : load > capacity ? (load - capacity) * .22 : -Math.min((capacity - load) * .11, -dh * .45)
    load -= delta
    fine[p] += delta * (1 - dx) * (1 - dy); fine[p + 1] += delta * dx * (1 - dy); fine[p + M] += delta * (1 - dx) * dy; fine[p + M + 1] += delta * dx * dy
    water *= .972; speed = Math.min(3, Math.sqrt(Math.max(.2, speed * speed - dh * .3)))
  }
}
for (let i = 0; i < 700000; i++) rill()

const wide = blur(fine, M, 14), mid = blur(fine, M, 4), broad = blur(fine, M, 44)
const pixels = new Uint8Array(M * M * 4)
for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
  const p = j * M + i, x = i * step, z = j * step
  const gx = (at(fine, M, i + 1, j) - at(fine, M, i - 1, j)) / (2 * step), gz = (at(fine, M, i, j + 1) - at(fine, M, i, j - 1)) / (2 * step)
  const sx = (at(mid, M, i + 2, j) - at(mid, M, i - 2, j)) / (4 * step), sz = (at(mid, M, i, j + 2) - at(mid, M, i, j - 2)) / (4 * step)
  const mag = Math.hypot(gx, gz, 1), up = .55 / mag + .45 / Math.hypot(sx, sz, 1)
  const hollow = Math.max(-1, Math.min(1, (mid[p] - fine[p]) / 1.3)), basin = Math.max(-1, Math.min(1, (wide[p] - fine[p]) / 9))
  // Snow keeps to benches and couloirs. Prevailing wind from the west strips windward ribs.
  const wind = Math.max(-.12, Math.min(.12, -sx * .12))
  const snow = up + .15 * hollow + .11 * basin + wind + .05 * noise(x / 60, z / 60) + .035 * noise(x / 11, z / 11) + .05 * smooth(120, 420, fine[p])
  const open = 1 - Math.max(0, hollow) * .30 - Math.max(0, basin) * .38 - Math.max(0, Math.min(1, (broad[p] - fine[p]) / 46)) * .3
  pixels[p * 4] = 127.5 - gx / mag * 127; pixels[p * 4 + 1] = 127.5 + gz / mag * 127
  pixels[p * 4 + 2] = 255 * smooth(.56, .80, snow); pixels[p * 4 + 3] = 255 * Math.max(.1, Math.min(1, open))
}
const soft = blur(fine, M, 1)
const elevation = new Uint16Array(N * N)
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) elevation[j * N + i] = Math.round((at(soft, M, i * CELL / step, j * CELL / step) + 512) * 32)
mkdirSync('public/art', { recursive: true })
writeFileSync('public/art/massif.bin', elevation)
writeFileSync(process.env.RELIEF_RAW ?? 'dist-relief.rgba', pixels)
console.log('Wrote', N, 'x', N, 'height samples and a', M, 'px surface map')
