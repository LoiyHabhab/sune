import { EDGES } from '../src/core/pieces'
import type { Page } from '../src/data/lessons'

/** Which arms of the top cross match the centre of their side. */
export const matching = (s: string) => ['right', 'front', 'left', 'back'].filter((_, k) => EDGES[k].every((i) => s[i] === s[Math.floor(i / 9) * 9 + 4]))
/** The pointed-out corner has the colours of the three sides it touches. */
export const FOCUSED = (p: Page) => p.kind === 'look' && p.focus!.map((i) => p.cube[i]).sort().join() === p.focus!.map((i) => p.cube[Math.floor(i / 9) * 9 + 4]).sort().join()
