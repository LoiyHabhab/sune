import { readStored, repair, writeStored, type CaseStatus, type SolveRecord } from './store'

interface Result { stars: number; turns: number; ms: number }
export interface Progress { solves: SolveRecord[]; challenges: Record<string, Result>; cases: Record<string, CaseStatus>; levels: string[] }
const EMPTY: Progress = { solves: [], challenges: {}, cases: {}, levels: [] }
const KEYS = Object.keys(EMPTY) as (keyof Progress)[]

export const readProgress = () => Object.fromEntries(KEYS.map((k) => [k, readStored(k, EMPTY[k])])) as unknown as Progress
export const hasProgress = (p: Progress) => KEYS.some((k) => Object.keys(p[k]).length > 0)
export const pack = (p: Progress, now = Date.now()) => JSON.stringify({ app: 'sune', version: 1, savedAt: now, data: p })

/** Reads a backup file. Null when it is not one of ours. */
export function unpack(text: string): Progress | null {
  try {
    const f = JSON.parse(text) as { app?: string; data?: Record<string, unknown> } | null
    if (f?.app !== 'sune' || !f.data) return null
    return Object.fromEntries(KEYS.map((k) => [k, repair(k, f.data![k], EMPTY[k])])) as unknown as Progress
  } catch { return null }
}

/** Adds a backup to what is here. Nothing on this device is lost, and restoring twice changes nothing. */
export function merge(here: Progress, file: Progress): Progress {
  const id = (s: SolveRecord) => `${s.at} ${s.ms} ${s.kind}`, have = new Set(here.solves.map(id))
  const challenges = { ...here.challenges }
  for (const [k, r] of Object.entries(file.challenges)) { const old = challenges[k]; if (!old || r.stars > old.stars || (r.stars === old.stars && r.ms < old.ms)) challenges[k] = r }
  return {
    solves: [...here.solves, ...file.solves.filter((s) => !have.has(id(s)))].sort((a, b) => a.at - b.at),
    challenges, cases: { ...file.cases, ...here.cases }, levels: [...new Set([...here.levels, ...file.levels])],
  }
}
export const store = (p: Progress) => KEYS.forEach((k) => writeStored(k, p[k]))
