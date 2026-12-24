import { describe, expect, it } from 'vitest'
import { SOLVED, applyAlg, isRotation, parseAlg, type Facelets, type Move } from '../src/core/cube'
import { normalizeRotation, randomCube } from '../src/core/pieces'
import { CHALLENGES, heldStill, nextOn, stepsUntil } from '../src/data/challenges'
import { solve } from '../src/solver/solve'
import { merge, pack, unpack, type Progress } from '../src/ui/backup'
import { commandsIn } from '../src/ui/voice'

describe('hands-free words', () => {
  it('finds every command in order, and nothing in other talk', () => {
    const said: [string, string][] = [['next', 'next'], ['Next next, next', 'next next next'], ['Okay next', 'next'], ['go back', 'back'], ['next go back', 'next back'], ['say that again', 'repeat'], ['repeat', 'repeat'], ['Re-peat', 'repeat'], ['repeat again', 'repeat'], ['stop', 'stop'], ['Done', 'next'], ['the back side clockwise', ''], ['context constructor', ''], ['', '']]
    for (const [a, b] of said) expect(commandsIn(a).map((w) => w.command).join(' '), a).toBe(b)
  })
})

describe('hints', () => {
  it('say the same turns without turning the whole cube', () => {
    const alg = parseAlg("x R U y' F M2 z2 L' D r")
    const still = heldStill(alg)
    expect(still.some(isRotation)).toBe(false); expect(still).toHaveLength(7)
    const a = applyAlg(SOLVED, alg), b = applyAlg(SOLVED, still)
    expect(applyAlg(a, normalizeRotation(a))).toBe(applyAlg(b, normalizeRotation(b)))
  })
  it('lead to the end when followed one at a time, from any position', () => {
    for (const c of CHALLENGES) for (let n = 0; n < 6; n++) {
      const { start, answer } = c.begin()
      let s: Facelets = c.help && n % 2 ? applyAlg(randomCube(), n % 3 ? [] : ['x']) : start, way: Move[] = answer ?? [], used = 0
      const from = s
      if (c.help) { const hold = normalizeRotation(s), now = applyAlg(s, hold); way = heldStill([...hold, ...stepsUntil(c.done, now, solve(now, c.help).steps).flatMap((x) => x.moves)]) }
      while (!c.done(s) && used++ < 200) { const m = nextOn(from, way, s); expect(m, c.id).not.toBeNull(); s = applyAlg(s, [m!]) }
      expect(c.done(s), c.id).toBe(true)
    }
  })
})

describe('backup', () => {
  const one: Progress = { solves: [{ at: 2, ms: 60000, kind: 'real', scramble: '' }], challenges: { a: { stars: 1, turns: 3, ms: 9 }, b: { stars: 3, turns: 1, ms: 5 } }, cases: { x: 'known' }, levels: ['l1'] }
  const two: Progress = { solves: [{ at: 1, ms: 50000, kind: 'virtual', scramble: 'R' }], challenges: { a: { stars: 2, turns: 2, ms: 20 }, b: { stars: 1, turns: 9, ms: 1 } }, cases: { x: 'learning', y: 'known' }, levels: ['l2'] }
  it('comes back as it was saved', () => expect(unpack(pack(one))).toEqual(one))
  it('adds to what is here, keeps the best, and can be repeated', () => {
    const m = merge(two, unpack(pack(one))!)
    expect(m.solves.map((s) => s.at)).toEqual([1, 2])
    expect(m.challenges).toEqual({ a: two.challenges.a, b: one.challenges.b })
    expect(m.cases).toEqual({ x: 'learning', y: 'known' }); expect(m.levels.sort()).toEqual(['l1', 'l2'])
    expect(merge(m, one)).toEqual(m)
  })
  it('refuses other files', () => { for (const t of ['', '[]', 'null', '{"app":"other","data":{}}', '{"app":"sune"}']) expect(unpack(t)).toBeNull() })
})
