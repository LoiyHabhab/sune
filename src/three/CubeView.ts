import { SOLVED, applyMove, type Face, type Facelets, type Move } from '../core/cube'

export interface CubeViewOptions {
  interactive?: boolean
  onMove?: (move: Move) => void
  quality?: 'high' | 'low'
  reducedMotion?: boolean
}
/** Placeholder with the final interface; the real renderer replaces this file. */
export class CubeView {
  private s: Facelets = SOLVED
  constructor(_host: HTMLElement, _opts: CubeViewOptions = {}) {}
  get state() { return this.s }
  setState(s: Facelets) { this.s = s }
  async play(move: Move, ms = 300) { await new Promise((r) => setTimeout(r, ms)); this.s = applyMove(this.s, move) }
  finishNow() {}
  setInteractive(_on: boolean) {}
  setFocus(_stickers: number[] | null) {}
  showHint(_move: Move | null) {}
  setView(_preset: 'default' | 'top' | Face, _ms?: number) {}
  celebrate() {}
  snapshot(_size: number) { return '' }
  dispose() {}
}
