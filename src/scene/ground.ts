import { Vector3 } from 'three'
import { BEHIND, CELL, GRID, WEST, curve, mix, noise, smooth } from './noise.ts'
import { CAMPS, CROSSINGS, LENGTH, clamp, type Route } from '../../shared/route.ts'

export const DEPTH = 1920
const LINES: Record<Route, readonly number[]> = {
  north: [0, 6, -15, -52, -60, -95, -109, -75, -58, -102, -134, -105, -76, -24, -3, 21, 56],
  south: [164, 169, 166, 225, 190, 145, 142, 180, 210, 177, 146, 162, 104, 119, 94, 66, 56],
  free: [-104, -83, -64, 15, 39, 70, 20, -17, -26, 30, 90, 64, 51, 31, 50, 71, 56],
}
const heights: Record<Route, readonly number[]> = {
  north: [12, 15, 25, 36, 51, 63, 79, 102, 126, 162, 194, 236, 284, 335, 389, 455, 528],
  south: [15, 18, 28, 40, 50, 72, 91, 106, 135, 160, 183, 226, 267, 330, 391, 461, 528],
  free: [4, 7, 19, 36, 42, 59, 74, 100, 121, 150, 187, 229, 292, 352, 418, 472, 528],
}

export class Ground {
  map: Uint16Array
  route: Route
  constructor(map: Uint16Array, route: Route) {
    if (map.length !== GRID * GRID) throw Error('地形数据长度错误')
    this.map = map
    this.route = route
  }
  q(s: number) { return s * DEPTH / LENGTH[this.route] }
  axis(q: number) {
    if(this.route!=='free') for(const t of CROSSINGS[this.route]){
      const d = q - t*DEPTH
      if(Math.abs(d)<9.4) return mix(2*curve(LINES[this.route],t-9.4/DEPTH),2*curve(LINES[this.route],t+9.4/DEPTH),d/18.8+.5)
    }
    return 2 * curve(LINES[this.route], q / DEPTH)
  }
  grade(q: number) {
    // Each high camp sits on a bench cut into the slope.
    let at = q
    for (const camp of CAMPS[this.route]) {
      const c = camp.at * DEPTH, d = q - c
      if (Math.abs(d) < 34) at = c + d * mix(.2, 1, smooth(5, 34, Math.abs(d)))
    }
    return 2 * curve(heights[this.route], at / DEPTH)
  }
  relief(x: number, q: number) {
    const u = clamp((x - WEST) / CELL, 0, GRID - 1.001)
    const v = clamp((q - BEHIND) / CELL, 0, GRID - 1.001)
    const xi = Math.floor(u), yi = Math.floor(v), w = u - xi
    const i = xi + GRID * yi, h = this.map
    return mix(mix(h[i], h[i + 1], w), mix(h[i + GRID], h[i + GRID + 1], w), v - yi) / 16 - 1024
  }
  gap(q: number) {
    for (const t of CROSSINGS[this.route]) {
      const d = Math.abs(q - t * DEPTH)
      if (d < 9) return 1 - smooth(6.5, 7.6, d)
    }
    return 0
  }
  terrain(x: number, q: number, bridge = false): number {
    const lateral = x - this.axis(q)
    if (bridge && this.route !== 'free' && Math.abs(lateral)<2.1) {
      for (const t of CROSSINGS[this.route]) {
        const d = q - t * DEPTH
        if(Math.abs(d) <= 9.4) {
          const left = t*DEPTH-9.4, right=t*DEPTH+9.4, a = d/18.8+.5
          return mix(this.terrain(this.axis(left),left), this.terrain(this.axis(right),right),a) - .19*Math.sin(Math.PI*a)
        }
      }
    }
    const d = Math.hypot(lateral, Math.max(0, -q - 23, q - DEPTH - 2))
    const raw = this.relief(x, q)
    if (d >= 190) return raw
    const t = clamp(q / DEPTH, 0, 1)
    const lift = smooth(10, 76, q)
    const corridor = this.route === 'free' ? 29 : 6
    const peak = smooth(0.88, 1, t)
    const broad = smooth(corridor + 4, 165 - 70 * peak + 12 * noise(q / 40, 1), d)
    const close = smooth(1.4, corridor + 7, d)
    const swell = 0.24 * noise(x * 0.18, q * 0.22) + 0.08 * noise(x * 0.62, q * 0.52)
    const knolls = noise(x / 16, q / 20) * 3.4 + noise(x / 7.7, q / 10) * 1.15
    const roll = 0.48 * Math.sin(q / 5) + 0.19 * noise(q / 5, 4)
    let y = this.grade(q) + (0.1 + 0.9 * lift) * (roll + close * knolls * (1 - 0.75 * peak)) + swell * (0.28 + 0.72 * close)
    y += close * (0.4 + 0.7 * lift) * noise(q / 25, lateral / 22)
    // A corniced crest: rounded shoulder on the sunny side, steeper drop to the west.
    const off = Math.max(0, Math.abs(lateral) - 2.2), fall = off * off / (off + 5)
    y -= peak * (fall * (lateral < 0 ? 1.02 : 0.74) - .5 * noise(q / 9, lateral / 7) * Math.min(1, off))
    if (q > DEPTH - 6) y -= Math.max(0, q - DEPTH - 1) * 1.1
    if (q < -6) y += (q + 6) * 0.12
    y = mix(y, raw, broad)
    // Ribs and gullies: the slopes beside the trail are broken rock, never smooth domes.
    const ribs = smooth(15, 44, d) * (1 - smooth(140, 190, d)) * smooth(.36, .56, t) * (1 - .8 * smooth(.93, 1, t))
    if (ribs > 0) {
      const warp = 9 * noise(q / 47, x / 53), a = 1 - Math.abs(noise((x + warp) / 31, q / 44)) * 2, b = 1 - Math.abs(noise((x - warp) / 13, q / 17 + 5)) * 2
      y += ribs * (7.5 * a * a * Math.sign(a) + 2.6 * b)
    }
    const gap = this.gap(q)
    if (gap > 0 && !bridge && this.route !== 'free') {
      const span = 1 - smooth(13, 33, d)
      y -= (9.2 + 3 * noise(x / 3, q / 2.8)) * gap * span
    }
    return y
  }
  /** How much direct sun reaches a point, marching the ridge line toward the sun. */
  exposure(x: number, q: number, sun: Vector3) {
    const flat = Math.hypot(sun.x, sun.z), y = this.terrain(x, q) + 1.2
    let top = -1
    for (const range of [14, 34, 70, 140, 260, 440, 800, 1400]) {
      const u = x + sun.x / flat * range, v = q - sun.z / flat * range
      top = Math.max(top, ((range < 90 ? this.terrain(u, v) : this.relief(u, v)) - y) / range)
    }
    return 1 - smooth(sun.y / flat - .07, sun.y / flat + .03, top)
  }
  position(s: number, lateral = 0, above = 0, bridge = true) {
    const q = this.q(s), x = this.axis(q) + lateral
    return new Vector3(x, this.terrain(x, q, bridge) + above, -q)
  }
  tangent(s: number, range = 8) {
    const ahead = this.position(Math.min(LENGTH[this.route], s + range))
    const behind = this.position(Math.max(0, s - range))
    return ahead.sub(behind).normalize()
  }
}
