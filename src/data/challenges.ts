import { SOLVED, algPerm, applyAlg, applyPerm, countMoves, invertAlg, isSolved, simplify, type Facelets, type Move } from '../core/cube'
import { CORNERS, EDGES, normalizeRotation, randomCube } from '../core/pieces'
import type { Method, SolutionStep } from '../solver/types'
import { ALGS } from './algs'

export type Group = 'quick' | 'steps' | 'pattern'
export interface Challenge {
  id: string; group: Group; title: string; text: string
  /** Second star: at most this many turns. Third star: also within this many seconds. */
  turns: number; seconds: number
  /** A cube to begin from, and the turns that finish it when they are known. */
  begin: () => { start: Facelets; answer?: Move[] }
  done: (s: Facelets) => boolean
  /** What to show as the goal. Grey stickers do not matter. */
  goal: Facelets
  /** Method whose steps show the way from any position, where there is no known answer. */
  help?: Method
  /** For the list, where the goal is just a solved cube: what you are given. */
  picture?: Facelets
}

const pick = <T,>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)]
/** Slices move two faces, so they count as two turns. A half turn counts once, however it was made. */
export const turnsUsed = (moves: readonly Move[]) => { const m = simplify(moves); return countMoves(m) + m.filter((x) => /^[MES]/.test(x)).length }

/** Random turns that never undo or repeat each other. */
function mix(n: number): Move[] {
  const out: Move[] = [], axis = (f: string) => 'UDRLFB'.indexOf(f) >> 1
  while (out.length < n) {
    const f = pick([...'URFDLB']), a = out.at(-1)?.[0], b = out.at(-2)?.[0]
    if (f === a || (b && a && axis(a) === axis(f) && axis(b) === axis(f))) continue
    out.push(f + pick(['', "'", '2']))
  }
  return out
}

const CUBIES = [...CORNERS, ...EDGES]
/** Goal reached when every listed piece is home, however the cube is held. */
const pieces = (want: (c: readonly number[]) => boolean) => {
  const need = CUBIES.filter(want).flat()
  return {
    done: (s: Facelets) => { const t = applyAlg(s, normalizeRotation(s)); return need.every((i) => t[i] === SOLVED[i]) },
    goal: [...SOLVED].map((c, i) => (i % 9 === 4 || need.includes(i) ? c : '.')).join(''),
  }
}
const onTop = (c: readonly number[]) => c.some((i) => i < 9), below = (c: readonly number[]) => c.some((i) => i >= 27 && i < 36)

const TURNS = ['', 'y', 'y2', "y'"].flatMap((y) => ['', 'x', 'x2', "x'", 'z', "z'"].map((x) => `${x} ${y}`.trim()))
/** The same picture from any side counts, and so does its mirror twin where turning the other way gives one. */
const pattern = (alg: string, twin = false) => {
  let all: Set<Facelets> | null = null
  const plain = (s: Facelets) => applyAlg(s, normalizeRotation(s))
  const build = () => new Set([alg, ...(twin ? [invertAlg(alg).join(' ')] : [])].flatMap((a) => TURNS.map((r) => plain(applyPerm(SOLVED, algPerm(`${r} ${a} ${invertAlg(r).join(' ')}`.trim()))))))
  return { done: (s: Facelets) => (all ??= build()).has(plain(s)), goal: applyAlg(SOLVED, alg) }
}
const make = (id: string, title: string, alg: string, seconds: number, text: string, twin = false): Challenge => {
  const answer = alg.split(' ')
  return { id: `pattern-${id}`, group: 'pattern', title, text, turns: turnsUsed(answer), seconds, begin: () => ({ start: SOLVED, answer }), ...pattern(alg, twin) }
}

const quick = (n: number, seconds: number): Challenge => ({
  id: `quick-${n}`, group: 'quick', title: n === 1 ? '1 turn away' : `${n} turns away`, turns: n, seconds, goal: SOLVED, done: isSolved,
  text: n === 1 ? 'One turn solves this cube. Find it.' : `This cube is ${n} turns from solved. Find the way back.`,
  begin: () => { const m = mix(n); return { start: applyAlg(SOLVED, m), answer: invertAlg(m) } },
})

const lastLayer = (whole: boolean) => () => {
  const oll = whole ? pick(ALGS.filter((a) => a.set === 'oll')).alg : '', pll = pick(ALGS.filter((a) => a.set === 'pll')).alg
  return { start: applyAlg(SOLVED, ['z2', ...invertAlg(pll), ...invertAlg(oll)]) }
}
/** Yellow up with two layers done; the yellow stickers show only once they are settled. */
const given = (yellow: boolean) => applyAlg([...pieces((c) => !below(c)).goal].map((c, i) => (yellow && i >= 27 && i < 36 ? 'D' : c)).join(''), 'z2')
const mixed = () => ({ start: randomCube() })

export const CHALLENGES: Challenge[] = [
  quick(1, 3), quick(2, 8), quick(3, 20), quick(4, 45), quick(5, 90), quick(6, 180),
  { id: 'step-cross', group: 'steps', title: 'White cross', text: 'Put the four white edges around the white centre. Each must match its side centre too.', turns: 12, seconds: 60, help: 'cfop', begin: mixed, ...pieces((c) => c.length === 2 && onTop(c)) },
  { id: 'step-layer', group: 'steps', title: 'White layer', text: 'Finish the whole white side, with the row around it matching.', turns: 40, seconds: 150, help: 'beginner', begin: mixed, ...pieces(onTop) },
  { id: 'step-two', group: 'steps', title: 'Two layers', text: 'Solve the white layer and the middle layer. Leave the yellow side for later.', turns: 65, seconds: 240, help: 'cfop', begin: mixed, ...pieces((c) => !below(c)) },
  { id: 'step-pll', group: 'steps', title: 'Last few pieces', text: 'Yellow is done. Move the last pieces to where they belong.', turns: 25, seconds: 45, help: 'cfop2', begin: lastLayer(false), done: isSolved, goal: SOLVED, picture: given(true) },
  { id: 'step-last', group: 'steps', title: 'Last layer', text: 'Two layers are done. Finish the cube.', turns: 40, seconds: 90, help: 'cfop2', begin: lastLayer(true), done: isSolved, goal: SOLVED, picture: given(false) },
  make('checker', 'Checkerboard', 'M2 E2 S2', 20, 'Every side becomes a checkerboard. It takes only half turns.'),
  make('four', 'Four spots', "F2 B2 U D' R2 L2 U D'", 30, 'Four sides swap their centres. Two stay plain.', true),
  make('six', 'Six spots', "U D' R L' F B' U D'", 30, 'Every side has a centre of another colour.', true),
  make('bars', 'Cross and stripes', 'U2 R2 L2 U2 R2 L2', 20, 'Two sides get a cross, two get stripes, and two stay plain.'),
  make('cross', 'Crosses', "U F B' L2 U2 L2 F' B U2 L2 U", 45, 'A cross on every side.', true),
  make('cube', 'Cube in a cube', "F L F U' R U F2 L2 U' L' B D' B' L2 U", 60, 'A small cube seems to sit inside the big one.', true),
  make('cube3', 'Cube in a cube in a cube', "U' L' U' F' R2 B' R F U B2 U B' L U' F U R F'", 75, 'The same idea, one level deeper.', true),
  make('stripes', 'Stripes', "F U F R L2 B D' R D2 L D' B R2 L F U F", 75, 'Vertical stripes.', true),
  make('flip', 'Superflip', "U R2 F B R B2 R U2 L B2 R U' D' R2 F R' L B2 U2 F2", 90, 'Every edge is flipped in place. No cube is further from solved than this one.'),
]

const EVERY: Move[] = [...'UDLRFBMESudlrfb'].flatMap((f) => [f, `${f}'`, `${f}2`])
const NAMES = new Map(EVERY.map((m) => [algPerm(m).join(), m]))
/** The same turns with the cube held still, so a hint never asks to turn the whole cube. */
export function heldStill(moves: readonly Move[]): Move[] {
  const out: Move[] = [], held: Move[] = []
  for (const m of moves) {
    if (/^[xyz]/.test(m)) { held.push(m); continue }
    const same = NAMES.get(algPerm([...held, m, ...invertAlg(held)]).join())
    if (same) out.push(same)
  }
  return out
}
/** The next turn on a known way, or null when the cube is not on it. A way can pass one position twice: carry on from the last, or it never ends. */
export function nextOn(start: Facelets, way: readonly Move[], now: Facelets): Move | null {
  let s = start, next: Move | null = null
  for (const m of way) { if (s === now) next = m; s = applyAlg(s, [m]) }
  return next
}

/** The part of a full solution that finishes this challenge. */
export function stepsUntil(done: Challenge['done'], start: Facelets, steps: readonly SolutionStep[]): SolutionStep[] {
  const out: SolutionStep[] = []
  let s = start
  for (const step of steps) {
    if (done(s)) break
    const n = step.moves.findIndex((m) => { s = applyAlg(s, [m]); return done(s) })
    out.push(n < 0 ? step : { ...step, moves: step.moves.slice(0, n + 1) })
  }
  return out
}

/** Whole solves, on a real cube or on screen, taken from the times already kept. */
export const SPEED = [300, 180, 120, 90, 60, 45, 30, 20]
