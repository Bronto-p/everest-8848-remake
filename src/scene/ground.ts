import { Vector3 } from 'three'
import { BEHIND, CELL, GRID, WEST, curve, mix, noise, smooth } from './noise.ts'
import { CROSSINGS, LENGTH, clamp, type Route } from '../../shared/route.ts'

export const DEPTH = 960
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
      if(Math.abs(d)<9.4) return mix(curve(LINES[this.route],t-9.4/DEPTH),curve(LINES[this.route],t+9.4/DEPTH),d/18.8+.5)
    }
    return curve(LINES[this.route], q / DEPTH)
  }
  grade(q: number) { return curve(heights[this.route], q / DEPTH) }
  relief(x: number, q: number) {
    const u = clamp((x - WEST) / CELL, 0, GRID - 1.001)
    const v = clamp((q - BEHIND) / CELL, 0, GRID - 1.001)
    const xi = Math.floor(u), yi = Math.floor(v), w = u - xi
    const i = xi + GRID * yi, h = this.map
    return mix(mix(h[i], h[i + 1], w), mix(h[i + GRID], h[i + GRID + 1], w), v - yi) / 32 - 512
  }
  gap(q: number) {
    for (const t of CROSSINGS[this.route]) {
      const d = Math.abs(q - t * DEPTH)
      if (d < 9) return 1 - smooth(5.7, 8.3, d)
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
    if (d >= 105) return raw
    const t = clamp(q / DEPTH, 0, 1)
    const lift = smooth(10, 76, q)
    const corridor = this.route === 'free' ? 29 : 6
    const peak = smooth(0.88, 1, t)
    const broad = smooth(corridor, 86 - 38 * peak + 7 * noise(q / 30, 1), d)
    const close = smooth(1.4, corridor + 7, d)
    const swell = 0.24 * noise(x * 0.18, q * 0.22) + 0.08 * noise(x * 0.62, q * 0.52)
    const knolls = noise(x / 16, q / 20) * 3.4 + noise(x / 7.7, q / 10) * 1.15
    const roll = 0.48 * Math.sin(q / 5) + 0.19 * noise(q / 5, 4)
    let y = this.grade(q) + (0.1 + 0.9 * lift) * (roll + close * knolls * (1 - 0.75 * peak)) + swell * (0.28 + 0.72 * close)
    y += close * (0.4 + 0.7 * lift) * noise(q / 25, lateral / 22)
    y -= peak * Math.max(0, Math.abs(lateral) - 2.1) * (lateral < 0 ? 0.79 : 0.54)
    if (q > DEPTH - 6) y -= Math.max(0, q - DEPTH - 1) * 1.1
    if (q < -6) y += (q + 6) * 0.12
    y = mix(y, raw, broad)
    const gap = this.gap(q)
    if (gap > 0 && !bridge && this.route !== 'free') {
      const span = 1 - smooth(13, 33, d)
      y -= (9.2 + 3 * noise(x / 3, q / 2.8)) * gap * span
    }
    return y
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
