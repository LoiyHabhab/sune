import { SOLVED, algPerm, applyAlg, invertAlg, type Facelets } from '../core/cube'
import { CORNERS, EDGES } from '../core/pieces'
import type { AlgCase } from '../data/types'

export const YELLOW_UP = applyAlg(SOLVED, 'z2')
const CUBIE_OF = new Map<number, readonly number[]>([...CORNERS, ...EDGES].flatMap((c) => c.map((i): [number, readonly number[]] => [i, c])))
const isLastLayer = (label: number) => CUBIE_OF.get(label)?.some((i) => Math.floor(i / 9) === 3) ?? false

/** The case as you meet it, with stickers that do not matter greyed out. */
export function caseState(c: Pick<AlgCase, 'alg' | 'set'>): Facelets {
  const p = algPerm(['z2', ...invertAlg(c.alg)])
  return Array.from(p, (label) => {
    const face = 'URFDLB'[Math.floor(label / 9)]
    if (c.set === 'pll' || label % 9 === 4) return face
    if (c.set === 'f2l') return isLastLayer(label) ? '.' : face
    return isLastLayer(label) && face !== 'D' ? '.' : face
  }).join('')
}
