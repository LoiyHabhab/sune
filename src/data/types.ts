export type AlgSet = 'f2l' | 'oll' | 'pll'

/** One learnable case. `alg` SOLVES the case; the case picture is the inverse of `alg` applied to a solved cube held yellow up. */
export interface AlgCase {
  /** Stable id: f2l-1..41, oll-1..57 (standard numbering), pll-aa, pll-t, ... */
  id: string
  set: AlgSet
  name: string
  /** Shape or family: "Dot", "T shapes", "Adjacent corner swap", "Free pairs"... */
  group: string
  /** Main fingertrick-friendly algorithm. Brackets may mark triggers. */
  alg: string
  alts?: string[]
  /** One or two sentences: how to recognise it. */
  recognize: string
  /** One sentence: how to execute or remember it. */
  tip?: string
  /** Chance of the case, as "1/54". OLL and PLL only. */
  odds?: string
  /** Part of the 2-look subset, which is what to learn first. */
  twoLook?: 'edges-orient' | 'corners-orient' | 'corners-permute' | 'edges-permute'
}

export interface MethodStage { name: string; goal: string; detail: string; moves: string }
export interface MethodGuide {
  id: string
  name: string
  oneLine: string
  /** Average moves, human solving, e.g. "55-60". */
  moves: string
  algCount: string
  bestFor: string
  stages: MethodStage[]
  pros: string[]
  cons: string[]
}
/** A step of the roadmap from first solve to sub-15. */
export interface RoadmapStep {
  id: string; title: string; target: string; why: string; drills: string[]; cases?: string[]
  /** The method in the Solve tab that walks through this level. */
  guide?: { method: 'beginner' | 'cfop2' | 'cfop'; label: string }
}
