/**
 * Solvers that work the way people do. The state is a sticker-identity permutation held white down,
 * so "solved" is always judged against the centres and whole-cube rotations need no special care.
 */
import { SOLVED, algPerm, compose, countMoves, isRotation, isSolved, movePerm, parseAlg, simplify, type Facelets, type Move, type Perm } from '../core/cube'
import { CORNERS, EDGES, colorsOf, identify } from '../core/pieces'
import { ALGS } from '../data/algs'
import type { AlgCase } from '../data/types'
import type { SolutionStep } from './types'

type Step = Omit<SolutionStep, 'focus'> & { pieces: number[] }
const COLOR = ['white', 'red', 'green', 'yellow', 'orange', 'blue']
const faceOf = (label: number) => Math.floor(label / 9)
/** Is the sticker at position i the colour of the centre it surrounds? */
const ok = (p: Perm, i: number) => faceOf(p[i]) === faceOf(p[Math.floor(i / 9) * 9 + 4])
const all = (p: Perm, idx: readonly number[]) => { for (const i of idx) if (!ok(p, i)) return false; return true }
const run = (p: Perm, moves: readonly Move[]) => moves.reduce((s, m) => compose(s, movePerm(m)), p)
const cost = (m: readonly Move[]) => m.reduce((n, x) => n + (isRotation(x) ? 1.2 : /^[BSE]/.test(x) ? 1.6 : /^F/.test(x) ? 1.15 : 1), 0)

const AUF: Move[][] = [[], ['U'], ["U'"], ['U2']]
const ROT: Move[][] = [[], ['y'], ["y'"], ['y2']]
const CROSS = [4, 5, 6, 7].flatMap((e) => [...EDGES[e]])
/** Corner and edge of each first-two-layers slot, FR first. */
const SLOTS = [4, 5, 6, 7].map((i) => ({ corner: CORNERS[i], edge: EDGES[i + 4] }))
const SLOT_STICKERS = SLOTS.map((s) => [...s.corner, ...s.edge])
const U_EDGES = [5, 7, 3, 1], U_CORNERS = [8, 6, 0, 2]
const U_FACE = [0, 1, 2, 3, 5, 6, 7, 8]
const U_SLOT_CORNERS = [0, 1, 2, 3].map((i) => CORNERS[i]), U_SLOT_EDGES = [0, 1, 2, 3].map((i) => EDGES[i])
const LAST_LAYER = [...U_SLOT_CORNERS, ...U_SLOT_EDGES].flat()

const solvedSlots = (p: Perm) => SLOT_STICKERS.filter((s) => all(p, s)).length
const solvedPairIds = (p: Perm) => new Set(SLOT_STICKERS.filter((s) => all(p, s)).map((s) => pairId(p, s)))
const pairId = (p: Perm, s: readonly number[]) => Math.min(...s.slice(3).map((i) => p[i]))
const colors = (p: Perm, idx: readonly number[]) => idx.map((i) => COLOR[faceOf(p[i])])
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)

/** Collects steps, then resolves which positions each step's pieces occupy once moves are merged. */
class Recorder {
  steps: Step[] = []
  constructor(public p: Perm) {}
  add(step: Omit<Step, 'moves' | 'pieces'> & { moves: Move[]; at: readonly number[] }) {
    const { at, ...rest } = step
    this.steps.push({ ...rest, pieces: at.map((i) => this.p[i]) })
    this.p = run(this.p, step.moves)
  }
  finish(start: Perm): SolutionStep[] {
    // Nobody should make a turn and take it straight back. Where one step ends on the face the next
    // begins with, the two turns become one, given to the later step, or none at all.
    const kept: Step[] = [], trimmed = new Map<Step, Move[]>()
    for (const b of this.steps) {
      b.moves = simplify(b.moves)
      const whole = [...b.moves]
      let cut = false
      while (kept.length && b.moves.length && kept.at(-1)!.moves.at(-1)![0] === b.moves[0][0]) {
        const a = kept.at(-1)!, before = [...a.moves], last = a.moves.pop()!, first = b.moves.shift()!
        b.moves = simplify([last, first, ...b.moves])
        // Lining up the top or turning the whole cube is not part of an algorithm, so it needs no remark.
        if (!/[Uy]/.test(first)) { cut = true; if (!trimmed.has(a)) trimmed.set(a, before) }
        if (!a.moves.length) kept.pop()
      }
      if (cut) b.text += ` Shortcut: on its own, this step is ${whole.join(' ')}. It starts on the face the last step ended on, so those turns are combined.`
      if (b.moves.length) kept.push(b)
    }
    for (const [step, whole] of trimmed) step.text += ` Shortcut: on its own, this step is ${whole.join(' ')}. The end is combined with the start of the next step, which would undo or repeat it.`
    let p = start
    const out: SolutionStep[] = []
    for (const { pieces, ...s } of this.steps) {
      const moves = simplify(s.moves)
      if (moves.length) out.push({ ...s, moves, focus: pieces.map((l) => p.indexOf(l)) })
      p = run(p, moves)
    }
    return out
  }
}

// ---------------------------------------------------------------- cross

const FACE_MOVES: Move[] = ['U', 'D', 'R', 'L', 'F', 'B'].flatMap((f) => [f, `${f}'`, `${f}2`])
const EDGE_POS = EDGES.flatMap((e) => [...e])
/** edgeMove[m][q] = where an edge sticker at EDGE_POS[q] goes under move m. */
const EDGE_MOVE = FACE_MOVES.map((m) => { const p = movePerm(m); return EDGE_POS.map((_, q) => EDGE_POS.findIndex((d) => p[d] === EDGE_POS[q])) })
const N = 24
const pack = (e: readonly number[]) => ((e[0] * N + e[1]) * N + e[2]) * N + e[3]
const unpack = (c: number) => { const e = [0, 0, 0, 0]; for (let i = 3; i >= 0; i--) { e[i] = c % N; c = Math.floor(c / N) } return e }
const packMove = (e: readonly number[], m: number) => e.map((q) => EDGE_MOVE[m][q])

const crossTables = new Map<string, Int8Array>()
/** Distance to a solved cross for every arrangement of the four edges. */
function crossTable(goal: readonly number[]): Int8Array {
  const k = goal.join()
  let d = crossTables.get(k)
  if (d) return d
  d = new Int8Array(N ** 4).fill(-1)
  let frontier = [pack(goal)]
  d[frontier[0]] = 0
  for (let depth = 1; frontier.length; depth++) {
    const next: number[] = []
    for (const c of frontier) { const e = unpack(c); for (let m = 0; m < 18; m++) { const t = pack(packMove(e, m)); if (d[t] < 0) { d[t] = depth; next.push(t) } } }
    frontier = next
  }
  crossTables.set(k, d)
  return d
}

/** Where each cross edge's white sticker is, ordered by its home around the bottom. */
const crossEdges = (p: Perm) => [4, 5, 6, 7].map((e) => {
  const side = faceOf(p[Math.floor(EDGES[e][1] / 9) * 9 + 4])
  const home = EDGES.find((h) => h.some((i) => faceOf(i) === side) && h.some((i) => faceOf(i) === 0))!
  return EDGE_POS.findIndex((pos) => p[pos] === home.find((i) => faceOf(i) === 0))
})

function solveCross(p: Perm): Move[] {
  const d = crossTable([4, 5, 6, 7].map((e) => EDGE_POS.indexOf(EDGES[e][0])))
  let best: Move[] = [], bestCost = Infinity
  const walk = (e: number[], path: Move[]) => {
    const left = d[pack(e)]
    if (!left) { const c = cost(path); if (c < bestCost) { bestCost = c; best = [...path] } return }
    FACE_MOVES.forEach((m, i) => { const t = packMove(e, i); if (d[pack(t)] === left - 1) { path.push(m); walk(t, path); path.pop() } })
  }
  walk(crossEdges(p), [])
  return best
}

// ---------------------------------------------------------------- F2L

interface Option { moves: Move[]; perm: Perm; caseId: string; cost: number; frame: Move[] }
/** `frame`: turns before the case itself begins, so its description can name the colours really in front. */
interface PairPlan { moves: Move[]; caseId: string; freed: boolean; cost: number; frame: Move[] }
const parsed = (set: AlgCase[]) => set.map((c) => ({ c, moves: parseAlg(c.alg) }))
let f2lOptions: Option[] | null = null
const getF2l = () => f2lOptions ??= ROT.flatMap((r) => AUF.flatMap((a) => parsed(ALGS.filter((c) => c.set === 'f2l')).map(({ c, moves }) => {
  const m = simplify([...r, ...a, ...moves])
  return { moves: m, perm: algPerm(m), caseId: c.id, cost: cost(m), frame: r }
})))
const FREEING = ROT.flatMap((r) => ["R U R'", "R U' R'", "R U2 R'", "F' U F", "F' U' F"].map((a) => { const m = [...r, ...parseAlg(a)]; return { moves: m, perm: algPerm(m) } }))

/** Cheapest way to solve each unsolved pair directly, keyed by pair. */
function directPairs(p: Perm, before: number): Map<number, PairPlan> {
  const out = new Map<number, PairPlan>()
  const had = solvedPairIds(p)
  const q = new Uint8Array(54)
  for (const o of getF2l()) {
    for (let i = 0; i < 54; i++) q[i] = p[o.perm[i]]
    if (!all(q, CROSS) || solvedSlots(q) !== before + 1) continue
    const now = [...solvedPairIds(q)].find((id) => !had.has(id))!
    if (o.cost < (out.get(now)?.cost ?? Infinity)) out.set(now, { moves: o.moves, caseId: o.caseId, freed: false, cost: o.cost, frame: o.frame })
  }
  return out
}

function planF2L(p: Perm, depth = 0): { cost: number; plan: PairPlan[] } {
  const before = solvedSlots(p)
  if (before === 4) return { cost: 0, plan: [] }
  const options = directPairs(p, before)
  // Only disturb an empty slot: nothing solved may be lost.
  const free = (from: { p: Perm; moves: Move[] }[]) => from.flatMap((x) => FREEING.flatMap((f) => {
    const q = compose(x.p, f.perm)
    return solvedSlots(q) === before && all(q, CROSS) ? [{ p: q, moves: [...x.moves, ...f.moves] }] : []
  }))
  const lift = (from: { p: Perm; moves: Move[] }[]) => {
    for (const f of from) for (const [id, o] of directPairs(f.p, before)) {
      const moves = simplify([...f.moves, ...o.moves]), c = cost(moves)
      if (c < (options.get(id)?.cost ?? Infinity)) options.set(id, { moves, caseId: o.caseId, freed: true, cost: c, frame: [...f.moves, ...o.frame] })
    }
  }
  if (options.size < 4 - before) {
    const once = free([{ p, moves: [] }])
    lift(once)
    // Rare: corner and edge each stuck in a different wrong slot, so both have to come out first.
    if (!options.size) lift(free(once))
  }
  if (!options.size) throw new Error('No first-two-layers case matched')
  let best: { cost: number; plan: PairPlan[] } | null = null
  // Look two pairs wide at each level: enough for a good order without exploring all 24.
  for (const o of [...options.values()].sort((a, b) => a.cost - b.cost).slice(0, depth ? 2 : 4)) {
    const rest = planF2L(run(p, o.moves), depth + 1)
    if (!best || o.cost + rest.cost < best.cost) best = { cost: o.cost + rest.cost, plan: [o, ...rest.plan] }
  }
  return best!
}

// ---------------------------------------------------------------- last layer

const f2lDone = (p: Perm) => all(p, CROSS) && solvedSlots(p) === 4
const edgesUp = (p: Perm) => all(p, U_EDGES)
const allUp = (p: Perm) => all(p, U_FACE)
/** Every side shows two equal corner stickers: the corners are right relative to each other. */
const cornersPlaced = (p: Perm) => [[9, 11], [18, 20], [36, 38], [45, 47]].every(([a, b]) => faceOf(p[a]) === faceOf(p[b]))
const solvedNow = (p: Perm) => isSolved(colorsOf(p))
const align = (p: Perm) => AUF.find((a) => solvedNow(run(p, a)))

function matchCase(p: Perm, set: AlgCase[], done: (q: Perm) => boolean) {
  let best: { c: AlgCase; moves: Move[]; cost: number } | null = null
  for (const { c, moves } of parsed(set)) for (const a of AUF) {
    const m = [...a, ...moves], q = run(p, m)
    const k = cost(m)
    if (f2lDone(q) && done(q) && (!best || k < best.cost)) best = { c, moves: m, cost: k }
  }
  if (!best) throw new Error('No last-layer case matched')
  return best
}

function lastLayer(rec: Recorder, twoLook: boolean) {
  const inSet = (set: string, look?: string) => ALGS.filter((c) => c.set === set && (!look || c.twoLook === look))
  const words = (c: AlgCase) => [c.recognize, c.tip].filter(Boolean).join(' ')
  if (twoLook) {
    if (!edgesUp(rec.p)) {
      const n = U_EDGES.filter((i) => ok(rec.p, i)).length
      const shape = n === 0 ? 'Dot' : ok(rec.p, 1) === ok(rec.p, 7) ? 'Line' : 'L shape'
      const m = matchCase(rec.p, inSet('oll', 'edges-orient'), edgesUp)
      rec.add({ stage: 'OLL', title: `Yellow cross: ${shape.toLowerCase()}`, text: 'Look only at the yellow edges on top, ignore the corners. This turns them all to face up.', caseId: m.c.id, moves: m.moves, at: U_SLOT_EDGES.flat() })
    }
    if (!allUp(rec.p)) {
      const m = matchCase(rec.p, inSet('oll', 'corners-orient'), allUp)
      rec.add({ stage: 'OLL', title: `Yellow corners: ${m.c.name}`, text: words(m.c), caseId: m.c.id, moves: m.moves, at: U_SLOT_CORNERS.flat() })
    }
    if (!cornersPlaced(rec.p)) {
      const m = matchCase(rec.p, inSet('pll', 'corners-permute'), cornersPlaced)
      const pairs = [[9, 11], [18, 20], [36, 38], [45, 47]].some(([a, b]) => faceOf(rec.p[a]) === faceOf(rec.p[b]))
      rec.add({ stage: 'PLL', title: `Place the corners: ${m.c.name}`, text: pairs ? 'One side has two matching corner stickers, called headlights. That means two neighbouring corners need to swap.' : 'No side has matching corner stickers, so two diagonal corners need to swap.', caseId: m.c.id, moves: m.moves, at: U_SLOT_CORNERS.flat() })
    }
    if (!align(rec.p)) {
      const m = matchCase(rec.p, inSet('pll', 'edges-permute'), (q) => !!align(q))
      rec.add({ stage: 'PLL', title: `Place the edges: ${m.c.name}`, text: words(m.c), caseId: m.c.id, moves: m.moves, at: U_SLOT_EDGES.flat() })
    }
  } else {
    if (!allUp(rec.p)) {
      const m = matchCase(rec.p, inSet('oll'), allUp)
      rec.add({ stage: 'OLL', title: m.c.name, text: words(m.c), caseId: m.c.id, moves: m.moves, at: LAST_LAYER })
    }
    if (!align(rec.p)) {
      const m = matchCase(rec.p, inSet('pll'), (q) => !!align(q))
      rec.add({ stage: 'PLL', title: m.c.name, text: words(m.c), caseId: m.c.id, moves: m.moves, at: LAST_LAYER })
    }
  }
  finalTurn(rec, 'PLL')
}
const finalTurn = (rec: Recorder, stage: string) => {
  const a = align(rec.p)
  if (!a) throw new Error('Last layer did not finish')
  if (a.length) rec.add({ stage, title: 'Line up the top', text: 'Turn the top layer until every side matches its centre.', moves: a, at: LAST_LAYER })
}

function flip(rec: Recorder, text: string) {
  rec.add({ stage: 'Hold', title: 'Flip the cube', text, moves: ['z2'], at: [] })
}

export function solveCfop(s: Facelets, twoLook: boolean): SolutionStep[] {
  const start = identify(s), rec = new Recorder(start)
  if (s === SOLVED) return []
  flip(rec, 'Start with white on top and green facing you. Turn the whole cube upside down, keeping green in front. White goes to the bottom and stays there, so you never have to look for it.')
  const cross = solveCross(rec.p)
  if (cross.length) {
    rec.add({
      stage: 'Cross', title: `White cross in ${cross.length}`, moves: cross, at: crossEdges(rec.p).flatMap((q) => [...EDGES.find((e) => e.includes(EDGE_POS[q]))!]),
      text: `Four white edges, each matching its side centre. This is the fewest moves possible from here. Try to plan all ${cross.length} before you start, then do them without looking.`,
    })
  }
  for (const o of planF2L(rec.p).plan) {
    const had = solvedPairIds(rec.p), after = run(rec.p, o.moves)
    const slot = SLOT_STICKERS.find((st) => all(after, st) && !had.has(pairId(after, st)))!
    const labels = slot.map((i) => after[i])
    const c = ALGS.find((a) => a.id === o.caseId)!
    const [, a, b] = colors(after, slot.slice(0, 3)).sort((x, y) => Number(y === 'white') - Number(x === 'white'))
    const why = o.freed ? 'A piece of this pair is stuck in the wrong slot, so the first moves lift it out. Then: ' : ''
    const held = run(rec.p, o.frame), [front, right] = colors(held, [22, 13])
    // Case descriptions use the reference hold (green front, orange right).
    const tip = `${c.name}. ${c.recognize}${c.tip ? ` ${c.tip}` : ''}`.replace(/\b(green|orange)\b/g, (x) => (x === 'green' ? front : right))
    rec.add({ stage: 'F2L', title: `${cap(a)} and ${b} pair`, text: why + tip, caseId: c.id, moves: o.moves, at: labels.map((l) => rec.p.indexOf(l)) })
  }
  lastLayer(rec, twoLook)
  return rec.finish(start)
}

// ---------------------------------------------------------------- beginner

/** Shortest list of (setup, algorithm) rounds that reaches `done`. */
function rounds(p: Perm, setups: Move[][], alg: Move[], done: (q: Perm) => Move[] | null, max = 4): { rounds: Move[][]; end: Move[] } {
  let frontier: { p: Perm; r: Move[][] }[] = [{ p, r: [] }]
  for (let d = 0; d <= max; d++) {
    for (const f of frontier) { const end = done(f.p); if (end) return { rounds: f.r, end } }
    frontier = frontier.flatMap((f) => setups.map((s) => { const m = [...s, ...alg]; return { p: run(f.p, m), r: [...f.r, m] } }))
  }
  throw new Error('Beginner step did not finish')
}

const sameSet = (p: Perm, slot: readonly number[]) => {
  const want = slot.map((i) => faceOf(p[Math.floor(i / 9) * 9 + 4])).sort().join()
  return slot.map((i) => faceOf(p[i])).sort().join() === want
}
const has = (p: Perm, slot: readonly number[], color: number) => slot.some((i) => faceOf(p[i]) === color)

export function solveBeginner(s: Facelets): SolutionStep[] {
  const start = identify(s), rec = new Recorder(start)
  if (s === SOLVED) return []
  flip(rec, 'Start with white on top and green facing you. Turn the whole cube upside down, keeping green in front. Yellow is now on top and white on the bottom. Hold it this way for the whole solve.')

  // Daisy: white petals around the yellow centre. Skipped when the cross is already there.
  if (!all(rec.p, CROSS)) {
    const petals = (e: readonly number[]) => e.filter((q) => U_EDGES.includes(EDGE_POS[q])).length
    for (;;) {
      const e0 = crossEdges(rec.p), have = petals(e0)
      if (have === 4) break
      let frontier: { e: number[]; m: Move[] }[] = [{ e: e0, m: [] }], hit: Move[] | null = null
      while (!hit) {
        const next: typeof frontier = []
        for (const f of frontier) FACE_MOVES.forEach((m, i) => {
          if (f.m.at(-1)?.[0] === m[0]) return
          next.push({ e: packMove(f.e, i), m: [...f.m, m] })
        })
        hit = next.filter((n) => petals(n.e) > have).sort((a, b) => cost(a.m) - cost(b.m))[0]?.m ?? null
        frontier = next
      }
      const after = hit.reduce((e, m) => packMove(e, FACE_MOVES.indexOf(m)), e0)
      const moved = e0.filter((q, i) => !U_EDGES.includes(EDGE_POS[q] as never) && U_EDGES.includes(EDGE_POS[after[i]]))
      rec.add({ stage: 'Daisy', title: `Petal ${have + 1} of 4`, text: 'Bring a white edge up next to the yellow centre, with its white side facing up. You are building a daisy: yellow in the middle, four white petals.', moves: hit, at: moved.flatMap((q) => [...EDGES.find((x) => x.includes(EDGE_POS[q]))!]) })
    }
    const SIDES: [Move, number, number][] = [['F2', 7, 19], ['R2', 5, 10], ['L2', 3, 37], ['B2', 1, 46]]
    for (let n = 0; n < 4; n++) {
      const pick = AUF.flatMap((a) => { const q = run(rec.p, a); return SIDES.filter(([, u, side]) => faceOf(q[u]) === 0 && ok(q, side)).map(([m, u, side]) => ({ a, m, at: [u, side].map((i) => rec.p.indexOf(q[i])), side: COLOR[faceOf(q[side])] })) })
        .sort((x, y) => x.a.length - y.a.length)[0]
      rec.add({ stage: 'White cross', title: `${cap(pick.side)} petal down`, text: `Turn the top until the ${pick.side} side of the petal meets the ${pick.side} centre. Then turn that face twice to send the white sticker to the bottom.`, moves: [...pick.a, pick.m], at: pick.at })
    }
  }

  // White corners
  const FR = SLOTS[0].corner, URF = CORNERS[0]
  while (SLOTS.some((x) => !all(rec.p, x.corner))) {
    let best: { m: Move[]; text: string; at: number[]; title: string } | null = null
    for (const r of ROT) for (const a of AUF) {
      const q = run(rec.p, [...r, ...a])
      const target = FR.map((i) => faceOf(q[Math.floor(i / 9) * 9 + 4])).sort().join()
      if (URF.map((i) => faceOf(q[i])).sort().join() !== target) continue
      const w = URF.findIndex((i) => faceOf(q[i]) === 0) // 0 up, 1 right, 2 front
      const alg = [["R U R' U' R U R' U' R U R' U'"], ["R U R'"], ["F' U' F"]][w][0]
      const m = [...r, ...a, ...parseAlg(alg)]
      if (best && cost(best.m) <= cost(m)) continue
      const names = colors(q, URF).filter((c) => c !== 'white')
      best = {
        m, at: URF.map((i) => rec.p.indexOf(q[i])), title: `${cap(names[0])} and ${names[1]} corner`,
        text: `Hold the cube so the corner sits right above its home, at the front right. White is facing ${['up: repeat R U R\' U\' three times', 'right: R U R\'', 'you: F\' U\' F'][w]}.`,
      }
    }
    if (!best) {
      const r = ROT.find((x) => { const q = run(rec.p, x); return !all(q, FR) && has(q, FR, 0) })!
      const q = run(rec.p, r)
      best = { m: [...r, ...parseAlg("R U R'")], at: FR.map((i) => rec.p.indexOf(q[i])), title: 'Free a stuck corner', text: 'This white corner is in the bottom layer but in the wrong spot or twisted. Lift it to the top first, then place it properly.' }
    }
    rec.add({ stage: 'White corners', title: best.title, text: best.text, moves: best.m, at: best.at })
  }

  // Middle layer
  const RIGHT = parseAlg("U R U' R' U' F' U F"), LEFT = parseAlg("U' L' U L U F U' F'")
  while (SLOTS.some((x) => !all(rec.p, x.edge))) {
    let best: { m: Move[]; text: string; at: number[]; title: string } | null = null
    for (const r of ROT) for (const a of AUF) {
      const pre = [...r, ...a], q = run(rec.p, pre)
      if (!ok(q, 19)) continue
      const top = faceOf(q[7]), right = top === faceOf(q[13])
      if (!right && top !== faceOf(q[40])) continue
      const m = [...pre, ...(right ? RIGHT : LEFT)]
      if (best && cost(best.m) <= cost(m)) continue
      const [t, f] = colors(q, [7, 19])
      best = { m, at: [7, 19].map((i) => rec.p.indexOf(q[i])), title: `${cap(f)} and ${t} edge`, text: `Match the edge's ${f} side with the ${f} centre in front of you. Its top colour is ${t}, which is on the ${right ? 'right' : 'left'}, so use the ${right ? 'right' : 'left'}-hand insert.` }
    }
    if (!best) {
      const r = ROT.find((x) => { const q = run(rec.p, x); return !all(q, SLOTS[0].edge) && !has(q, SLOTS[0].edge, 3) })!
      const q = run(rec.p, r)
      best = { m: [...r, ...RIGHT], at: SLOTS[0].edge.map((i) => rec.p.indexOf(q[i])), title: 'Free a stuck edge', text: 'Every edge you still need is in the middle layer already, but wrong. Insert any top edge here to push this one out.' }
    }
    rec.add({ stage: 'Middle layer', title: best.title, text: best.text, moves: best.m, at: best.at })
  }

  // Yellow cross
  const top = (moves: Move[][], stage: string, title: string, text: string, at: readonly number[]) =>
    moves.forEach((m, i) => rec.add({ stage, title: moves.length > 1 ? `${title}, round ${i + 1} of ${moves.length}` : title, text, moves: m, at }))
  const cross = rounds(rec.p, AUF, parseAlg("F R U R' U' F'"), (q) => (edgesUp(q) ? [] : null))
  // Two rounds with no turn of the top between them are one: the F' and F in the middle would cancel.
  const groups: { setup: Move[]; times: number }[] = []
  for (const m of cross.rounds) {
    const setup = m.slice(0, m.length - 6)
    if (!setup.length && groups.length) groups.at(-1)!.times++
    else groups.push({ setup, times: 1 })
  }
  groups.forEach(({ setup, times }, i) => rec.add({
    stage: 'Yellow cross', title: groups.length > 1 ? `Make the yellow cross, part ${i + 1} of ${groups.length}` : 'Make the yellow cross',
    text: `Ignore the corners. A dot, an L or a line of yellow edges becomes a cross with F, then R U R' U', then F'.${times > 1 ? ` From this shape, do R U R' U' ${times === 2 ? 'twice' : 'three times'} before the closing F'.` : ' From this shape, once is enough.'}`,
    moves: parseAlg(`${setup.join(' ')} F ${"R U R' U' ".repeat(times)}F'`), at: U_SLOT_EDGES.flat(),
  }))

  // Yellow edges to their sides
  const edges = rounds(rec.p, AUF, parseAlg("R U R' U R U2 R'"), (q) => AUF.find((a) => all(run(q, a), U_SLOT_EDGES.flat())) ?? null)
  top(edges.rounds, 'Yellow edges', 'Match the cross to the sides', 'The cross is made, but its side colours must also match the centres. This algorithm, called Sune, cycles three of the edges.', U_SLOT_EDGES.flat())
  if (edges.end.length) rec.add({ stage: 'Yellow edges', title: 'Line up the top', text: 'Turn the top until all four edges match their centres.', moves: edges.end, at: U_SLOT_EDGES.flat() })

  // Yellow corners to their places
  const place = rounds(rec.p, ROT, parseAlg("U R U' L' U R' U' L"), (q) => (U_SLOT_CORNERS.every((c) => sameSet(q, c)) ? [] : null))
  top(place.rounds, 'Place yellow corners', 'Cycle three corners', 'Find a corner that is already in its place, even if twisted, and hold it at the front right. The other three trade places. If none is right, do it once from anywhere.', U_SLOT_CORNERS.flat())

  // Twist corners
  if (!solvedNow(rec.p)) {
    while (!U_CORNERS.every((i) => ok(rec.p, i))) {
      const a = AUF.find((x) => !ok(run(rec.p, x), 8))!
      const q = run(rec.p, a)
      const twice = parseAlg("R' D' R D R' D' R D")
      const m = ok(run(q, twice), 8) ? twice : [...twice, ...twice]
      rec.add({ stage: 'Twist yellow corners', title: 'Turn a corner yellow side up', text: `Repeat R' D' R D until the front right corner shows yellow on top. The rest will look scrambled; that is normal. For the next corner turn only the top layer, never the whole cube.`, moves: [...a, ...m], at: URF.map((i) => rec.p.indexOf(q[i])) })
    }
    if (!solvedNow(rec.p)) finalTurn(rec, 'Twist yellow corners')
  }
  return rec.finish(start)
}

export const turnsIn = (steps: readonly SolutionStep[]) => steps.reduce((n, s) => n + countMoves(s.moves), 0)

