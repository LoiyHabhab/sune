import { useCallback, useSyncExternalStore } from 'react'
import { checkCube } from '../core/pieces'

export interface SolveRecord { at: number; ms: number; kind: 'virtual' | 'real'; scramble: string; turns?: number; penalty?: '+2' | 'dnf' }
export type CaseStatus = 'learning' | 'known'

const PREFIX = 'sune.'
const cache = new Map<string, unknown>()
const listeners = new Set<() => void>()

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isCube = (v: unknown) => typeof v === 'string' && /^[URFDLB]{54}$/.test(v) && checkCube(v).ok
const keepIf = (ok: (v: unknown) => boolean) => (v: unknown) => (isObject(v) ? Object.fromEntries(Object.entries(v).filter(([, x]) => ok(x))) : undefined)
/** Saved data can be damaged or come from an older version. These keep what is usable; undefined means none of it. */
const REPAIR: Record<string, (v: unknown) => unknown> = {
  solves: (v) => (Array.isArray(v) ? v.filter((s) => isObject(s) && Number.isFinite(s.ms) && Number.isFinite(s.at) && (s.kind === 'real' || s.kind === 'virtual')) : undefined),
  cases: keepIf((s) => s === 'learning' || s === 'known'),
  challenges: keepIf((r) => isObject(r) && Number.isFinite(r.stars) && Number.isFinite(r.ms)),
  cubes: keepIf(isCube),
  levels: (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : undefined),
  method: (v) => (['beginner', 'cfop2', 'cfop', 'shortest'].includes(v as string) ? v : undefined),
  speed: (v) => ([0, 1, 2].includes(v as number) ? v : undefined),
  step: (v) => (isObject(v) && typeof v.id === 'string' && Number.isInteger(v.at) && (v.at as number) >= 0 ? v : undefined),
  scan: (v) => (isObject(v) && isObject(v.shots) && Object.values(v.shots).every((s) => Array.isArray(s) && s.length === 9 && s.every((c) => Array.isArray(c) && c.length === 3 && c.every(Number.isFinite)))
    && isObject(v.draft) && /^[URFDLB.]{54}$/.test(String(v.draft.state)) && Array.isArray(v.draft.confidence) && v.draft.confidence.length === 54 && Array.isArray(v.draft.turned) ? v : undefined),
}
export function repair<T>(key: string, v: unknown, fallback: T): T {
  if (REPAIR[key]) return (REPAIR[key](v) ?? fallback) as T
  return typeof v === typeof fallback && Array.isArray(v) === Array.isArray(fallback) && v !== null ? (v as T) : fallback
}

function read<T>(key: string, fallback: T): T {
  if (!cache.has(key)) {
    let v: unknown = fallback
    try { const raw = localStorage.getItem(PREFIX + key); if (raw) v = repair(key, JSON.parse(raw), fallback) } catch { /* private mode or bad data: use the default */ }
    cache.set(key, v)
  }
  return cache.get(key) as T
}
function write(key: string, v: unknown) {
  cache.set(key, v)
  try { localStorage.setItem(PREFIX + key, JSON.stringify(v)) } catch { /* storage full or blocked: keep it for this visit */ }
  listeners.forEach((l) => l())
}
export const readStored = <T,>(key: string, fallback: T): T => read(key, fallback)
export const writeStored = write
const subscribe = (l: () => void) => { listeners.add(l); return () => void listeners.delete(l) }

/** Nothing saved here yet. Ask before the app starts saving. */
export function firstVisit() {
  try { return !Object.keys(localStorage).some((k) => k.startsWith(PREFIX)) } catch { return false }
}

/** Forget everything Sune saved here. Other projects on the same address are left alone. */
export function eraseSaved() {
  cache.clear()
  try { Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)).forEach((k) => localStorage.removeItem(k)) } catch { /* nothing to erase */ }
}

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

/** Faster than anyone has solved a cube: a slip of the finger, not a solve. */
export const TOO_FAST = 2000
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
