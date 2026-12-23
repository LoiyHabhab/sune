/**
 * Kociemba's two-phase algorithm. Phase 1 brings the cube into the subgroup <U,D,R2,L2,F2,B2>,
 * phase 2 finishes inside it. Keeps searching for shorter answers until the time budget is spent.
 */
import { SOLVED, applyMove, type Facelets, type Move } from '../core/cube'
import { checkCube, type CubieState } from '../core/pieces'

const MOVES: Move[] = ['U', 'R', 'F', 'D', 'L', 'B'].flatMap((f) => [f, `${f}2`, `${f}'`])
/** Indices into MOVES that stay inside the phase 2 subgroup. */
const P2 = MOVES.flatMap((m, i) => (/^[UD]/.test(m) || m[1] === '2' ? [i] : []))
const cubies = (s: Facelets): CubieState => {
  const c = checkCube(s)
  if (!c.ok) throw new Error(c.reason)
  return c.cubies
}

const mul = (a: CubieState, b: CubieState): CubieState => ({
  cp: b.cp.map((i) => a.cp[i]),
  co: b.cp.map((i, k) => (a.co[i] + b.co[k]) % 3),
  ep: b.ep.map((i) => a.ep[i]),
  eo: b.ep.map((i, k) => (a.eo[i] + b.eo[k]) % 2),
})

const FACT = [1, 1, 2, 6, 24, 120, 720, 5040]
const rankPerm = (p: ArrayLike<number>, n: number) => {
  let r = 0
  for (let i = 0; i < n; i++) {
    let c = 0
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) c++
    r += c * FACT[n - 1 - i]
  }
  return r
}
const unrankPerm = (r: number, n: number) => {
  const pool = Array.from({ length: n }, (_, i) => i), out: number[] = []
  for (let i = n - 1; i >= 0; i--) { out.push(pool.splice(Math.floor(r / FACT[i]), 1)[0]); r %= FACT[i] }
  return out
}

const SLICE_RANK = new Int16Array(4096).fill(-1)
const SLICE_MASKS: number[] = []
for (let m = 4095; m >= 0; m--) {
  let bits = 0
  for (let i = 0; i < 12; i++) bits += (m >> i) & 1
  if (bits === 4) { SLICE_RANK[m] = SLICE_MASKS.length; SLICE_MASKS.push(m) }
} // rank 0 is mask 0xF00: slice edges in slice positions 8..11

const twistOf = (co: number[]) => { let r = 0; for (let i = 0; i < 7; i++) r = r * 3 + co[i]; return r }
const flipOf = (eo: number[]) => { let r = 0; for (let i = 0; i < 11; i++) r = r * 2 + eo[i]; return r }
const sliceOf = (ep: number[]) => { let m = 0; for (let i = 0; i < 12; i++) if (ep[i] >= 8) m |= 1 << i; return SLICE_RANK[m] }

interface Tables {
  mc: CubieState[]
  twist: Uint16Array; flip: Uint16Array; slice: Uint16Array
  corner: Uint16Array; edge: Uint16Array; slicePerm: Uint8Array
  pTwist: Int8Array; pFlip: Int8Array; pCorner: Int8Array; pEdge: Int8Array
}
let tables: Tables | null = null

function build(): Tables {
  const mc = MOVES.map((m) => cubies(applyMove(SOLVED, m)))
  const twist = new Uint16Array(2187 * 18), flip = new Uint16Array(2048 * 18), slice = new Uint16Array(495 * 18)
  for (let c = 0; c < 2187; c++) {
    const co = Array<number>(8); let r = c, sum = 0
    for (let i = 6; i >= 0; i--) { co[i] = r % 3; sum += co[i]; r = Math.floor(r / 3) }
    co[7] = (3 - (sum % 3)) % 3
    for (let m = 0; m < 18; m++) twist[c * 18 + m] = twistOf(mc[m].cp.map((i, k) => (co[i] + mc[m].co[k]) % 3))
  }
  for (let c = 0; c < 2048; c++) {
    const eo = Array<number>(12); let r = c, sum = 0
    for (let i = 10; i >= 0; i--) { eo[i] = r & 1; sum += eo[i]; r >>= 1 }
    eo[11] = sum & 1
    for (let m = 0; m < 18; m++) flip[c * 18 + m] = flipOf(mc[m].ep.map((i, k) => (eo[i] + mc[m].eo[k]) & 1))
  }
  for (let c = 0; c < 495; c++) for (let m = 0; m < 18; m++) {
    let mask = 0
    mc[m].ep.forEach((i, k) => { if ((SLICE_MASKS[c] >> i) & 1) mask |= 1 << k })
    slice[c * 18 + m] = SLICE_RANK[mask]
  }
  const corner = new Uint16Array(40320 * 10), edge = new Uint16Array(40320 * 10), slicePerm = new Uint8Array(240)
  const buf = new Uint8Array(8)
  for (let c = 0; c < 40320; c++) {
    const p = unrankPerm(c, 8)
    for (let j = 0; j < 10; j++) {
      const m = mc[P2[j]]
      for (let i = 0; i < 8; i++) buf[i] = p[m.cp[i]]
      corner[c * 10 + j] = rankPerm(buf, 8)
      for (let i = 0; i < 8; i++) buf[i] = p[m.ep[i]]
      edge[c * 10 + j] = rankPerm(buf, 8)
    }
  }
  for (let c = 0; c < 24; c++) {
    const p = unrankPerm(c, 4)
    for (let j = 0; j < 10; j++) slicePerm[c * 10 + j] = rankPerm([0, 1, 2, 3].map((i) => p[mc[P2[j]].ep[8 + i] - 8]), 4)
  }
  /** Exact distances over the product of two coordinates. */
  const prune = (a: Uint16Array, na: number, b: ArrayLike<number>, nb: number, moves: number) => {
    const d = new Int8Array(na * nb).fill(-1)
    let frontier = [0]
    d[0] = 0
    for (let depth = 1; frontier.length; depth++) {
      const next: number[] = []
      for (const s of frontier) {
        const x = Math.floor(s / nb), y = s % nb
        for (let m = 0; m < moves; m++) {
          const t = a[x * moves + m] * nb + b[y * moves + m]
          if (d[t] < 0) { d[t] = depth; next.push(t) }
        }
      }
      frontier = next
    }
    return d
  }
  return {
    mc, twist, flip, slice, corner, edge, slicePerm,
    pTwist: prune(twist, 2187, slice, 495, 18), pFlip: prune(flip, 2048, slice, 495, 18),
    pCorner: prune(corner, 40320, slicePerm, 24, 10), pEdge: prune(edge, 40320, slicePerm, 24, 10),
  }
}

export const warmUp = () => { tables ??= build() }

/** Same face twice, or opposite faces in the redundant order. */
const redundant = (last: number, face: number) => last >= 0 && (last === face || last === face + 3)

/** Solve a cube held white up, green front. `budgetMs` is spent looking for something shorter. */
export function solveTwoPhase(s: Facelets, budgetMs = 700): Move[] {
  warmUp()
  if (s === SOLVED) return []
  const T = tables!, start = cubies(s), t0 = performance.now()
  let best: number[] | null = null, limit = 31, nodes = 0, stop = false
  const path: number[] = []

  const phase2 = (c: number, e: number, sp: number, left: number, last: number): boolean => {
    if (!left) return c === 0 && e === 0 && sp === 0
    for (let j = 0; j < 10; j++) {
      const face = Math.floor(P2[j] / 3)
      if (redundant(last, face)) continue
      const c2 = T.corner[c * 10 + j], e2 = T.edge[e * 10 + j], s2 = T.slicePerm[sp * 10 + j]
      if (Math.max(T.pCorner[c2 * 24 + s2], T.pEdge[e2 * 24 + s2]) >= left) continue
      path.push(P2[j])
      if (phase2(c2, e2, s2, left - 1, face)) return true
      path.pop()
    }
    return false
  }

  const phase1 = (tw: number, fl: number, sl: number, left: number, last: number): void => {
    if ((++nodes & 1023) === 0 && best && performance.now() - t0 > budgetMs) stop = true
    if (stop) return
    if (!left) {
      if (tw || fl || sl) return
      let c = start
      for (const m of path) c = mul(c, T.mc[m])
      const cc = rankPerm(c.cp, 8), ee = rankPerm(c.ep.slice(0, 8), 8), sp = rankPerm(c.ep.slice(8).map((x) => x - 8), 4)
      const depth1 = path.length
      const low = Math.max(T.pCorner[cc * 24 + sp], T.pEdge[ee * 24 + sp])
      for (let d = low; d <= Math.min(best ? 10 : 18, limit - 1 - depth1); d++) {
        if (phase2(cc, ee, sp, d, last)) {
          best = [...path]
          limit = best.length
          path.length = depth1
          return
        }
      }
      return
    }
    for (let m = 0; m < 18; m++) {
      const face = Math.floor(m / 3)
      if (redundant(last, face)) continue
      const t2 = T.twist[tw * 18 + m], f2 = T.flip[fl * 18 + m], s2 = T.slice[sl * 18 + m]
      if (Math.max(T.pTwist[t2 * 495 + s2], T.pFlip[f2 * 495 + s2]) >= left) continue
      path.push(m)
      phase1(t2, f2, s2, left - 1, face)
      path.pop()
      if (stop) return
    }
  }

  const tw = twistOf(start.co), fl = flipOf(start.eo), sl = sliceOf(start.ep)
  for (let d = Math.max(T.pTwist[tw * 495 + sl], T.pFlip[fl * 495 + sl]); d < limit && !stop; d++) phase1(tw, fl, sl, d, -1)
  return best!.map((m) => MOVES[m])
}
