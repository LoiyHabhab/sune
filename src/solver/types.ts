import type { Facelets, Move } from '../core/cube'

export type Method = 'beginner' | 'cfop2' | 'cfop' | 'shortest'
export interface SolutionStep {
  /** Stage the step belongs to: "Cross", "F2L", ... Consecutive steps with one stage are grouped. */
  stage: string
  title: string
  /** What to look for and why these moves, in plain words. */
  text: string
  moves: Move[]
  /** Case in ALGS this step uses, if any. */
  caseId?: string
  /** Sticker positions of the pieces this step is about, before its first move. */
  focus: number[]
}
export interface Solution { method: Method; start: Facelets; steps: SolutionStep[]; turns: number }
