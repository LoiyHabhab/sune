import { FACES, STICKERS, applyAlg, type Facelets, type Move, type Perm } from './cube'

/** Sticker indices grouped by cubie: 8 corners (U/D sticker first, then clockwise) and 12 edges. Kociemba numbering. */
export const CORNERS: readonly (readonly number[])[] = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
] // URF UFL ULB UBR DFR DLF DBL DRB
export const EDGES: readonly (readonly number[])[] = [
  [5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25], [30, 43], [34, 52],
  [23, 12], [21, 41], [50, 39], [48, 14],
] // UR UF UL UB DR DF DL DB FR FL BL BR
export const CENTERS = [4, 13, 22, 31, 40, 49] as const

export interface CubieState { cp: number[]; co: number[]; ep: number[]; eo: number[] }

export type CheckResult = { ok: true; cubies: CubieState } | { ok: false; reason: string; stickers: number[] }

const COLOR_NAMES: Record<string, string> = { U: 'white', R: 'red', F: 'green', D: 'yellow', L: 'orange', B: 'blue' }
const names = (letters: string) => [...letters].map((c) => COLOR_NAMES[c]).join('/')
const parity = (p: readonly number[]) => {
  let n = 0
  for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) if (p[i] > p[j]) n ^= 1
  return n
}

/** Read a cube held white up, green front, and say in plain words why it is impossible if it is. */
export function checkCube(s: Facelets): CheckResult {
  const fail = (reason: string, stickers: number[] = []): CheckResult => ({ ok: false, reason, stickers })
  if (!/^[URFDLB]{54}$/.test(s)) return fail('Some stickers have no colour yet.', [...s].flatMap((c, i) => (/[URFDLB]/.test(c) ? [] : [i])))
  if (CENTERS.some((c, f) => s[c] !== FACES[f])) return fail('The centres are not in the standard arrangement (white up, green front).', [...CENTERS])
  for (const f of FACES) {
    const n = s.split(f).length - 1
    if (n !== 9) return fail(`There are ${n} ${COLOR_NAMES[f]} stickers. A cube has exactly 9.`, [...s].flatMap((c, i) => (c === f ? [i] : [])))
  }
  const cp: number[] = [], co: number[] = [], ep: number[] = [], eo: number[] = []
  for (const slot of CORNERS) {
    const c = slot.map((i) => s[i])
    const o = c.findIndex((x) => x === 'U' || x === 'D')
    const id = o < 0 ? -1 : CORNERS.findIndex((h) => h.every((i, k) => FACES[Math.floor(i / 9)] === c[(o + k) % 3]))
    if (id < 0) return fail(`No real corner is ${names(c.join(''))}. One of these three stickers was misread.`, [...slot])
    if (cp.includes(id)) return fail(`The ${names(c.join(''))} corner appears twice.`, [...slot, ...CORNERS[cp.indexOf(id)]])
    cp.push(id); co.push(o)
  }
  for (const slot of EDGES) {
    const [a, b] = slot.map((i) => s[i])
    const id = EDGES.findIndex(([p, q]) => {
      const x = FACES[Math.floor(p / 9)], y = FACES[Math.floor(q / 9)]
      return (x === a && y === b) || (x === b && y === a)
    })
    if (id < 0) return fail(`No real edge is ${names(a + b)}. One of these two stickers was misread.`, [...slot])
    if (ep.includes(id)) return fail(`The ${names(a + b)} edge appears twice.`, [...slot, ...EDGES[ep.indexOf(id)]])
    ep.push(id); eo.push(FACES[Math.floor(EDGES[id][0] / 9)] === a ? 0 : 1)
  }
  if (co.reduce((a, b) => a + b) % 3) return fail('One corner is twisted in place. Recheck the corners, or twist one on the real cube.')
  if (eo.reduce((a, b) => a + b) % 2) return fail('One edge is flipped. Recheck the edges, or the cube was reassembled wrongly.')
  if (parity(cp) !== parity(ep)) return fail('Two pieces are swapped, which turning can never cause. Recheck the scan, or the cube was reassembled wrongly.')
  return { ok: true, cubies: { cp, co, ep, eo } }
}

export function cubiesToFacelets({ cp, co, ep, eo }: CubieState): Facelets {
  const out = Array.from({ length: 54 }, (_, i) => FACES[Math.floor(i / 9)] as string)
  CORNERS.forEach((slot, i) => slot.forEach((_, k) => { out[slot[(k + co[i]) % 3]] = FACES[Math.floor(CORNERS[cp[i]][k] / 9)] }))
  EDGES.forEach((slot, i) => slot.forEach((_, k) => { out[slot[(k + eo[i]) % 2]] = FACES[Math.floor(EDGES[ep[i]][k] / 9)] }))
  return out.join('')
}

/** Whole-cube rotation that brings the state to white up, green front. */
export function normalizeRotation(s: Facelets): Move[] {
  for (const a of [[], ['x'], ['x2'], ["x'"], ['z'], ["z'"]]) for (const b of [[], ['y'], ['y2'], ["y'"]]) {
    const r = applyAlg(s, [...a, ...b])
    if (r[4] === 'U' && r[22] === 'F') return [...a, ...b]
  }
  throw new Error('Impossible centres')
}

/** Which home sticker sits at each position. Input must be a valid cube held white up, green front. */
export function identify(s: Facelets): Perm {
  const check = checkCube(s)
  if (!check.ok) throw new Error(check.reason)
  const { cp, co, ep, eo } = check.cubies
  const out = Uint8Array.from({ length: 54 }, (_, i) => i)
  CORNERS.forEach((slot, i) => slot.forEach((_, k) => { out[slot[(k + co[i]) % 3]] = CORNERS[cp[i]][k] }))
  EDGES.forEach((slot, i) => slot.forEach((_, k) => { out[slot[(k + eo[i]) % 2]] = EDGES[ep[i]][k] }))
  return out
}

export const colorsOf = (p: Perm): Facelets => Array.from(p, (i) => STICKERS[i].face).join('')

const permute = (n: number, rnd: () => number) => {
  const a = Array.from({ length: n }, (_, i) => i)
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] }
  return a
}

/** Uniformly random solvable cube, the way competition scrambles are chosen. */
export function randomCube(rnd: () => number = Math.random): Facelets {
  const cp = permute(8, rnd), ep = permute(12, rnd)
  if (parity(cp) !== parity(ep)) [ep[0], ep[1]] = [ep[1], ep[0]]
  const co = Array.from({ length: 7 }, () => Math.floor(rnd() * 3))
  co.push((3 - (co.reduce((a, b) => a + b) % 3)) % 3)
  const eo = Array.from({ length: 11 }, () => Math.floor(rnd() * 2))
  eo.push(eo.reduce((a, b) => a + b) % 2)
  return cubiesToFacelets({ cp, co, ep, eo })
}
