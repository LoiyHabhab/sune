import { describe, expect, test } from 'vitest'
import { SOLVED, applyAlg, applyMove, countMoves, isSolved } from '../src/core/cube'
import { randomCube } from '../src/core/pieces'
import { solve } from '../src/solver/solve'
import type { Method } from '../src/solver/types'

/** Small seeded generator so failures repeat. */
const seeded = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32 }

export const checkMethod = (method: Method, n: number, avgMax: number, max: number) => describe(method, () => {
  test(`solves ${n} random cubes within ${avgMax} turns on average`, () => {
    const rnd = seeded(7), lens: number[] = []; let slow = 0
    for (let i = 0; i < n; i++) {
      const s = randomCube(rnd), t = performance.now(), r = solve(s, method)
      if (i) slow = Math.max(slow, performance.now() - t)
      let c = s
      for (const st of r.steps) { expect(st.moves.length).toBeGreaterThan(0); expect(st.focus.every((x) => x >= 0)).toBe(true); for (const m of st.moves) c = applyMove(c, m) }
      expect(isSolved(c)).toBe(true)
      expect(countMoves(r.steps.flatMap((x) => x.moves))).toBe(r.turns)
      lens.push(r.turns)
    }
    const avg = lens.reduce((a, b) => a + b) / n
    console.log(method, 'avg', avg.toFixed(1), 'max', Math.max(...lens), 'slowest ms', Math.round(slow))
    expect(avg).toBeLessThan(avgMax); expect(Math.max(...lens)).toBeLessThan(max)
  })
  test('nearly solved and solved cubes', () => {
    expect(solve(SOLVED, method).steps).toEqual([])
    for (const a of ['U', 'R', 'D2', "R U R' U'", 'M2 E2 S2', "F R U R' U' F'", 'R2 L2 F2 B2']) expect(isSolved(solve(applyAlg(SOLVED, a), method).steps.reduce((c, x) => applyAlg(c, x.moves), applyAlg(SOLVED, a)))).toBe(true)
  })
})
