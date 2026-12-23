/** The order faces are shown in, the words for it, and what a captured set amounts to so far. */
import { FACES, type Face, type Facelets } from '../core/cube'
import { hueDistance, roughColor, COLOR_INFO, type RGB } from './color'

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

/** State so far for the live 3D cube: captured faces by quick reading, '.' elsewhere. */
export function partialState(shots: Shots): Facelets {
  const known = knownCentres(shots)
  return FACES.map((f) => shots[f]?.map((c, i) => (i === 4 ? f : roughColor(c, known).face)).join('') ?? '.'.repeat(9)).join('')
}

const ALIKE: Partial<Record<Face, Face>> = { R: 'L', L: 'R', U: 'D', D: 'U' }
/**
 * Which face is in view. Trusts the guided order unless the centre clearly says otherwise, and never
 * argues over red against orange or white against yellow: the final reading settles those.
 */
export function recogniseFace(centre: RGB, expected: Face, shots: Shots): { face: Face; repeat: boolean } {
  const known = knownCentres(shots)
  delete known[expected]
  const repeat = (Object.keys(known) as Face[]).find((f) => hueDistance(centre, known[f]!) < 0.03)
  const guess = roughColor(centre, known)
  if (repeat && guess.face === repeat) return { face: repeat, repeat: true }
  if (guess.face === expected || ALIKE[expected] === guess.face || guess.confidence < 0.4) return { face: expected, repeat: false }
  return { face: guess.face, repeat: !!shots[guess.face] }
}
