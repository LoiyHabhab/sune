import { expect, test } from 'vitest'
import { solve } from '../src/solver/solve'
import { checkMethod } from './checkMethod'

checkMethod('cfop', 200, 72, 95)

test('a pair stuck in two different wrong slots', () => {
  for (const s of ['LRLDULUUDLFBDRLDLBRFFFFRBUBRBRRDUFDLULFRLDDBUDFFBBUUBR', 'LDBDUURBDLRDDRDFURDLFFFLRURUBURDLLUDUFFFLLUBBLRFBBRBFB'])
    for (const m of ['cfop', 'cfop2'] as const) expect(solve(s, m).turns).toBeGreaterThan(0)
})
