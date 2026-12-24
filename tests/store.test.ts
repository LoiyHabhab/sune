import { describe, expect, it } from 'vitest'
import { SOLVED, applyAlg } from '../src/core/cube'
import { normalizeRotation, randomCube } from '../src/core/pieces'
import { CHALLENGES, stepsUntil } from '../src/data/challenges'
import { solve } from '../src/solver/solve'
import { NO_SOLVES, repair } from '../src/ui/store'

describe('saved data', () => {
  it('drops what is damaged and keeps the rest', () => {
    const good = { at: 1, ms: 61000, kind: 'real', scramble: '' }
    expect(repair('solves', [good, null, 5, { at: 2 }], NO_SOLVES)).toEqual([good])
    expect(repair('solves', { a: 1 }, NO_SOLVES)).toBe(NO_SOLVES)
    for (const bad of [null, 5, 'x', []]) expect(repair('challenges', bad, {})).toEqual({})
    expect(repair('challenges', { a: { stars: 2, turns: 1, ms: 5 }, b: null }, {})).toEqual({ a: { stars: 2, turns: 1, ms: 5 } })
    expect(repair('speed', 99, 1)).toBe(1); expect(repair('method', 'nope', 'beginner')).toBe('beginner')
    expect(repair('sound', 'yes', true)).toBe(true); expect(repair('sound', false, true)).toBe(false)
  })
  it('keeps only cubes that can exist', () => {
    const s = randomCube()
    expect(repair('cubes', { mine: s, example: 'U'.repeat(54), screen: 4 }, {})).toEqual({ mine: s })
  })
  it('keeps a scan only when every part is usable', () => {
    const side = Array(9).fill([1, 2, 3]), draft = { state: '.'.repeat(54), confidence: Array(54).fill(1), turned: [], ambiguous: false }
    const ok = { shots: { F: side }, draft, phase: 'capture', edited: false, source: 'camera' }
    expect(repair('scan', ok, null)).toEqual(ok)
    expect(repair('scan', { ...ok, shots: { F: [1] } }, null)).toBe(null)
    expect(repair('scan', { shots: {} }, null)).toBe(null)
  })
})

describe('help in step challenges', () => {
  it('finishes the challenge from the start and from anywhere else', () => {
    for (const c of CHALLENGES.filter((x) => x.group === 'steps')) for (let n = 0; n < 25; n++) {
      const from = n % 2 ? randomCube() : c.begin().start, now = applyAlg(from, normalizeRotation(from))
      const steps = stepsUntil(c.done, now, solve(now, c.help!).steps)
      const end = applyAlg(now, steps.flatMap((s) => s.moves))
      expect(c.done(end), c.id).toBe(true)
    }
    expect(stepsUntil(() => true, SOLVED, solve(randomCube(), 'cfop').steps)).toEqual([])
  })
})
