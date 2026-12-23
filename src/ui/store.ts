import { useCallback, useSyncExternalStore } from 'react'

export interface SolveRecord { at: number; ms: number; kind: 'virtual' | 'real'; scramble: string; turns?: number; penalty?: '+2' | 'dnf' }
export type CaseStatus = 'learning' | 'known'

const PREFIX = 'sune.'
const cache = new Map<string, unknown>()
const listeners = new Set<() => void>()

function read<T>(key: string, fallback: T): T {
  if (!cache.has(key)) {
    let v: unknown = fallback
    try { const raw = localStorage.getItem(PREFIX + key); if (raw) v = JSON.parse(raw) } catch { /* private mode or bad data: use the default */ }
    cache.set(key, v)
  }
  return cache.get(key) as T
}
function write(key: string, v: unknown) {
  cache.set(key, v)
  try { localStorage.setItem(PREFIX + key, JSON.stringify(v)) } catch { /* storage full or blocked: keep it for this visit */ }
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => { listeners.add(l); return () => void listeners.delete(l) }

/** State remembered on this device. `fallback` must be a stable reference. */
export function useStored<T>(key: string, fallback: T): [T, (next: T | ((prev: T) => T)) => void] {
  const value = useSyncExternalStore(subscribe, () => read(key, fallback))
  const set = useCallback((next: T | ((prev: T) => T)) => write(key, typeof next === 'function' ? (next as (p: T) => T)(read(key, fallback)) : next), [key, fallback])
  return [value, set]
}

export const turnCount = (n: number) => `${n} ${n === 1 ? 'turn' : 'turns'}`
export const NO_DONE: string[] = []
export const NO_SOLVES: SolveRecord[] = []
export const NO_CASES: Record<string, CaseStatus> = {}

export const timeOf = (s: SolveRecord) => (s.penalty === 'dnf' ? Infinity : s.ms + (s.penalty === '+2' ? 2000 : 0))
export function formatMs(ms: number): string {
  if (!Number.isFinite(ms)) return 'DNF'
  const cs = Math.floor(ms / 10), m = Math.floor(cs / 6000), s = Math.floor(cs / 100) % 60, c = String(cs % 100).padStart(2, '0')
  return m ? `${m}:${String(s).padStart(2, '0')}.${c}` : `${s}.${c}`
}
/** Competition average: drop the best and worst of the last n, mean the rest. */
export function averageOf(solves: SolveRecord[], n: number): number | null {
  if (solves.length < n) return null
  const t = solves.slice(-n).map(timeOf).sort((a, b) => a - b).slice(1, -1)
  return t.reduce((a, b) => a + b) / t.length
}
