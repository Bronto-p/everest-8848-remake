/** Distances are compressed game metres. These routes are fictional, not GPS data. */
export const routes = ['north', 'south', 'free'] as const
export type Route = (typeof routes)[number]
export type Mission = 'climb' | 'recovery'
export interface Course {
  route: Route
  mission: Mission
  seed: number
  twoBridges?: boolean
}

export const BASE = 5200
export const SUMMIT = 8848.86
export const LENGTH: Record<Route, number> = { north: 960, south: 1080, free: 1020 }
export const RESCUE_TIME = 115
export const RECOVERY_RANGE = 340
export const STATIONS = [0.16, 0.39, 0.65, 0.84] as const
export const CACHES = [72, 154, 236, 310] as const
export const CROSSINGS: Record<Route, readonly number[]> = {
  north: [0.255, 0.715],
  south: [0.13, 0.32, 0.775],
  free: [0.215, 0.605],
}
export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
export const lengthOf = (c: Course) => c.mission === 'recovery' ? RECOVERY_RANGE : LENGTH[c.route]
export const altitude = (c: Course, s: number) =>
  BASE + (SUMMIT - BASE) * clamp(s / LENGTH[c.route], 0, 1)
export const inCrossing = (c: Course, s: number) =>
  CROSSINGS[c.route].some(t => Math.abs(t * LENGTH[c.route] - s) < 8)
export const stationAt = (c: Course, s: number) =>
  STATIONS.findIndex(t => Math.abs(t * LENGTH[c.route] - s) < 10)
export const cacheAt = (s: number) => CACHES.findIndex(x => Math.abs(x - s) < 9)
export const laneWidth = (route: Route) => route === 'free' ? 28 : 6
export const bridgeEdge = (c: Course) => c.twoBridges ? 1.78 : .8
export const teamLane = (slot: number) => (slot % 2 ? 1 : -1) * (slot < 2 ? .5 : 1.49)
export const tentLane = (x:number, slot?:number) => slot===undefined || Math.abs(x)>6 ? x
  : (slot % 2 ? 1 : -1) * (slot < 2 ? 2.35 : 5.15)
export const countBits = (mask: number) => {
  let n = mask >>> 0, count = 0
  while (n) { n &= n - 1; count++ }
  return count
}
export function conditions(c: Course, s: number, time: number) {
  const high = s / LENGTH[c.route]
  const phase = time * 0.075 + (c.seed % 157) * 0.61
  const gust = Math.sin(phase + 8 * high)
  const squall = Math.max(0, (Math.sin(phase * 0.42 - 6 * high) - 0.47) / 0.53)
  const wind = 9 + 42 * high + 27 * squall + gust * 8
  return { wind, squall, temp: -8 - 28 * high - 6 * squall, gust }
}
