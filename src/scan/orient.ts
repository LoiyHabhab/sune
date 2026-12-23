/** Repairs faces that were held turned: finds in-plane rotations of the six captures that make a real cube. */
import { FACES, type Face, type Facelets } from '../core/cube'
import { CENTERS, CORNERS, EDGES, checkCube } from '../core/pieces'
import { classifyCube, closeEnough, neutralise, readingCost, roughColor, type RGB } from './color'
import { cheapestLegalCube } from './legal'

/** TURNED[r][p]: which captured tile belongs at position p once the capture is turned r quarters clockwise. */
export const TURNED: readonly (readonly number[])[] = (() => {
  const out = [[0, 1, 2, 3, 4, 5, 6, 7, 8]]
  for (let r = 1; r < 4; r++) out.push(out[r - 1].map((_, p) => out[r - 1][(2 - (p % 3)) * 3 + Math.floor(p / 3)]))
  return out
})()

/** Turn each face of a state clockwise in place by rotations[face] quarters. */
export const turnFaces = (s: Facelets, rotations: readonly number[]): Facelets =>
  Array.from({ length: 54 }, (_, i) => { const f = Math.floor(i / 9); return s[f * 9 + TURNED[rotations[f]][i % 9]] }).join('')

export interface Candidate { facelets: Facelets; rotations: number[]; corrections: number }
export interface OrientResult {
  /** unique: one real cube fits. ambiguous: several different ones do. none: no rotation helps. */
  status: 'unique' | 'ambiguous' | 'none'
  /** Fewest corrections first, one entry per distinct cube. */
  candidates: Candidate[]
}

const faceOf = (sticker: number) => Math.floor(sticker / 9)
/** Pieces as sorted colour sets; a corner's cyclic order is left to checkCube, which has the last word. */
const PIECES: readonly (readonly number[])[] = [...EDGES, ...CORNERS]
const REAL = new Set(PIECES.map((p) => p.reduce((m, s) => m | (1 << faceOf(s)), 0)))
const ROTATIONS = Array.from({ length: 4096 }, (_, n) => [0, 2, 4, 6, 8, 10].map((b) => (n >> b) & 3))
  .map((r) => ({ r, n: r.filter(Boolean).length })).sort((a, b) => a.n - b.n)
const SLOTS = PIECES.map((slot) => ({ slot, faces: slot.map(faceOf) }))

/** `s` has faces sorted by centre colour, each turned in-plane by an unknown amount. */
export function orientFaces(s: Facelets): OrientResult {
  const bit = Array.from(s, (c) => 1 << FACES.indexOf(c as Face))
  if (!/^[URFDLB]{54}$/.test(s) || CENTERS.some((c, f) => s[c] !== FACES[f])) return { status: 'none', candidates: [] }
  // For every slot, which rotations of its faces show a real piece there.
  const fits = SLOTS.map(({ slot, faces }) => Uint8Array.from({ length: 4 ** slot.length }, (_, n) => {
    let m = 0
    slot.forEach((st, k) => { m |= bit[faces[k] * 9 + TURNED[(n >> (2 * k)) & 3][st % 9]] })
    return REAL.has(m) ? 1 : 0
  }))
  const seen = new Map<Facelets, Candidate>()
  for (const { r, n } of ROTATIONS) {
    let ok = true
    for (let i = 0; ok && i < SLOTS.length; i++) {
      const f = SLOTS[i].faces
      ok = fits[i][r[f[0]] | (r[f[1]] << 2) | (f.length > 2 ? r[f[2]] << 4 : 0)] === 1
    }
    if (!ok) continue
    const facelets = turnFaces(s, r)
    if (!seen.has(facelets) && checkCube(facelets).ok) seen.set(facelets, { facelets, rotations: r, corrections: n })
  }
  const candidates = [...seen.values()]
  return { status: candidates.length > 1 ? 'ambiguous' : candidates.length ? 'unique' : 'none', candidates }
}

export interface ScanResult {
  facelets: Facelets
  confidence: number[]
  /** source[i]: which capture became face i. */
  source: number[]
  /** Quarter turns clockwise applied to each face. */
  rotations: number[]
  legal: boolean
  /** Another real cube explains the scan about as well: ask the person to check how faces were held. */
  ambiguous: boolean
}

/** What a wrongly held face costs, in the units of CubeReading.cost. */
const TURN_COST = 5

/**
 * The colours as each sticker was named live, if turning whole sides makes exactly one real cube of
 * them. A misread sticker practically never leaves a cube possible, so such a reading is settled.
 */
function settled(captures: readonly (readonly RGB[])[], order: readonly Face[]): ScanResult | null {
  const fix = neutralise(captures.flat()), lit = captures.map((c) => c.map(fix))
  const known = Object.fromEntries(order.map((f, i) => [f, lit[i][4]]))
  const source = FACES.map((f) => order.indexOf(f))
  const facelets = source.map((s, f) => lit[s].map((c, i) => (i === 4 ? FACES[f] : roughColor(c, known).face)).join('')).join('')
  if (source.some((s, f) => s < 0 || roughColor(lit[s][4], {}).face !== FACES[f])) return null
  const { status, candidates } = orientFaces(facelets)
  if (status === 'none' || (status === 'ambiguous' && candidates[0].corrections)) return null
  const { facelets: cube, rotations } = candidates[0]
  return { facelets: cube, confidence: Array(54).fill(1) as number[], source, rotations, legal: true, ambiguous: false }
}

/** Colours and face rotations settled together. `captures` are six faces of nine samples in any order. */
export function resolveScan(captures: readonly (readonly RGB[])[], order?: readonly Face[]): ScanResult {
  const live = order && settled(captures, order)
  if (live) return live
  const read = classifyCube(captures, { order, legal: false })
  const { source, cost } = read
  const finish = (facelets: Facelets, rotations: number[], legal: boolean, ambiguous: boolean): ScanResult => {
    const before = turnFaces(read.facelets, rotations)
    const confidence = Array.from({ length: 54 }, (_, i) => {
      const f = faceOf(i), c = read.confidence[f * 9 + TURNED[rotations[f]][i % 9]]
      return before[i] === facelets[i] ? c : Math.min(c, 0.2)
    })
    return { facelets, confidence, source, rotations, legal, ambiguous }
  }
  const asHeld = [0, 0, 0, 0, 0, 0]
  if (checkCube(read.facelets).ok) return finish(read.facelets, asHeld, true, false)

  // Lower bound for every rotation: each slot takes its cheapest piece, ignoring repeats and parity.
  const bounds = SLOTS.map(({ slot, faces }) => Float64Array.from({ length: 4 ** slot.length }, (_, n) => {
    const at = slot.map((st, k) => (faces[k] * 9 + TURNED[(n >> (2 * k)) & 3][st % 9]) * 6)
    let min = Infinity
    for (const { slot: piece } of slot.length === 3 ? SLOTS.slice(12) : SLOTS.slice(0, 12)) {
      for (let o = 0; o < slot.length; o++) {
        let c = 0
        for (let k = 0; k < slot.length; k++) c += cost[at[(k + o) % slot.length] + faceOf(piece[k])]
        if (c < min) min = c
      }
    }
    return min
  }))
  const centres = CENTERS.reduce((t, c, f) => t + cost[c * 6 + f], 0)
  const queue = ROTATIONS.map(({ r, n }) => {
    let bound = centres + n * TURN_COST
    for (let i = 0; i < SLOTS.length; i++) {
      const f = SLOTS[i].faces
      bound += bounds[i][r[f[0]] | (r[f[1]] << 2) | (f.length > 2 ? r[f[2]] << 4 : 0)]
    }
    return { r, n, bound }
  }).sort((a, b) => a.bound - b.bound).slice(0, 24)

  const plain = readingCost(cost, read.facelets)
  const found: { facelets: Facelets; r: number[]; total: number }[] = []
  for (const { r, n, bound } of queue) {
    if (found.length && bound > Math.min(...found.map((x) => x.total)) + 6) break
    const turned = new Float64Array(324)
    for (let i = 0; i < 54; i++) {
      const f = faceOf(i), from = (f * 9 + TURNED[r[f]][i % 9]) * 6
      for (let c = 0; c < 6; c++) turned[i * 6 + c] = cost[from + c]
    }
    const { facelets } = cheapestLegalCube(turned)
    const before = turnFaces(read.facelets, r)
    const changed = [...facelets].filter((c, i) => c !== before[i]).length
    const colour = readingCost(turned, facelets)
    if (closeEnough(colour - plain, changed)) found.push({ facelets, r, total: colour + n * TURN_COST })
  }
  if (!found.length) return finish(read.facelets, asHeld, false, false)
  found.sort((a, b) => a.total - b.total)
  const rival = found.find((x) => x.facelets !== found[0].facelets)
  return finish(found[0].facelets, found[0].r, true, !!rival && rival.total - found[0].total < 6)
}
