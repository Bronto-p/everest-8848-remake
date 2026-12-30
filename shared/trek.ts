import {
  archiveAt, campAt, homeOf,
  BASE, SUMMIT, LENGTH, RESCUE_TIME, STEADY, CACHES, altitude, bridgeEdge, cacheAt, clamp, conditions,
  countBits, inCrossing, ladderLane, laneWidth, lean, lengthOf, stationAt,
} from './route.ts'
import type { Course } from './route.ts'

export interface Controls {
  forward: number
  side: number
  rope: boolean
  crouch: boolean
  fast: boolean
}
export const rest = (): Controls => ({ forward: 0, side: 0, rope: false, crouch: false, fast: false })
export const actions = ['sample', 'archive', 'restock', 'turn', 'drink', 'eat', 'camp', 'oxygen+', 'oxygen-', 'warm', 'aid', 'thaw', 'swap', 'cell', 'lamp', 'goggles', 'shell', 'spikes'] as const
export type Action = (typeof actions)[number]
export interface Supplies {
  air: number
  water: number
  food: number
  fuel: number
  warmers: number
  medicine: number
  cells: number
}
export const standardSupplies = (): Supplies => ({ air: 4, water: 4, food: 4, fuel: 3, warmers: 3, medicine: 2, cells: 1 })
export const equipment = ['coat', 'boots', 'goggles', 'crampons', 'light', 'tent', 'axe', 'mittens'] as const
export type Gear = (typeof equipment)[number]
export const gearBit = (item: Gear) => 1 << equipment.indexOf(item)
export const ALL_GEAR = (1 << equipment.length) - 1
export const has = (p: Climber, item: Gear) => (p.gear & gearBit(item)) !== 0
export type Outcome = 'active' | 'safe' | 'failed' | 'retreated'
export type Notice = 'start' | 'summit' | 'turn' | 'saved' | 'retreated' | 'timeout' | 'exhausted' |
  'ice' | 'tether' | 'slip' | 'frozen' | 'thawed' | 'cache' | 'sample' | 'camp' | 'shared' |
  'altitude' | 'empty' | 'aid' | 'swap' | 'wind' | 'needGear' | 'wrongPlace' | 'already' |
  'drink' | 'eat' | 'warm' | 'noData' | 'noAir' | 'noPartner' | 'offTrail' | 'archive' | 'restock' | 'drowsy' | 'cell' | 'dark'
export interface Climber {
  s: number
  x: number
  top: number
  returning: boolean
  summit: boolean
  outcome: Outcome
  time: number
  health: number
  stamina: number
  temperature: number
  spo2: number
  hydration: number
  energy: number
  oxygen: number
  flow: number
  frozen: boolean
  /** Headlamp charge. */
  lamp: number
  gear: number
  worn: number
  stock: Supplies
  /** Alertness. Thin air dulls it; oxygen, rest and radio contact bring it back. */
  focus: number
  samples: number
  archives: number
  camps: number
  caches: number
  freezeAt: number
  nextIce: number
  iceLane: number
  warmUntil: number
  heldUntil: number
  shelterUntil?: number
  hitUntil: number
  notice: Notice
  noticeAt: number
}
export const hot = (p: Climber, gear: Gear) => !!(p.worn & gearBit(gear))

export function newClimber(c: Course, stock = standardSupplies(), gear = ALL_GEAR): Climber {
  return {
    s: 0, x: 0, top: BASE, returning: false, summit: false, outcome: 'active', time: 0,
    health: 100, stamina: 100, temperature: 37, spo2: 93, hydration: 100, energy: 100,
    oxygen: stock.air > 0 ? 100 : 0, flow: 0, frozen: false, lamp: 100,
    gear, worn: gear & ~gearBit('light'), stock: { ...stock, air: Math.max(0, stock.air - 1) },
    focus: 100, samples: 0, archives: 0, camps: 0, caches: 0, freezeAt: 0.68 + (c.seed % 9) * 0.01, nextIce: 22 + c.seed % 14,
    iceLane: 0, warmUntil: 0, heldUntil: 0, hitUntil: 0, notice: 'start', noticeAt: 0,
  }
}

export function tell(p: Climber, notice: Notice) {
  p.notice = notice
  p.noticeAt = p.time
}
function end(p: Climber, outcome: Outcome, message: Notice) {
  p.outcome = outcome
  tell(p, message)
}
export function score(c: Course, p: Climber) {
  if (p.outcome !== 'safe') return 0
  if (c.mission === 'recovery') {
    const points = CACHES.reduce<number>((a, _, i) => a + ((p.caches & (1 << i)) ? (i + 1) * 1500 : 0), 0)
    return points + Math.ceil(Math.max(0, RESCUE_TIME - p.time)) * 5
  }
  return 10000 + 1000 * countBits(p.samples) + Math.round(p.health * 10) + 300 * countBits(p.archives) + Math.max(0, 6000 - Math.round(p.time * 6))
}
function toggle(p: Climber, item: Gear) {
  if (!has(p, item)) return tell(p, 'needGear')
  p.worn ^= gearBit(item)
}
function take(p: Climber, key: keyof Supplies) {
  if (p.stock[key] <= 0) { tell(p, 'empty'); return false }
  p.stock[key]--
  return true
}

export function act(c: Course, p: Climber, a: Action) {
  if (p.outcome !== 'active' || p.heldUntil > p.time) return
  switch (a) {
    case 'sample': {
      const recovery = c.mission === 'recovery'
      const i = recovery ? cacheAt(p.s) : stationAt(c, p.s)
      if (i < 0 || Math.abs(p.x) > 6.5) return tell(p, 'wrongPlace')
      const field = recovery ? 'caches' : 'samples'
      if (p[field] & (1 << i)) return tell(p, 'already')
      p[field] |= 1 << i
      p.stamina = Math.min(100, p.stamina + 15)
      p.focus = Math.min(100, p.focus + 30)
      p.heldUntil = p.time + 0.6
      return tell(p, recovery ? 'cache' : 'sample')
    }
    case 'archive': {
      const i = c.mission === 'climb' ? archiveAt(c, p.s) : -1
      if (i < 0) return tell(p, 'wrongPlace')
      if (p.archives & (1 << i)) return tell(p, 'already')
      p.archives |= 1 << i
      p.focus = Math.min(100, p.focus + 12)
      p.heldUntil = p.time + 0.5
      return tell(p, 'archive')
    }
    case 'restock': {
      const i = c.mission === 'climb' ? campAt(c, p.s) : -1
      if (i < 0) return tell(p, 'wrongPlace')
      if (p.camps & (1 << i)) return tell(p, 'already')
      p.camps |= 1 << i
      p.stock.water++; p.stock.food++
      if (p.oxygen > 0 || p.stock.air > 0) p.stock.air++
      if (i % 2) p.stock.fuel++
      p.heldUntil = p.time + 0.8
      return tell(p, 'restock')
    }
    case 'turn':
      if (p.summit || p.s < 3) return
      if (c.mission === 'recovery' && !p.caches) return tell(p, 'noData')
      p.returning = !p.returning
      return tell(p, 'turn')
    case 'drink':
      if (!take(p, 'water')) return
      p.hydration = Math.min(100, p.hydration + 43)
      p.temperature = Math.min(37, p.temperature + 0.35)
      return tell(p, 'drink')
    case 'eat':
      if (!take(p, 'food')) return
      p.energy = Math.min(100, p.energy + 46)
      p.stamina = Math.min(100, p.stamina + 26)
      return tell(p, 'eat')
    case 'warm':
      if (!take(p, 'warmers')) return
      p.warmUntil = p.time + 65
      p.temperature = Math.min(37, p.temperature + 1.25)
      return tell(p, 'warm')
    case 'aid':
      if (!take(p, 'medicine')) return
      p.health = Math.min(100, p.health + 35)
      return tell(p, 'aid')
    case 'camp':
      if (!has(p, 'tent')) return tell(p, 'needGear')
      if (inCrossing(c, p.s) || p.s > LENGTH[c.route] * 0.94) return tell(p, 'wrongPlace')
      if (!take(p, 'fuel')) return
      p.shelterUntil = p.heldUntil = p.time + 5
      p.frozen = false
      return tell(p, 'camp')
    case 'oxygen+':
      if (p.frozen) return tell(p, 'frozen')
      if (!p.oxygen) return tell(p, 'noAir')
      p.flow = Math.min(4, p.flow + 1)
      return
    case 'oxygen-': p.flow = Math.max(0, p.flow - 1); return
    case 'thaw':
      if (!p.frozen) return tell(p, 'already')
      p.frozen = false
      p.heldUntil = p.time + 1.6
      return tell(p, 'thawed')
    case 'swap':
      if (p.oxygen >= 99) return tell(p, 'already')
      if (!take(p, 'air')) return
      p.oxygen = 100
      p.frozen = false
      return tell(p, 'swap')
    case 'cell':
      if (!take(p, 'cells')) return
      p.lamp = 100
      return tell(p, 'cell')
    case 'lamp':
      if (!hot(p, 'light') && p.lamp <= 0) return tell(p, 'dark')
      return toggle(p, 'light')
    case 'goggles': return toggle(p, 'goggles')
    case 'shell': return toggle(p, 'coat')
    case 'spikes': return toggle(p, 'crampons')
  }
}

export function assist(giver: Climber, buddy: Climber) {
  if (giver.outcome !== 'active' || giver.heldUntil > giver.time) return
  if (giver === buddy || buddy.outcome !== 'active' || Math.hypot(giver.x - buddy.x, giver.s - buddy.s) > 14) return tell(giver, 'noPartner')
  if (!take(giver, 'water')) return
  buddy.stock.water++
  buddy.stamina = Math.min(100, buddy.stamina + 20)
  tell(buddy, 'shared')
  tell(giver, 'shared')
}
export function step(c: Course, p: Climber, controls: Controls, dt: number, anchor = 0) {
  if (p.outcome !== 'active' || dt <= 0) return
  p.time += dt
  if (c.mission === 'recovery' && p.time >= RESCUE_TIME) return end(p, 'failed', 'timeout')
  if(p.shelterUntil!==undefined){
    const sheltered = Math.max(0, Math.min(dt,p.shelterUntil-p.time+dt))
    p.stamina=Math.min(100,p.stamina+20*sheltered)
    p.health=Math.min(100,p.health+3*sheltered)
    p.focus=Math.min(100,p.focus+12*sheltered)
    p.temperature=Math.max(p.temperature,Math.min(37,p.temperature+1.3*sheltered))
    if(p.time<p.shelterUntil)return
    delete p.shelterUntil
    if(p.nextIce<=p.time+3.3)p.nextIce=p.time+9
  }
  const high = p.s / LENGTH[c.route]
  // Long climbs burn supplies at an expedition pace; the storm evacuation is a sprint.
  const pace = c.mission === 'climb' ? .85 : 1
  const { wind, gust, squall } = conditions(c, p.s, p.time)
  const crossing = inCrossing(c, p.s)
  const locked = p.heldUntil > p.time
  const { forward, side, crouch, rope, fast } = controls
  const norm = Math.max(1, Math.hypot(forward, side))
  const effort = locked ? 0 : Math.min(1, Math.hypot(forward, side))
  const tilt = lean(c, p), balancing = tilt !== null && !rope
  const unsteady = balancing && Math.abs(tilt) > STEADY
  const paced = fast && p.stamina > 8 && !crouch
  const speed = (paced ? 9.2 : 5.6) * (high > 0.68 && !hot(p, 'crampons') ? 0.63 : 1)
    * (high > 0.32 && !has(p, 'boots') ? 0.78 : 1) * (crossing && !has(p,'axe') ? 0.72 : 1)
    * (p.stamina < 5 ? 0.54 : 1) * (rope || crouch ? 0.72 : balancing ? 0.82 : 1) * (unsteady ? 0.4 : 1) * (p.focus < 20 ? 0.8 : 1)
  const maxSide = laneWidth(c.route)
  if (!locked) {
    p.s = clamp(p.s + forward / norm * dt * speed, 0, lengthOf(c))
    const drift = (wind > 54 && !crouch && !rope) ? gust * (wind - 54) * 0.052 : 0
    // A dulled mind wanders off the line.
    const sway = effort * Math.max(0, 35 - p.focus) * .035 * Math.sin(p.time * .9)
    // A ladder rocks underfoot. It tips further the more you lean, and holds still when you do.
    const rock = balancing ? effort * (paced ? 1.6 : 1) * (.62 * Math.sin(p.time * 1.45 + c.seed) + .3 * Math.sin(p.time * 2.6) + .8 * (p.x - ladderLane(c, p.x))) : 0
    p.x = clamp(p.x + (side / norm * (balancing ? 1.75 : 3.7) + drift + sway + rock) * dt, -maxSide, maxSide)
    if (rope) p.x = anchor + (p.x - anchor) * Math.exp(-4 * dt)
    if (unsteady && effort > 0 && p.hitUntil <= p.time) {
      p.health = Math.max(0, p.health - 9)
      p.hitUntil = p.time + 3.5
      tell(p, 'tether')
    }
    if (crossing && c.route !== 'free') p.x = clamp(p.x, -bridgeEdge(c), bridgeEdge(c))
    if (Math.abs(p.x) >= maxSide - 0.1 && c.route !== 'free' && p.hitUntil <= p.time) {
      p.hitUntil = p.time + 2.5
      p.stamina = Math.max(0, p.stamina - 8)
      tell(p, 'offTrail')
    }
  }
  p.top = Math.max(p.top, altitude(c, p.s))
  if (p.time >= p.nextIce) {
    if (p.s > 35 && Math.abs(p.x - p.iceLane) < 1.9 && !crouch && !rope && !locked) {
      p.health = Math.max(0, p.health - 11)
      p.hitUntil = p.time + 1
      tell(p, 'ice')
    }
    p.nextIce = p.time + 22 + Math.floor(Math.abs(Math.sin(p.time + c.seed)) * 19)
    p.iceLane = Math.sin(p.nextIce + c.seed) * 3.4
  }
  if (high >= p.freezeAt && p.flow > 0 && !p.frozen) {
    p.frozen = true
    p.freezeAt = 2
    tell(p, 'frozen')
  }
  const supply = p.frozen || p.oxygen <= 0 ? 0 : p.flow
  p.oxygen = Math.max(0, p.oxygen - supply * dt * 0.48 * pace)
  if (!p.oxygen && p.flow) { p.flow = 0; tell(p, 'noAir') }
  const target = clamp(94 - high * 28 - effort * (paced ? 5 : 2) + supply * 7, 48, 99)
  p.spo2 += (target - p.spo2) * Math.min(1, dt * 0.35)
  if (hot(p, 'light')) {
    p.lamp = Math.max(0, p.lamp - dt * .28)
    if (!p.lamp) { p.worn &= ~gearBit('light'); tell(p, 'dark') }
  }
  const dull = Math.max(0, 80 - p.spo2) * .055 + (p.temperature < 35.3 ? .3 : 0)
  const before = p.focus
  p.focus = clamp(p.focus + dt * (p.spo2 > 84 ? .55 : -dull * pace), 0, 100)
  if (before >= 30 && p.focus < 30) tell(p, 'drowsy')
  p.hydration = Math.max(0, p.hydration - dt * pace * (0.125 + effort * (paced ? 0.4 : 0.235)))
  p.energy = Math.max(0, p.energy - dt * pace * (0.09 + effort * (paced ? 0.36 : 0.21)))
  const protection = (hot(p, 'coat') ? 0.008 : 0) + (has(p, 'mittens') ? 0.002 : 0)
  const cold = 0.009 + high * 0.011 + squall * 0.008 - protection
  p.temperature = Math.min(37.1, p.temperature + (p.time < p.warmUntil ? 0.025 : -cold * pace) * dt)
  const drain = paced ? 1.18 : 0.16
  p.stamina = clamp(p.stamina + dt * ((1 - effort) * 4.8 - effort * drain + (rope ? 0.06 : 0)), 0, 100)
  const harm = Math.max(0, 75 - p.spo2) * 0.042 + (p.temperature < 34.7 ? 0.83 : 0)
    + (p.hydration < 5 ? 0.95 : 0) + (p.energy < 5 ? 0.7 : 0)
    + (high > 0.52 && !hot(p, 'goggles') ? 0.2 : 0)
  p.health = clamp(p.health - harm * dt * (pace + 1) / 2, 0, 100)
  if (p.health <= 0) return end(p, 'failed', 'exhausted')
  if (c.mission === 'climb' && !p.summit && p.s >= lengthOf(c)) {
    p.summit = p.returning = true
    p.top = SUMMIT
    p.heldUntil = p.time + 3.2
    tell(p, 'summit')
  }
  if (c.mission === 'climb' && p.summit && p.s <= homeOf(c)) return end(p, 'safe', 'saved')
  if (p.s <= 0.1 && p.returning) {
    if (c.mission === 'recovery' && p.caches > 0) end(p, 'safe', 'saved')
    else end(p, 'retreated', 'retreated')
  }
}
