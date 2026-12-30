/** Distances are compressed game metres. These routes are fictional, not GPS data. */
export const routes = ['north', 'south', 'free'] as const
export type Route = (typeof routes)[number]
export type Mission = 'climb' | 'recovery'
export interface Course {
  route: Route
  mission: Mission
  seed: number
  twoBridges?: boolean
  /** Practice only: hold a white-out at this strength. */
  fog?: number
}

export const BASE = 5200
export const SUMMIT = 8848.86
export const LENGTH: Record<Route, number> = { north: 1920, south: 2080, free: 1980 }
export const RESCUE_TIME = 115
export const RECOVERY_RANGE = 340
/** Relay masts that bounce the summit signal back to base. */
export const STATIONS = [0.115, 0.315, 0.485, 0.665, 0.87] as const
export interface Camp { name: string; short: string; at: number }
export const CAMPS: Record<Route, readonly Camp[]> = {
  north: [{ name: '过渡营地', short: '过渡', at: .165 }, { name: '前进营地 ABC', short: 'ABC', at: .345 }, { name: '北坳 C1', short: 'C1', at: .455 },
    { name: '高山 C2', short: 'C2', at: .61 }, { name: '突击营地 C3', short: 'C3', at: .815 }],
  south: [{ name: '冰瀑前站', short: '前站', at: .07 }, { name: '西冰斗 C1', short: 'C1', at: .24 }, { name: '前进营地 C2', short: 'C2', at: .43 },
    { name: '洛子壁 C3', short: 'C3', at: .60 }, { name: '南坳 C4', short: 'C4', at: .825 }],
  free: [{ name: '碎石营地', short: '碎石', at: .15 }, { name: '冰川营地', short: '冰川', at: .285 }, { name: '蓝冰营地', short: '蓝冰', at: .44 },
    { name: '风积营地', short: '风积', at: .665 }, { name: '岩脊营地', short: '岩脊', at: .83 }],
}
/** Archive finds: position along the route, and which side of the trail they lie on. */
export const ARCHIVES = [[.038, 3.1], [.085, -3.4], [.205, 3.4], [.285, -3.2], [.40, 3.3], [.535, -3.4], [.70, 3.2], [.765, -3.0], [.935, 2.6]] as const
/** A climb only counts once the team is back at the sheltered camp below the headwall. */
export const homeCamp = (c: Course) => c.mission === 'climb' ? CAMPS[c.route][2] : null
export const homeOf = (c: Course) => (homeCamp(c)?.at ?? 0) * LENGTH[c.route]
export const CACHES = [72, 154, 236, 310] as const
export const CROSSINGS: Record<Route, readonly number[]> = {
  north: [0.255, 0.715],
  south: [0.13, 0.168, 0.32, 0.775],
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
export const campAt = (c: Course, s: number) =>
  CAMPS[c.route].findIndex(t => Math.abs(t.at * LENGTH[c.route] - s) < 11)
export const archiveAt = (c: Course, s: number) =>
  ARCHIVES.findIndex(([t]) => Math.abs(t * LENGTH[c.route] - s) < 7)
export const cacheAt = (s: number) => CACHES.findIndex(x => Math.abs(x - s) < 9)
export const laneWidth = (route: Route) => route === 'free' ? 28 : 6
export const bridgeEdge = (c: Course) => c.twoBridges ? 1.78 : .8
/** The line a climber balances along. Paired ladders carry two abreast, so each half has its own. */
export const ladderLane = (c: Course, x: number) => c.twoBridges ? (x < 0 ? -1 : 1) * (Math.abs(x) < .995 ? .5 : 1.49) : 0
/** Lean on a ladder: 0 centred, 1 at the edge. Null away from a crossing. */
export const lean = (c: Course, p: { s: number; x: number }) =>
  c.route !== 'free' && inCrossing(c, p.s) ? clamp((p.x - ladderLane(c, p.x)) / .8, -1, 1) : null
export const STEADY = .56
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
  const phase = time * 0.05 + (c.seed % 157) * 0.61
  const gust = Math.sin(phase + 8 * high)
  const squall = Math.max(0, (Math.sin(phase * 0.42 - 6 * high) - 0.47) / 0.53, c.fog ?? 0)
  const wind = 9 + 42 * high + 27 * squall + gust * 8
  return { wind, squall, temp: -8 - 28 * high - 6 * squall, gust }
}
