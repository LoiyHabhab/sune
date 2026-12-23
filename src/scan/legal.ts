/**
 * Most likely legal cube, given what each sticker position could cost as each colour.
 * Exact: dynamic programming over "which pieces are used so far", with twist, flip and
 * permutation parity in the state, so every answer is a cube that turning can reach.
 */
import { FACES, type Facelets } from '../core/cube'
import { CORNERS, EDGES } from '../core/pieces'

/** cost[position * 6 + colour], colour in FACES order. */
export type StickerCost = Float64Array

const colorOf = (sticker: number) => Math.floor(sticker / 9)
const CORNER_COLORS = CORNERS.map((c) => c.map(colorOf))
const EDGE_COLORS = EDGES.map((e) => e.map(colorOf))
const BITS = Uint8Array.from({ length: 4096 }, (_, i) => i.toString(2).replace(/0/g, '').length)

interface Layer { total: number; pieces: number[]; turns: number[] }

/** Best arrangement for each permutation parity. `slots` stickers per piece: 3 for corners, 2 for edges. */
function arrange(slots: readonly (readonly number[])[], colors: number[][], cost: StickerCost): [Layer, Layer] {
  const n = slots.length, turns = slots[0].length, width = turns * 2, full = (1 << n) - 1
  const best = new Float64Array((full + 1) * width).fill(Infinity)
  const from = new Uint8Array((full + 1) * width)
  const price = new Float64Array(n * n * turns)
  slots.forEach((slot, s) => colors.forEach((piece, p) => {
    for (let o = 0; o < turns; o++) {
      let c = 0
      for (let k = 0; k < turns; k++) c += cost[slot[(k + o) % turns] * 6 + piece[k]]
      price[(s * n + p) * turns + o] = c
    }
  }))
  best[0] = 0
  for (let mask = 0; mask < full; mask++) {
    const slot = BITS[mask]
    for (let st = 0; st < width; st++) {
      const base = best[mask * width + st]
      if (base === Infinity) continue
      const twist = st >> 1, par = st & 1
      for (let p = 0; p < n; p++) {
        if (mask & (1 << p)) continue
        const par2 = par ^ (BITS[mask >> (p + 1)] & 1), to = (mask | (1 << p)) * width
        for (let o = 0; o < turns; o++) {
          const c = base + price[(slot * n + p) * turns + o]
          const at = to + ((twist + o) % turns) * 2 + par2
          if (c < best[at]) { best[at] = c; from[at] = p * turns + o }
        }
      }
    }
  }
  const trace = (parity: number): Layer => {
    const pieces: number[] = [], rot: number[] = []
    let mask = full, twist = 0, par = parity
    for (let s = n - 1; s >= 0; s--) {
      const f = from[mask * width + twist * 2 + par], p = Math.floor(f / turns), o = f % turns
      pieces[s] = p; rot[s] = o
      mask ^= 1 << p
      twist = (twist + turns - o) % turns
      par ^= BITS[mask >> (p + 1)] & 1
    }
    return { total: best[full * width + parity], pieces, turns: rot }
  }
  return [trace(0), trace(1)]
}

export function cheapestLegalCube(cost: StickerCost): { facelets: Facelets; total: number } {
  const corners = arrange(CORNERS, CORNER_COLORS, cost), edges = arrange(EDGES, EDGE_COLORS, cost)
  const parity = corners[0].total + edges[0].total <= corners[1].total + edges[1].total ? 0 : 1
  const out = Array.from({ length: 54 }, (_, i) => FACES[Math.floor(i / 9)] as string)
  const place = (slots: readonly (readonly number[])[], colors: number[][], l: Layer) => slots.forEach((slot, s) =>
    slot.forEach((_, k) => { out[slot[(k + l.turns[s]) % slot.length]] = FACES[colors[l.pieces[s]][k]] }))
  place(CORNERS, CORNER_COLORS, corners[parity])
  place(EDGES, EDGE_COLORS, edges[parity])
  return { facelets: out.join(''), total: corners[parity].total + edges[parity].total }
}
