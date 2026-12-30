import { smooth } from './noise.ts'

/** Cut points of the opening film, in seconds: over the cloud, flight deck, landing, stepping out, walking in. */
export const CUTS = [0, 5.2, 8.9, 13.6, 17.6, 21.6] as const
export const FILM = CUTS[5]
export const shotAt = (t: number) => Math.min(4, Math.max(0, CUTS.findIndex((_, i) => t < (CUTS[i + 1] ?? Infinity))))
/** Darkness between shots, 0 to 1. The last join is continuous, so nothing covers it. */
export function dip(t: number) {
  let d = 1 - smooth(0, .8, t)
  for (const c of [CUTS[1], CUTS[2]]) d = Math.max(d, 1 - smooth(0, .22, Math.abs(t - c)))
  return d
}

export interface Line { at: number; who: string; words: string }
export const lineAt = (lines: readonly Line[], t: number) => lines.reduce<Line | undefined>((best, l) => t >= l.at ? l : best, undefined)
