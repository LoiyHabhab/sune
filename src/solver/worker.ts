import { invertAlg, type Facelets } from '../core/cube'
import { solve } from './solve'
import { solveTwoPhase, warmUp } from './twophase'
import type { Method } from './types'

export type Request = { id: number } & ({ kind: 'solve'; facelets: Facelets; method: Method } | { kind: 'scramble'; facelets: Facelets } | { kind: 'warm' })

self.onmessage = (e: MessageEvent<Request>) => {
  const r = e.data
  try {
    const result = r.kind === 'solve' ? solve(r.facelets, r.method) : r.kind === 'scramble' ? invertAlg(solveTwoPhase(r.facelets, 150)) : warmUp()
    self.postMessage({ id: r.id, result })
  } catch (err) {
    self.postMessage({ id: r.id, error: err instanceof Error ? err.message : String(err) })
  }
}
