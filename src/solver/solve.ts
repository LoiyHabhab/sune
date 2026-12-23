import { applyAlg, isSolved, type Facelets } from '../core/cube'
import { solveBeginner, solveCfop, turnsIn } from './human'
import { solveTwoPhase } from './twophase'
import type { Method, Solution, SolutionStep } from './types'

/** Solve a legal cube held white up, green front. Replays the answer before returning it. */
export function solve(start: Facelets, method: Method): Solution {
  let steps: SolutionStep[]
  if (method === 'beginner') steps = solveBeginner(start)
  else if (method === 'shortest') {
    const moves = solveTwoPhase(start)
    steps = moves.length ? [{ stage: 'Shortest', title: `${moves.length} moves`, text: 'Hold white on top and green facing you the whole time, and just follow the turns. A computer search found them, so there is no pattern to learn.', moves, focus: [] }] : []
  } else steps = solveCfop(start, method === 'cfop2')
  const end = steps.reduce((s, x) => applyAlg(s, x.moves), start)
  if (!isSolved(end)) throw new Error('The solver produced a wrong answer')
  return { method, start, steps, turns: turnsIn(steps) }
}
