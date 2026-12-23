/**
 * Cube engine. A state is 54 stickers in Kociemba order: U1..U9 R1..R9 F1..F9 D1..D9 L1..L9 B1..B9.
 * Axes: +x right, +y up, +z towards the viewer. Every move, including slices, wide moves and
 * whole-cube rotations, is a permutation of those 54 positions derived from geometry.
 */
export type Face = 'U' | 'R' | 'F' | 'D' | 'L' | 'B'
export type Axis = 'x' | 'y' | 'z'
export type Vec3 = readonly [number, number, number]
/** 54 characters, each naming the face a sticker's colour belongs to (U=white R=red F=green D=yellow L=orange B=blue). */
export type Facelets = string

export const FACES: readonly Face[] = ['U', 'R', 'F', 'D', 'L', 'B']
export const SOLVED: Facelets = FACES.map((f) => f.repeat(9)).join('')

export interface StickerGeometry {
  index: number
  face: Face
  /** Cubie the sticker sits on; each coordinate is -1, 0 or 1. */
  pos: Vec3
  normal: Vec3
}

/** Rows run top to bottom, columns left to right, looking straight at the face (U: B at top; D: F at top). */
const FACE_FRAMES: Record<Face, { normal: Vec3; right: Vec3; down: Vec3 }> = {
  U: { normal: [0, 1, 0], right: [1, 0, 0], down: [0, 0, 1] },
  R: { normal: [1, 0, 0], right: [0, 0, -1], down: [0, -1, 0] },
  F: { normal: [0, 0, 1], right: [1, 0, 0], down: [0, -1, 0] },
  D: { normal: [0, -1, 0], right: [1, 0, 0], down: [0, 0, -1] },
  L: { normal: [-1, 0, 0], right: [0, 0, 1], down: [0, -1, 0] },
  B: { normal: [0, 0, -1], right: [-1, 0, 0], down: [0, -1, 0] },
}

export const STICKERS: readonly StickerGeometry[] = FACES.flatMap((face, f) =>
  Array.from({ length: 9 }, (_, i) => {
    const { normal, right, down } = FACE_FRAMES[face]
    const c = (i % 3) - 1
    const r = Math.floor(i / 3) - 1
    const pos = [0, 1, 2].map((k) => normal[k] + right[k] * c + down[k] * r) as unknown as Vec3
    return { index: f * 9 + i, face, pos, normal }
  }),
)

const key = (p: Vec3, n: Vec3) => `${p.map((v) => v + 0).join()}|${n.map((v) => v + 0).join()}`
const STICKER_AT = new Map(STICKERS.map((s) => [key(s.pos, s.normal), s.index]))

export interface MoveSpec {
  axis: Axis
  /** Layer coordinates along the axis that turn. */
  layers: readonly number[]
  /** Signed quarter turns, right-hand rule about the positive axis (R is -1, L is +1, R2 is -2). */
  quarters: number
}

const BASE: Record<string, MoveSpec> = {
  U: { axis: 'y', layers: [1], quarters: -1 },
  D: { axis: 'y', layers: [-1], quarters: 1 },
  R: { axis: 'x', layers: [1], quarters: -1 },
  L: { axis: 'x', layers: [-1], quarters: 1 },
  F: { axis: 'z', layers: [1], quarters: -1 },
  B: { axis: 'z', layers: [-1], quarters: 1 },
  M: { axis: 'x', layers: [0], quarters: 1 },
  E: { axis: 'y', layers: [0], quarters: 1 },
  S: { axis: 'z', layers: [0], quarters: -1 },
  u: { axis: 'y', layers: [0, 1], quarters: -1 },
  d: { axis: 'y', layers: [-1, 0], quarters: 1 },
  r: { axis: 'x', layers: [0, 1], quarters: -1 },
  l: { axis: 'x', layers: [-1, 0], quarters: 1 },
  f: { axis: 'z', layers: [0, 1], quarters: -1 },
  b: { axis: 'z', layers: [-1, 0], quarters: 1 },
  x: { axis: 'x', layers: [-1, 0, 1], quarters: -1 },
  y: { axis: 'y', layers: [-1, 0, 1], quarters: -1 },
  z: { axis: 'z', layers: [-1, 0, 1], quarters: -1 },
}

/** Move token: base letter, optional 2, optional prime. "Rw" is accepted by the parser and becomes "r". */
export type Move = string

/** Parse an algorithm. Accepts brackets, Rw, R2', curly primes. Throws on an unknown token. */
export function parseAlg(alg: string): Move[] {
  const clean = alg.replace(/[’‘′`]/g, "'").replace(/[()[\],]/g, ' ')
  return clean.split(/\s+/).filter(Boolean).map((t) => {
    const m = /^([URFDLBMESurfdlbxyz])(w?)(2?)('?)$/.exec(t)
    if (!m || (m[2] && !/[URFDLB]/.test(m[1]))) throw new Error(`Unknown move "${t}" in "${alg}"`)
    return (m[2] ? m[1].toLowerCase() : m[1]) + (m[3] || m[4])
  })
}

export function moveSpec(move: Move): MoveSpec {
  const base = BASE[move[0]]
  if (!base) throw new Error(`Unknown move "${move}"`)
  const k = move[1] === '2' ? 2 : move[1] === "'" ? -1 : 1
  return { ...base, quarters: base.quarters * k }
}

/** Move token for a turn of the given layers, or null if no single token describes it. */
export function moveFromSpec(axis: Axis, layers: readonly number[], quarters: number): Move | null {
  const want = [...layers].sort().join()
  const q = ((quarters % 4) + 4) % 4
  if (!q) return null
  for (const [name, b] of Object.entries(BASE)) {
    if (b.axis !== axis || [...b.layers].sort().join() !== want) continue
    if (q === 2) return `${name}2`
    return q === (b.quarters + 4) % 4 ? name : `${name}'`
  }
  return null
}

const AXIS_INDEX = { x: 0, y: 1, z: 2 } as const

function rotate(v: Vec3, axis: Axis, quarters: number): Vec3 {
  let [x, y, z] = v
  for (let i = ((quarters % 4) + 4) % 4; i > 0; i--) {
    if (axis === 'x') [y, z] = [-z, y]
    else if (axis === 'y') [z, x] = [-x, z]
    else [x, y] = [-y, x]
  }
  return [x, y, z]
}

/** perm[dest] = src */
export type Perm = Uint8Array

const permCache = new Map<Move, Perm>()
export function movePerm(move: Move): Perm {
  let p = permCache.get(move)
  if (p) return p
  const { axis, layers, quarters } = moveSpec(move)
  p = Uint8Array.from({ length: 54 }, (_, i) => i)
  for (const s of STICKERS) {
    if (!layers.includes(s.pos[AXIS_INDEX[axis]])) continue
    p[STICKER_AT.get(key(rotate(s.pos, axis, quarters), rotate(s.normal, axis, quarters)))!] = s.index
  }
  permCache.set(move, p)
  return p
}

export const IDENTITY: Perm = Uint8Array.from({ length: 54 }, (_, i) => i)

/** Permutation of doing `a`, then `b`. Also applies move `b` to a sticker-identity state `a`. */
export function compose(a: Perm, b: Perm): Perm {
  const out = new Uint8Array(54)
  for (let i = 0; i < 54; i++) out[i] = a[b[i]]
  return out
}

export function algPerm(alg: string | readonly Move[]): Perm {
  const moves = typeof alg === 'string' ? parseAlg(alg) : alg
  return moves.reduce((p, m) => compose(p, movePerm(m)), IDENTITY)
}

export function applyPerm(state: Facelets, p: Perm): Facelets {
  let out = ''
  for (let i = 0; i < 54; i++) out += state[p[i]]
  return out
}

export const applyMove = (s: Facelets, m: Move): Facelets => applyPerm(s, movePerm(m))
export const applyAlg = (s: Facelets, a: string | readonly Move[]): Facelets => applyPerm(s, algPerm(a))

export const invertMove = (m: Move): Move => (m[1] === '2' ? m : m[1] === "'" ? m[0] : `${m[0]}'`)
export const invertAlg = (a: string | readonly Move[]): Move[] =>
  (typeof a === 'string' ? parseAlg(a) : [...a]).reverse().map(invertMove)

/** Solved in any whole-cube orientation. */
export const isSolved = (s: Facelets): boolean =>
  FACES.every((_, f) => s.slice(f * 9, f * 9 + 9) === s[f * 9].repeat(9))

export const isRotation = (m: Move): boolean => /^[xyz]/.test(m)

/** Turns, not counting whole-cube rotations (outer/slice/wide turn metric). */
export const countMoves = (moves: readonly Move[]): number => moves.filter((m) => !isRotation(m)).length

/** Cancel and merge neighbouring turns of the same layer: R R -> R2, U U' -> nothing. */
export function simplify(moves: readonly Move[]): Move[] {
  const out: Move[] = []
  const amount = (m: Move) => (m[1] === '2' ? 2 : m[1] === "'" ? 3 : 1)
  for (const m of moves) {
    const last = out[out.length - 1]
    if (last && last[0] === m[0]) {
      out.pop()
      const n = (amount(last) + amount(m)) % 4
      if (n) out.push(m[0] + ['', '', '2', "'"][n])
    } else out.push(m)
  }
  return out
}
