import { expect, test } from 'vitest'
import { applyAlg, isSolved } from '../src/core/cube'
import { randomCube } from '../src/core/pieces'
import { solveTwoPhase, warmUp } from '../src/solver/twophase'

test('two-phase solves random cubes in few moves', () => {
  const t = performance.now(); warmUp(); console.log('tables ms', Math.round(performance.now() - t))
  const lens: number[] = [], ms: number[] = []
  for (let i = 0; i < 40; i++) {
    const s = randomCube(), t0 = performance.now(), m = solveTwoPhase(s, 300)
    ms.push(performance.now() - t0); lens.push(m.length)
    expect(isSolved(applyAlg(s, m))).toBe(true)
  }
  console.log('avg', lens.reduce((a, b) => a + b) / 40, 'max', Math.max(...lens), 'max ms', Math.round(Math.max(...ms)))
  expect(Math.max(...lens)).toBeLessThanOrEqual(24)
})
