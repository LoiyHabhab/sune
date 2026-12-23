/** The order faces are shown in, the words for it, and what a captured set amounts to so far. */
import { FACES, type Face, type Facelets } from '../core/cube'
import { TURNED } from './orient'
import { hueDistance, neutralise, roughColor, COLOR_INFO, type RGB } from './color'

export type Shots = Partial<Record<Face, RGB[]>>

export interface Step {
  face: Face
  /** Centre colour of the neighbour that must be at the top of the picture (see FACE_FRAMES in cube.ts). */
  top: Face
  /** How to get here from the step before. */
  how: string
  /** The same, when the camera faces the person and left and right would mislead. */
  howMirrored?: string
}

export const STEPS: readonly Step[] = [
  { face: 'F', top: 'U', how: 'Hold the cube with the white centre on top and the green centre facing the camera.' },
  { face: 'R', top: 'U', how: 'Keep white on top. Turn the whole cube left, so the red centre faces the camera.', howMirrored: 'Keep white on top. Turn the whole cube so the red centre faces the camera.' },
  { face: 'B', top: 'U', how: 'Keep white on top. Turn left again, so the blue centre faces the camera.', howMirrored: 'Keep white on top. Turn the whole cube the same way again, so the blue centre faces the camera.' },
  { face: 'L', top: 'U', how: 'Keep white on top. Turn left again, so the orange centre faces the camera.', howMirrored: 'Keep white on top. Turn the same way again, so the orange centre faces the camera.' },
  { face: 'U', top: 'B', how: 'Turn once more, back to green. Then tip the top towards the camera: white faces it, blue is at the top.' },
  { face: 'D', top: 'F', how: 'Tip the cube the other way, past green, until yellow faces the camera and green is at the top.' },
]
export const stepOf = (f: Face): Step => STEPS.find((s) => s.face === f)!
/** For a face shown out of order, where the step-by-step wording would not make sense. */
export const placeWords = ({ face, top }: Step) =>
  `Point the ${COLOR_INFO[face].name} centre at the camera, with the ${COLOR_INFO[top].name} side at the top of the picture.`

export const capital = (s: string) => s[0].toUpperCase() + s.slice(1)
export const BLANK: Facelets = '.'.repeat(54)
export const blankWithCentres: Facelets = Array.from({ length: 54 }, (_, i) => (i % 9 === 4 ? FACES[Math.floor(i / 9)] : '.')).join('')

export const knownCentres = (shots: Shots): Partial<Record<Face, RGB>> =>
  Object.fromEntries(FACES.flatMap((f) => (shots[f] ? [[f, shots[f][4]]] : [])))

/** Every captured side, and the one in view if given, as they would look without the colour of the room light. */
export function inNeutralLight(shots: Shots, view: readonly RGB[] = []): { shots: Shots; view: RGB[] } {
  const fix = neutralise([...FACES.flatMap((f) => shots[f] ?? []), ...view])
  return { shots: Object.fromEntries(FACES.flatMap((f) => (shots[f] ? [[f, shots[f]!.map(fix)]] : []))), view: view.map(fix) }
}

/** State so far for the live 3D cube: captured faces by quick reading, '.' elsewhere. */
export function partialState(raw: Shots): Facelets {
  const { shots } = inNeutralLight(raw)
  const known = knownCentres(shots)
  return FACES.map((f) => shots[f]?.map((c, i) => (i === 4 ? f : roughColor(c, known).face)).join('') ?? '.'.repeat(9)).join('')
}

const ALIKE: Partial<Record<Face, Face>> = { R: 'L', L: 'R', U: 'D', D: 'U' }
export interface Seen {
  face: Face
  /** This side is already captured. */
  repeat: boolean
  /** False when the centre cannot be named: never capture that by itself. */
  sure: boolean
}
/**
 * Which face is in view, by its own centre colour. Sides may come in any order. What was asked for
 * only settles red against orange and white against yellow when those are close, never anything else:
 * the final reading compares all six centres and sorts such pairs out.
 */
export function recogniseFace(centre: RGB, expected: Face, shots: Shots): Seen {
  const known = knownCentres(shots)
  delete known[expected]
  const guess = roughColor(centre, known), captured = known[guess.face]
  if (guess.face === expected) return { face: expected, repeat: false, sure: guess.confidence > 0.2 }
  if (ALIKE[expected] === guess.face) {
    if (captured && hueDistance(centre, captured) < 0.03) return { face: guess.face, repeat: true, sure: true }
    if (captured || guess.confidence < 0.55) return { face: expected, repeat: false, sure: true }
  }
  return { face: guess.face, repeat: !!captured, sure: guess.confidence > 0.3 }
}

/** The same nine tiles, however the side is turned. */
export const sameSide = (a: readonly RGB[], b: readonly RGB[]): boolean =>
  hueDistance(a[4], b[4]) < 0.06 && TURNED.some((t) => t.filter((from, i) => hueDistance(a[i], b[from]) < 0.06).length >= 8)
export const sameLabels = (a: string, b: string): boolean => TURNED.some((t) => t.every((from, i) => a[i] === b[from]))
export const labelsOf = (colors: readonly RGB[], known: Partial<Record<Face, RGB>>): string => colors.map((c) => roughColor(c, known).face).join('')
