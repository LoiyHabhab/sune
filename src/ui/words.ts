import type { Move } from '../core/cube'

/** Turns in words for someone who holds the cube and does not know the letters yet. */
const PLAIN: Record<string, [string, string, string]> = {
  R: ['Right side up, away from you', 'Right side down, towards you', 'Right side, half way round'],
  L: ['Left side down, towards you', 'Left side up, away from you', 'Left side, half way round'],
  U: ['Top layer to the left', 'Top layer to the right', 'Top layer, half way round'],
  D: ['Bottom layer to the right', 'Bottom layer to the left', 'Bottom layer, half way round'],
  F: ['Front side, like a clock hand', 'Front side, back against the clock', 'Front side, half way round'],
  B: ['Back side: its top goes to the left', 'Back side: its top goes to the right', 'Back side, half way round'],
  M: ['Middle slice down, towards you', 'Middle slice up, away from you', 'Middle slice, half way round'],
  E: ['Middle layer to the right', 'Middle layer to the left', 'Middle layer, half way round'],
  S: ['Slice behind the front, like a clock hand', 'Slice behind the front, against the clock', 'Slice behind the front, half way round'],
  r: ['Right two layers up', 'Right two layers down', 'Right two layers, half way round'],
  l: ['Left two layers down', 'Left two layers up', 'Left two layers, half way round'],
  u: ['Top two layers to the left', 'Top two layers to the right', 'Top two layers, half way round'],
  d: ['Bottom two layers to the right', 'Bottom two layers to the left', 'Bottom two layers, half way round'],
  f: ['Front two layers, like a clock hand', 'Front two layers, against the clock', 'Front two layers, half way round'],
  b: ['Back two layers: the top goes left', 'Back two layers: the top goes right', 'Back two layers, half way round'],
  x: ['Tip the whole cube back, away from you', 'Tip the whole cube forward, towards you', 'Flip the whole cube over, so the back faces you'],
  y: ['Turn the whole cube, so its right side faces you', 'Turn the whole cube, so its left side faces you', 'Turn the whole cube, so its back faces you'],
  z: ['Tip the whole cube to the right', 'Tip the whole cube to the left', 'Turn the whole cube upside down'],
}
export const inWords = (m: Move) => PLAIN[m[0]][m[1] === '2' ? 2 : m[1] === "'" ? 1 : 0]
