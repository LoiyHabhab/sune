import { describe, expect, it } from 'vitest'
import { SOLVED, applyAlg, invertAlg, isSolved } from '../src/core/cube'
import { checkCube, normalizeRotation } from '../src/core/pieces'
import { CHALLENGES, turnsUsed } from '../src/data/challenges'

describe('challenges', () => {
  it('start from a real cube that is not finished yet, and the answer finishes it within the turns asked', () => {
    for (const c of CHALLENGES) for (let n = 0; n < 60; n++) {
      const { start, answer } = c.begin(), flat = applyAlg(start, normalizeRotation(start))
      expect(checkCube(flat).ok, c.id).toBe(true)
      expect(c.done(start), c.id).toBe(false)
      if (answer) { expect(c.done(applyAlg(start, answer)), c.id).toBe(true); expect(turnsUsed(answer), c.id).toBeLessThanOrEqual(c.turns) }
      if (c.group !== 'pattern') expect(c.done(SOLVED), c.id).toBe(true)
    }
  })
  it('accept a pattern however the cube is held or whichever side it was started from, and nothing near it', () => {
    for (const c of CHALLENGES.filter((x) => x.group === 'pattern')) {
      const alg = c.begin().answer!
      for (const r of ['x', "y'", 'z2', 'x y']) {
        expect(c.done(applyAlg(SOLVED, [...alg, ...r.split(' ')])), c.id).toBe(true)
        expect(c.done(applyAlg(SOLVED, [...r.split(' '), ...alg])), c.id).toBe(true)
      }
      expect(c.done(applyAlg(SOLVED, alg.slice(0, -1))), c.id).toBe(false)
      expect(c.done(applyAlg(SOLVED, [...alg, 'R'])), c.id).toBe(false)
    }
  })
  it('leave only the last layer to solve', () => {
    const two = CHALLENGES.find((c) => c.id === 'step-two')!
    for (const id of ['step-pll', 'step-last']) for (let n = 0; n < 60; n++) { const { start } = CHALLENGES.find((c) => c.id === id)!.begin(); expect(two.done(start)).toBe(true); expect(isSolved(start)).toBe(false) }
  })
  it('count turns the way people do', () => {
    expect(turnsUsed(['U', 'U'])).toBe(1); expect(turnsUsed(['U', "U'"])).toBe(0); expect(turnsUsed(['M2', 'x', 'R'])).toBe(3)
    expect(turnsUsed(invertAlg("R U R'"))).toBe(3)
  })
})
