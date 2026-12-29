// Deterministic surface noise. Simulation RNG never depends on render order.
export function randomSource(seed: number) {
  let value = seed | 0
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) | 0
    return (value >>> 0) / 4294967296
  }
}
export const mix = (a: number, b: number, f: number) => a + (b - a) * f
export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
function lattice(x: number, z: number) {
  let k = Math.imul(x, 0x6c8e9cf5) ^ Math.imul(z, 0x2d936fd5)
  k = Math.imul(k ^ (k >>> 15), 0x45d9f3b)
  k = Math.imul(k ^ (k >>> 14), 0x45d9f3b)
  return (k ^ (k >>> 16)) / 2147483648
}
export function noise(x: number, z: number) {
  const u = Math.floor(x), v = Math.floor(z)
  let t = x - u, f = z - v
  t = t * t * (3 - 2 * t)
  f = f * f * (3 - 2 * f)
  const a = mix(lattice(u, v), lattice(u + 1, v), t)
  const b = mix(lattice(u, v + 1), lattice(u + 1, v + 1), t)
  return mix(a, b, f)
}
export function curve(points: readonly number[], t: number) {
  const end = points.length - 1
  const x = Math.max(0, Math.min(t, 1)) * end
  const i = Math.floor(x)
  const a = points[Math.max(0, i - 1)], b = points[i], c = points[Math.min(end, i + 1)], d = points[Math.min(end, i + 2)]
  const w = x - i
  return b + 0.5 * w * ((c - a) + w * ((2 * a - 5 * b + 4 * c - d) + w * (3 * (b - c) + d - a)))
}
export const GRID = 1025
export const CELL = 3.5
export const WEST = -1792
export const BEHIND = -1280
