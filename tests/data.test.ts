import { describe, expect, it } from 'vitest'
import { SOLVED, applyAlg, invertAlg, isRotation, isSolved, parseAlg, type Facelets } from '../src/core/cube'
import { CORNERS, EDGES, checkCube, type CubieState } from '../src/core/pieces'
import { ALGS, algById } from '../src/data/algs'
import { METHODS } from '../src/data/methods'
import { TRIGGERS } from '../src/data/notation'
import { inWords } from '../src/ui/words'
import { ROADMAP } from '../src/data/roadmap'

/** Solved, held yellow up and green front. */
const HOME = applyAlg(SOLVED, 'z2')
const AUF = ['', 'U', 'U2', "U'"]
const TURNS = ['', 'y', 'y2', "y'"]
const HOLDS = ['', 'x', 'x2', "x'", 'z', "z'"].flatMap((a) => TURNS.map((b) => applyAlg(HOME, `${a} ${b}`)))

/** The state an algorithm solves, held yellow up and green front, whatever rotation the algorithm ends in. */
function caseOf(alg: string): Facelets {
  const s = HOLDS.map((h) => applyAlg(h, invertAlg(alg))).find((c) => c[4] === 'D' && c[22] === 'F')
  if (!s) throw new Error(`No hold for ${alg}`)
  return s
}
/** Undo the whole-cube rotation so that a state can be compared with HOME. */
const upright = (s: Facelets) => ['', 'x', 'x2', "x'", 'z', "z'"].flatMap((a) => TURNS.map((b) => applyAlg(s, `${a} ${b}`))).find((c) => c[4] === 'D' && c[22] === 'F')!
const cubies = (s: Facelets): CubieState => {
  const r = checkCube(applyAlg(s, 'z2'))
  if (!r.ok) throw new Error(r.reason)
  return r.cubies
}

const same = (s: Facelets, stickers: readonly number[]) => stickers.every((i) => s[i] === HOME[i])
const TOP_SIDES = [18, 19, 20, 9, 10, 11, 45, 46, 47, 36, 37, 38]
const LAST_LAYER = [0, 1, 2, 3, 4, 5, 6, 7, 8, ...TOP_SIDES]
const FIRST_TWO = Array.from({ length: 54 }, (_, i) => i).filter((i) => !LAST_LAYER.includes(i))
const CROSS = [31, ...EDGES.slice(4, 8).flat(), 13, 22, 40, 49]
const FR_SLOT = [...CORNERS[4], ...EDGES[8]]
const TOP_YELLOW = [0, 1, 2, 3, 4, 5, 6, 7, 8]

const f2lSolved = (s: Facelets) => same(s, FIRST_TWO)
const topYellow = (s: Facelets) => same(s, TOP_YELLOW)
const solvedUpToAuf = (s: Facelets) => AUF.some((u) => isSolved(applyAlg(s, u)))

/** Only the FR corner and edge: everything that is not one of those two pieces becomes '.'. */
function pairView(s: Facelets): string {
  const out = Array<string>(54).fill('.')
  const colours = (p: readonly number[]) => p.map((i) => s[i]).sort().join('')
  for (const p of CORNERS) if (colours(p) === 'FLU') p.forEach((i) => { out[i] = s[i] })
  for (const p of EDGES) if (colours(p) === 'FL') p.forEach((i) => { out[i] = s[i] })
  return out.join('')
}
const least = (xs: string[]) => [...xs].sort()[0]
const f2lKey = (s: Facelets) => least(AUF.map((u) => pairView(applyAlg(s, u))))
const orientation = (s: Facelets) => LAST_LAYER.map((i) => (s[i] === 'D' ? 'D' : '.')).join('')
const ollKey = (s: Facelets) => least(AUF.map((u) => orientation(applyAlg(s, u))))
/** Turning the top before or after the case makes no difference to which PLL it is. */
const RECOLOUR = 'FLBR'
const pllKey = (s: Facelets) => least(AUF.flatMap((u) => {
  const t = applyAlg(s, u)
  return [0, 1, 2, 3].map((k) => TOP_SIDES.map((i) => RECOLOUR[(RECOLOUR.indexOf(t[i]) + k) % 4]).join(''))
}))
const KEY = { f2l: f2lKey, oll: ollKey, pll: pllKey }

const F2L = ALGS.filter((c) => c.set === 'f2l')
const OLL = ALGS.filter((c) => c.set === 'oll')
const PLL = ALGS.filter((c) => c.set === 'pll')

/**
 * First algorithm listed for each case number in an independent collection:
 * github.com/spencerchubb/cubingapp (MIT), src/routes/algorithms/algs/{F2L,OLL,PLL}.json, read December 2026.
 * A right algorithm under the wrong number would pass every other test in this file.
 */
const PUBLISHED = {
  f2l: `
U R U' R'
F R' F' R
F' U' F
R U R'
U' R U R' U2 R U' R'
U' r U' R' U R U r'
U' R U2 R' U' R U2 R'
y' R' U2 R U R' U2 R y
U' R U' R' U F' U' F
U' R U R' U R U R'
U' R U2 R' U F' U' F
R U' R' U R U' R' U2 R U' R'
y' U R' U R U' R' U' R y
U' R U' R' U R U R'
R U R' U2 R U' R' U R U' R'
R U' R' U2 F' U' F
R U2 R' U' R U R'
y' R' U2 R U R' U' R y
U R U2 R' U R U' R'
U' R U' R2 F R F' R U' R'
U R U R' U R U' R'
r U' r' U2 r U r'
U R U' R' U' R U' R' U R U' R'
U' R U R2 F R F' R U' R'
U' R' F R F' R U R'
U R U' R' F R' F' R
R U' R' U R U' R'
R U R' U' F R' F' R
R' F R F' U R U' R'
R U R' U' R U R'
U' R' F R F' R U' R'
U R U' R' U R U' R' U R U' R'
U' R U' R' U2 R U' R'
U R U R' U2 R U R'
U' R U R' U F' U' F
U F' U' F U' R U R'
R2 U2 F R2 F' U2 R' U R'
R U' R' U' R U R' U2 R U' R'
R U' R' U R U2 R' U R U' R'
r U' r' U2 r U r' R U R'
R U' R' r U' r' U2 r U r'`,
  oll: `
R U2 R2 F R F' U2 R' F R F'
r U r' U2 R U2 R' U2 r U' r'
R' F2 R2 U2 R' F R U2 R2 F2 R
R' F2 R2 U2 R' F' R U2 R2 F2 R
r' U2 R U R' U r
r U2 R' U' R U' r'
r U R' U R U2 r'
r' U' R U' R' U2 r
R U R' U' R' F R2 U R' U' F'
R U R' U R' F R F' R U2 R'
S R U R' U R U2 R' U2 S'
S R' U' R U' R' U2 R U2 S'
F U R U' R2 F' R U R U' R'
R' F R U R' F' R F U' F'
l' U' l L' U' L U l' U l
r U r' R U R' U' r U' r'
F R' F' R U S' R U' R' S
R U2 R2 F R F' U2 M' U R U' r'
S' R U R' S U' R' F R F'
S R' U' R U R U R U' R' S'
R U R' U R U' R' U R U2 R'
R U2 R2 U' R2 U' R2 U2 R
R2 D R' U2 R D' R' U2 R'
r U R' U' r' F R F'
F' r U R' U' r' F R
R U2 R' U' R U' R'
R U R' U R U2 R'
R' F R S R' F' R S'
r2 D' r U r' D r2 U' r' U' r
r' D' r U' r' D r2 U' r' U r U r'
R' U' F U R U' R' F' R
S R U R' U' R' F R f'
R U R' U' R' F R F'
f R f' U' r' U' R U M'
R U2 R2 F R F' R U2 R'
R U R' F' R U R' U' R' F R U' R' F R F'
F R U' R' U' R U R' F'
R U R' U R U' R' U' R' F R F'
f' r U r' U' r' F r S
R' F R U R' U' F' U R
R U R' U R U2 R' F R U R' U' F'
R' U' R U' R' U2 R F R U R' U' F'
R' U' F' U F R
F U R U' R' F'
F R U R' U' F'
R' U' R' F R F' U R
F' L' U' L U L' U' L U F
F R U R' U' R U R' U' F'
r U' r2 U r2 U r2 U' r
r' U r2 U' r2 U' r2 U r'
F U R U' R' U R U' R' F'
R' F' U' F U' R U R' U R
r' U' R U' R' U R U' R' U2 r
r U R' U R U' R' U R U2 r'
R' F U R U' R2 F' R2 U R' U' R
r U r' U R U' R' U R U' R' r U' r'
S R' F R S' R' F' R`,
  pll: `
aa: x R' U R' D2 R U' R' D2 R2 x'
ab: x R2 D2 R U R' D2 R U' R x'
e: x' R U' R' D R U R' D' R U R' D R U' R' D' x
f: R' U' F' R U R' U' R' F R2 U' R' U' R U R' U R
ga: R2 U R' U R' U' R U' R2 D U' R' U R D'
gb: R' U' R U D' R2 U R' U R U' R U' R2 D
gc: R2 F2 R U2 R U2 R' F R U R' U' R' F R2
gd: R U R' U' D R2 U' R U' R' U R' U R2 D'
h: M2 U' M2 U2 M2 U' M2
ja: x R2 F R F' R U2 r' U r U2 x'
jb: R U R' F' R U R' U' R' F R2 U' R' U'
na: R U R' U R U R' F' R U R' U' R' F R2 U' R' U2 R U' R'
nb: r' D' F r U' r' F' D r2 U r' U' r' F r F'
ra: R U' R' U' R U R D R' U' R D' R' U2 R' U'
rb: R' U2 R U2 R' F R U R' U' R' F' R2
t: R U R' U' R' F R2 U' R' U' R U R' F'
ua: M2 U M U2 M' U M2
ub: M2 U' M U2 M' U' M2
v: R' U R' U' R D' R' D R' U D' R2 U' R2 D R2
y: F R U' R' U' R U R' F' R U R' U' R' F R F'
z: M2 U' M2 U' M' U2 M2 U2 M' U2`,
}
const lines = (s: string) => s.trim().split('\n')

describe('every case', () => {
  it('has the expected ids', () => {
    expect(F2L.map((c) => c.id)).toEqual(Array.from({ length: 41 }, (_, i) => `f2l-${i + 1}`))
    expect(OLL.map((c) => c.id)).toEqual(Array.from({ length: 57 }, (_, i) => `oll-${i + 1}`))
    expect(PLL.map((c) => c.id).sort()).toEqual('aa ab e f ga gb gc gd h ja jb na nb ra rb t ua ub v y z'.split(' ').map((n) => `pll-${n}`))
    expect(algById('oll-27')?.alg).toBe("R U R' U R U2 R'")
    expect(algById('nope')).toBeUndefined()
  })
  it.each(ALGS.map((c) => [c.id, c] as const))('%s: alg ends in the hold it started from', (_, c) => {
    const start = applyAlg(HOME, invertAlg(c.alg))
    expect([start[4], start[22]]).toEqual(['D', 'F'])
    expect(applyAlg(start, c.alg)).toBe(HOME)
  })
  it.each(ALGS.map((c) => [c.id, c] as const))('%s: no turn is split in two', (_, c) => {
    for (const alg of [c.alg, ...(c.alts ?? [])]) {
      const m = parseAlg(alg)
      m.forEach((x, i) => expect(x[0], alg).not.toBe(m[i + 1]?.[0]))
    }
  })
  it.each(ALGS.flatMap((c) => (c.alts ?? []).map((a) => [c.id, a, c] as const)))('%s: %s solves the pictured case', (_, alt, c) => {
    const end = upright(applyAlg(caseOf(c.alg), alt))
    expect(KEY[c.set](caseOf(alt))).toBe(KEY[c.set](caseOf(c.alg)))
    expect(f2lSolved(end)).toBe(true)
    if (c.set !== 'f2l') expect(topYellow(end)).toBe(true)
    if (c.set === 'pll') expect(solvedUpToAuf(end)).toBe(true)
  })
  it('agrees with an independently published numbering', () => {
    lines(PUBLISHED.f2l).forEach((alg, i) => expect(f2lKey(caseOf(alg)), `f2l-${i + 1}`).toBe(f2lKey(caseOf(F2L[i].alg))))
    lines(PUBLISHED.oll).forEach((alg, i) => expect(ollKey(caseOf(alg)), `oll-${i + 1}`).toBe(ollKey(caseOf(OLL[i].alg))))
    for (const l of lines(PUBLISHED.pll)) {
      const [id, alg] = l.split(': ')
      expect(pllKey(caseOf(alg)), id).toBe(pllKey(caseOf(algById(`pll-${id}`)!.alg)))
    }
    expect([lines(PUBLISHED.f2l).length, lines(PUBLISHED.oll).length, lines(PUBLISHED.pll).length]).toEqual([41, 57, 21])
  })
})

describe('F2L', () => {
  it.each(F2L.map((c) => [c.id, c] as const))('%s disturbs only the FR pair and the last layer', (_, c) => {
    for (const alg of [c.alg, ...(c.alts ?? [])]) {
      const s = caseOf(alg)
      expect(same(s, CROSS)).toBe(true)
      expect(same(s, FIRST_TWO.filter((i) => !FR_SLOT.includes(i)))).toBe(true)
    }
  })
  it('covers every position of the pair exactly once', () => {
    const all = new Set<string>()
    const place = (slots: readonly (readonly number[])[], colours: string) => slots.flatMap((p) =>
      p.map((_, turn) => p.map((_, k) => [p[(k + turn) % p.length], colours[k]] as const)))
    // Clockwise colour order of the corner, read from its solved position.
    const corners = place([...CORNERS.slice(0, 4), CORNERS[4]], CORNERS[4].map((i) => HOME[i]).join(''))
    const edges = place([...EDGES.slice(0, 4), EDGES[8]], EDGES[8].map((i) => HOME[i]).join(''))
    for (const c of corners) for (const e of edges) {
      const s = Array<string>(54).fill('.')
      for (const [i, x] of [...c, ...e]) s[i] = x
      all.add(least(AUF.map((u) => applyAlg(s.join(''), u))))
    }
    expect(corners.length * edges.length).toBe(150)
    all.delete(f2lKey(HOME))
    expect(all.size).toBe(41)
    expect(new Set(F2L.map((c) => f2lKey(caseOf(c.alg))))).toEqual(all)
  })
  it('describes where the pieces are', () => {
    for (const c of F2L) {
      const s = pairView(caseOf(c.alg))
      const inSlot = s[29] !== '.'
      const white = inSlot ? { 29: 'Corner solved in its slot.', 26: 'Corner in the slot with white facing the front.', 15: 'Corner in the slot with white facing right.' }
        : { 8: 'white on top.', 20: 'white facing the front.', 9: 'white facing right.' }
      expect(inSlot || s[8] !== '.', c.id).toBe(true)
      expect(c.recognize, c.id).toContain(Object.entries(white).find(([i]) => s[+i] === 'U')![1])
      const at = { 5: 'Edge on the right', 7: 'Edge at the front', 3: 'Edge on the left', 1: 'Edge at the back' }
      const top = Object.entries(at).find(([i]) => s[+i] !== '.')
      expect(c.recognize, c.id).toContain(top ? top[1] : s[23] === 'F' ? 'Edge solved in the slot.' : 'Edge in the slot but flipped.')
      if (top) expect(c.recognize, c.id).toContain(s[+top[0]] === 'F' ? 'front colour (green) on top' : 'right colour (orange) on top')
    }
  })
  it('tips that point to an easier case are true', () => {
    for (const c of F2L) {
      const m = /^The first (\d+) moves set up case (\d)/.exec(c.tip ?? '')
      if (m) expect(f2lKey(applyAlg(caseOf(c.alg), parseAlg(c.alg).slice(0, +m[1]))), c.id).toBe(f2lKey(caseOf(F2L[+m[2] - 1].alg)))
    }
  })
})

/** Corner twists and edge flips of the four top pieces that a real cube can have. */
function orientationCases(): Map<string, number> {
  const count = new Map<string, number>()
  for (let c = 0; c < 81; c++) for (let e = 0; e < 16; e++) {
    const co = [0, 1, 2, 3].map((i) => Math.floor(c / 3 ** i) % 3), eo = [0, 1, 2, 3].map((i) => (e >> i) & 1)
    if (co.reduce((a, b) => a + b) % 3 || eo.reduce((a, b) => a + b) % 2) continue
    const s = Array<string>(54).fill('.')
    s[4] = 'D'
    co.forEach((o, i) => { s[CORNERS[i][o]] = 'D' })
    eo.forEach((o, i) => { s[EDGES[i][o]] = 'D' })
    const k = least(AUF.map((u) => orientation(applyAlg(s.join(''), u))))
    count.set(k, (count.get(k) ?? 0) + 1)
  }
  return count
}
const share = (n: number, total: number) => { expect(total % n).toBe(0); return `1/${total / n}` }

describe('OLL', () => {
  it.each(OLL.map((c) => [c.id, c] as const))('%s keeps the first two layers', (_, c) => {
    expect(f2lSolved(caseOf(c.alg))).toBe(true)
  })
  it('covers all 57 orientations exactly once, with the right odds', () => {
    const all = orientationCases()
    const total = [...all.values()].reduce((a, b) => a + b)
    expect(total).toBe(216)
    all.delete(ollKey(HOME))
    expect(all.size).toBe(57)
    expect(new Set(OLL.map((c) => ollKey(caseOf(c.alg))))).toEqual(new Set(all.keys()))
    for (const c of OLL) expect(c.odds, c.id).toBe(share(all.get(ollKey(caseOf(c.alg)))!, total))
  })
  it('group, front and right faces are described as they look', () => {
    const LOOK: Record<string, string> = { '...': 'nothing', DDD: 'a full bar', 'D.D': 'both corners (headlights)', 'DD.': 'the left and middle', '.DD': 'the middle and right', 'D..': 'the left only', '..D': 'the right only', '.D.': 'the middle only' }
    const seen = new Map<string, string>()
    for (const c of OLL) {
      const s = caseOf(c.alg)
      const look = (t: Facelets, p: number[]) => p.map((i) => (t[i] === 'D' ? 'D' : '.')).join('')
      expect(c.recognize, c.id).toContain(`Yellow on the front face: ${LOOK[look(s, [18, 19, 20])]}; on the right face: ${LOOK[look(s, [9, 10, 11])]}.`)
      const edges = [1, 3, 5, 7].filter((i) => s[i] === 'D').length
      expect(c.group === 'Dot' ? 0 : c.group === 'Cross' ? 4 : 2, c.id).toBe(edges)
      expect(c.group === 'Corners done' || c.id === 'oll-20', c.id).toBe([0, 2, 6, 8].every((i) => s[i] === 'D'))
      // The top, front and right faces are enough to tell all cases apart, from any side.
      for (const u of AUF) {
        const k = look(applyAlg(s, u), [0, 1, 2, 3, 5, 6, 7, 8, 18, 19, 20, 9, 10, 11])
        expect(seen.get(k) ?? c.id).toBe(c.id)
        seen.set(k, c.id)
      }
    }
  })
  it('mirror claims are true', () => {
    const swap: Record<string, string> = { R: 'L', L: 'R', r: 'l', l: 'r' }
    const mirror = (alg: string) => parseAlg(alg).map((m) => (/[Mx]/.test(m[0]) ? m : (swap[m[0]] ?? m[0]) + (m[1] === '2' ? '2' : m[1] ? '' : "'")))
    let n = 0
    for (const c of OLL) {
      const m = /irror shape of OLL (\d+)/.exec(c.tip ?? '')
      if (!m) continue
      n++
      expect(ollKey(caseOf(mirror(c.alg).join(' '))), c.id).toBe(ollKey(caseOf(algById(`oll-${m[1]}`)!.alg)))
    }
    expect(n).toBeGreaterThan(10)
  })
})

describe('PLL', () => {
  it.each(PLL.map((c) => [c.id, c] as const))('%s keeps the first two layers and the yellow top', (_, c) => {
    expect(f2lSolved(caseOf(c.alg)) && topYellow(caseOf(c.alg))).toBe(true)
  })
  it('covers all 21 permutations exactly once, with the right odds', () => {
    const perms = (xs: number[]): number[][] => (xs.length < 2 ? [xs] : xs.flatMap((x, i) => perms([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p])))
    const odd = (p: number[]) => p.flatMap((a, i) => p.slice(i + 1).filter((b) => a > b)).length % 2
    const count = new Map<string, number>()
    const P = perms([0, 1, 2, 3])
    for (const c of P) for (const e of P) {
      if (odd(c) !== odd(e)) continue
      const s = [...HOME]
      c.forEach((from, to) => CORNERS[to].forEach((i, k) => { s[i] = HOME[CORNERS[from][k]] }))
      e.forEach((from, to) => EDGES[to].forEach((i, k) => { s[i] = HOME[EDGES[from][k]] }))
      const k = pllKey(s.join(''))
      count.set(k, (count.get(k) ?? 0) + 1)
    }
    const total = [...count.values()].reduce((a, b) => a + b)
    expect(total).toBe(288)
    count.delete(pllKey(HOME))
    expect(count.size).toBe(21)
    expect(new Set(PLL.map((c) => pllKey(caseOf(c.alg))))).toEqual(new Set(count.keys()))
    for (const c of PLL) expect(c.odds, c.id).toBe(share(count.get(pllKey(caseOf(c.alg)))!, total))
  })
  const SIDES = [['front', [18, 19, 20]], ['right', [9, 10, 11]], ['back', [45, 46, 47]], ['left', [36, 37, 38]]] as const
  it('headlights, bars and pairs are where the text says', () => {
    for (const c of PLL) {
      const s = caseOf(c.alg)
      const [bars, lights, pairs] = [[1, 1], [1, 0], [0, 1]].map(([ends, middle]) => SIDES.filter(([, p]) => {
        const [a, b, d] = p.map((i) => s[i])
        return ends && middle ? a === b && b === d : ends ? a === d && a !== b : (a === b) !== (b === d)
      }).map(([n]) => n))
      const text = c.recognize
      for (const n of ['front', 'right', 'back', 'left'] as const) {
        if (new RegExp(`^Headlights on the ${n}`).test(text)) expect(lights, c.id).toEqual([n])
        if (text.includes(`full bar on the ${n}`) || text.includes(`full solved bar on the ${n}`)) expect(bars, c.id).toEqual([n])
      }
      if (/headlights on all four/i.test(text)) expect(lights.length, c.id).toBe(4)
      if (/no headlights/i.test(text)) expect(lights.length + bars.length, c.id).toBe(0)
      if (/one matching pair|only matching pair/.test(text)) expect(pairs.length, c.id).toBe(1)
      if (/^Every side has a matching pair/.test(text)) expect(pairs.length, c.id).toBe(4)
      if (/Two matching pairs|both the front and the back/.test(text)) expect(pairs.length, c.id).toBe(2)
    }
  })
  it('groups match what the case does', () => {
    for (const c of PLL) {
      const s = caseOf(c.alg)
      const at = (sets: readonly (readonly number[])[], n: number) => AUF.some((u) => sets.filter((p) => same(applyAlg(s, u), p)).length === n)
      const headlights = SIDES.filter(([, p]) => s[p[0]] === s[p[2]]).length
      const group = at(CORNERS.slice(0, 4), 4) ? 'Edges only' : at(EDGES.slice(0, 4), 4) ? 'Corners only' : headlights ? 'Adjacent corner swap' : 'Diagonal corner swap'
      expect(c.group, c.id).toBe(group)
    }
  })
})

describe('2-look subset', () => {
  const ids = (t: string) => ALGS.filter((c) => c.twoLook === t).map((c) => c.id)
  it('is the standard 16', () => {
    expect(ids('edges-orient')).toEqual(['oll-2', 'oll-44', 'oll-45'])
    expect(ids('corners-orient')).toEqual([21, 22, 23, 24, 25, 26, 27].map((n) => `oll-${n}`))
    expect(ids('corners-permute').sort()).toEqual(['pll-t', 'pll-y'])
    expect(ids('edges-permute').sort()).toEqual(['pll-h', 'pll-ua', 'pll-ub', 'pll-z'])
  })
  const byEdges = (n: number) => [...orientationCases().keys()].filter((k) => [1, 3, 5, 7].filter((i) => k[i] === 'D').length === n)
  /** Orientation keys as full states with grey elsewhere, so algorithms can act on them. */
  const asState = (k: string) => { const s = Array<string>(54).fill('.'); LAST_LAYER.forEach((i, n) => { s[i] = k[n] }); return s.join('') }
  it('the three edge algorithms make a cross from every dot, L and line', () => {
    for (const k of [...byEdges(0), ...byEdges(2)]) {
      const made = AUF.some((u) => ids('edges-orient').some((id) => {
        const s = applyAlg(applyAlg(asState(k), u), algById(id)!.alg)
        return [1, 3, 5, 7].every((i) => s[i] === 'D')
      }))
      expect(made, k).toBe(true)
    }
    expect([byEdges(0).length, byEdges(4).length]).toEqual([8, 8]) // seven cross cases and the solved top
  })
  it('T, Y and the four edge cases finish every PLL', () => {
    const edgesOnly = new Set(['h', 'z', 'ua', 'ub'].map((n) => pllKey(caseOf(algById(`pll-${n}`)!.alg))).concat(pllKey(HOME)))
    for (const c of PLL) {
      const s = caseOf(c.alg)
      expect(edgesOnly.has(pllKey(s)) || AUF.some((u) => ['pll-t', 'pll-y'].some((id) => edgesOnly.has(pllKey(applyAlg(applyAlg(s, u), algById(id)!.alg))))), c.id).toBe(true)
    }
  })
})

describe('method guides', () => {
  const stickersOf = (test: (x: number, y: number, z: number) => boolean) => {
    const at = (i: number) => { const f = Math.floor(i / 9), c = (i % 9) % 3 - 1, r = Math.floor((i % 9) / 3) - 1
      return ([[c, 1, r], [1, -r, -c], [c, -r, 1], [c, -1, -r], [-1, -r, c], [-c, -r, -1]] as const)[f] }
    return Array.from({ length: 54 }, (_, i) => i).filter((i) => { const [x, y, z] = at(i); return test(x, y, z) })
  }
  const firstLayer = stickersOf((_, y) => y === -1)
  const leftBlock = stickersOf((x, y) => x === -1 && y <= 0)
  const rightBlock = stickersOf((x, y) => x === 1 && y <= 0)
  const block222 = stickersOf((x, y, z) => x <= 0 && y <= 0 && z <= 0)
  const block223 = stickersOf((x, y) => x <= 0 && y <= 0)
  const edgesGood = (s: Facelets) => cubies(s).eo.every((o) => o === 0)
  const topCorners = CORNERS.slice(0, 4).flat(), topEdges = EDGES.slice(0, 4).flat()
  const cornersPlaced = (s: Facelets) => cubies(s).cp.every((c, i) => c === i)
  const topCross = (s: Facelets) => [1, 3, 5, 7].every((i) => s[i] === 'D')
  const upToAuf = (s: Facelets, stickers: number[]) => AUF.some((u) => same(applyAlg(s, u), stickers))
  const cross = (s: Facelets) => same(s, CROSS)
  const lse = [...EDGES.slice(0, 4), EDGES[4 + 1], EDGES[4 + 3]].map((p) => p[0])
  const done = (s: Facelets) => s === HOME
  const GOALS: Record<string, ((s: Facelets) => boolean)[]> = {
    beginner: [cross, (s) => same(s, firstLayer), f2lSolved, topCross, (s) => topCross(s) && same(s, topEdges), (s) => same(s, topEdges) && cornersPlaced(s), done],
    'cfop-4lll': [cross, f2lSolved, topCross, topYellow, (s) => topYellow(s) && upToAuf(s, topCorners), done],
    cfop: [cross, f2lSolved, topYellow, done],
    roux: [(s) => same(s, leftBlock), (s) => same(s, [...leftBlock, ...rightBlock]), (s) => upToAuf(s, topCorners),
      (s) => [...lse, 4, 31].every((i) => 'UD'.includes(s[i])), (s) => same(s, [...EDGES[0], ...EDGES[2], ...topCorners]), done],
    zz: [(s) => edgesGood(s) && same(s, [...EDGES[5], ...EDGES[7]]), f2lSolved, topYellow, done],
    petrus: [(s) => same(s, block222), (s) => same(s, block223), (s) => same(s, block223) && edgesGood(s), f2lSolved, topYellow, done],
    'two-phase': [(s) => { const c = cubies(s); return edgesGood(s) && c.co.every((o) => !o) && c.ep.slice(8).every((e) => e >= 8) }, done],
  }
  it('covers the methods asked for', () => expect(METHODS.map((m) => m.id).sort()).toEqual(Object.keys(GOALS).sort()))
  it.each(METHODS.map((m) => [m.id, m] as const))('%s: each stage reaches its goal and none is a no-op', (id, m) => {
    expect(GOALS[id].length).toBe(m.stages.length)
    let s = applyAlg(HOME, invertAlg(m.stages.map((x) => x.moves).join(' ')))
    expect([s[4], s[22]]).toEqual(['D', 'F'])
    m.stages.forEach((stage, i) => {
      expect(GOALS[id][i](s), `${stage.name} is already done`).toBe(false)
      s = applyAlg(s, stage.moves)
      expect(GOALS[id][i](s), stage.name).toBe(true)
    })
  })
  it('uses only the moves each stage promises', () => {
    const only = (id: string, stage: number, re: RegExp) => expect(parseAlg(METHODS.find((m) => m.id === id)!.stages[stage].moves).every((m) => re.test(m)), `${id} ${stage}`).toBe(true)
    only('roux', 1, /^[URrM]/); for (const i of [3, 4, 5]) only('roux', i, /^[MU]/)
    only('zz', 1, /^[RUL]/); only('petrus', 1, /^[URF]/); only('petrus', 3, /^[RU]/)
    only('two-phase', 1, /^([UD].?|[RLFB]2)$/)
  })
})

describe('roadmap and notation', () => {
  it('every case is taught exactly once', () => {
    const cases = ROADMAP.flatMap((r) => r.cases ?? [])
    expect([...cases].sort()).toEqual(ALGS.map((c) => c.id).sort())
    expect(ROADMAP.find((r) => r.id === 'two-look-ll')!.cases!.every((id) => algById(id)!.twoLook)).toBe(true)
  })
  it('parses, and says what the engine does', () => {
    for (const l of 'RLUDFBrludfbMESxyz') for (const t of ['', "'", '2']) { expect(parseAlg(l + t)).toHaveLength(1); expect(inWords(l + t).length).toBeGreaterThan(9) }
    expect([inWords('R'), inWords("R'"), inWords('L'), inWords('U'), inWords('D'), inWords('M')].map((x) => /(up|down|left|right)(,|$)/.exec(x)![1])).toEqual(['up', 'down', 'down', 'left', 'right', 'down'])
    const where = (move: string, face: string) => 'URFDLB'[Math.floor(applyAlg(SOLVED, move).split('').findIndex((c, i) => c === face && Math.floor(i / 9) !== 'URFDLB'.indexOf(face)) / 9)]
    // Front stickers go: up for R, down for L and M, left for U, right for D and E. Top stickers go right for F and S, left for B.
    expect(['R', 'L', 'M', 'U', 'D', 'E'].map((m) => where(m, 'F'))).toEqual(['U', 'D', 'D', 'L', 'R', 'R'])
    expect(['F', 'S', 'B'].map((m) => where(m, 'U'))).toEqual(['R', 'R', 'L'])
    expect(applyAlg(SOLVED, 'x')[4] + applyAlg(SOLVED, 'y')[22] + applyAlg(SOLVED, 'z')[4]).toBe('FRL')
  })
  it('triggers are what their notes say', () => {
    const t = (name: string) => TRIGGERS.find((x) => x.name === name)!.alg
    expect(isSolved(applyAlg(SOLVED, t('Righty trigger').concat(' ').repeat(6)))).toBe(true)
    for (const [a, b] of [['Righty trigger', 'Righty, reversed'], ['Sledgehammer', 'Hedgeslammer'], ['Sune', 'Antisune']]) expect(invertAlg(t(a)).join(' ')).toBe(t(b))
    expect(f2lKey(caseOf(t('Hedgeslammer')))).toBe(f2lKey(caseOf(F2L[1].alg)))
    expect(f2lKey(caseOf(t('Sledgehammer')))).toBe(f2lKey(caseOf(F2L[0].alg)))
    expect(ollKey(caseOf(t('Fat Sune')))).toBe(ollKey(caseOf(OLL[6].alg)))
    const n = caseOf(t('Niklas'))
    expect(f2lSolved(n) && same(n, EDGES.slice(0, 4).flat())).toBe(true)
  })
  it('steps have drills and algorithms have a sane length', () => {
    for (const r of ROADMAP) expect(r.drills.length, r.id).toBeGreaterThan(2)
    for (const c of ALGS) expect(parseAlg(c.alg).filter((m) => !isRotation(m)).length, c.id).toBeLessThanOrEqual(21)
  })
})
