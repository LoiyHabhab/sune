import { expect, test } from 'vitest'
import { SOLVED, STICKERS, applyAlg, applyMove, invertAlg, isSolved, moveFromSpec, moveSpec, simplify } from '../src/core/cube'
import { CORNERS, EDGES, checkCube, colorsOf, cubiesToFacelets, identify, normalizeRotation, randomCube } from '../src/core/pieces'

const order = (a: string) => { let s = SOLVED, n = 0; do { s = applyAlg(s, a); n++ } while (s !== SOLVED); return n }

test('move group identities', () => {
  expect(order("R U R' U'")).toBe(6)
  expect(order('R U')).toBe(105)
  expect(order("R U R' U R U2 R'")).toBe(6)
  expect(order("R U R' U' R' F R2 U' R' U' R U R' F'")).toBe(2)
  expect(applyAlg(SOLVED, 'r')).toBe(applyAlg(SOLVED, "R M'"))
  expect(applyAlg(SOLVED, 'x')).toBe(applyAlg(SOLVED, "R M' L'"))
  expect(applyAlg(SOLVED, 'y')).toBe(applyAlg(SOLVED, "U E' D'"))
  expect(applyAlg(SOLVED, 'z')).toBe(applyAlg(SOLVED, "F S B'"))
})
test('R matches the published Kociemba facelets', () => {
  expect(applyMove(SOLVED, 'R')).toBe('UUFUUFUUFRRRRRRRRRFFDFFDFFDDDBDDBDDBLLLLLLLLLUBBUBBUBB')
})
test('piece tables describe single cubies', () => {
  for (const p of [...CORNERS, ...EDGES]) expect(new Set(p.map((i) => STICKERS[i].pos.join())).size).toBe(1)
})
test('random cubes round-trip', () => {
  for (let i = 0; i < 200; i++) {
    const s = randomCube(), c = checkCube(s)
    expect(c.ok).toBe(true)
    if (c.ok) expect(cubiesToFacelets(c.cubies)).toBe(s)
    expect(colorsOf(identify(s))).toBe(s)
  }
})
test('impossible cubes are explained', () => {
  const swap = (s: string, i: number, j: number) => { const a = [...s]; [a[i], a[j]] = [a[j], a[i]]; return a.join('') }
  expect(checkCube(swap(SOLVED, 7, 19))).toMatchObject({ ok: false, reason: expect.stringContaining('flipped') })
  expect(checkCube(swap(SOLVED, 10, 19))).toMatchObject({ ok: false, reason: expect.stringContaining('swapped') })
  expect(checkCube('U' + SOLVED.slice(1, 53) + 'U')).toMatchObject({ ok: false, reason: expect.stringContaining('10 white') })
})
test('helpers', () => {
  for (const m of ['R', "L'", 'M2', 'r', "u'", 'y']) { const { axis, layers, quarters } = moveSpec(m); expect(moveFromSpec(axis, layers, quarters)).toBe(m) }
  expect(simplify(['R', 'R', 'U', "U'", 'R'])).toEqual(["R'"])
  expect(isSolved(applyAlg(applyAlg(SOLVED, "R U2 F' M y"), invertAlg("R U2 F' M y")))).toBe(true)
  const s = applyAlg(randomCube(), "x y'"); const n = applyAlg(s, normalizeRotation(s)); expect(n[4] + n[22]).toBe('UF')
})
