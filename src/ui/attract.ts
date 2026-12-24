import { SOLVED, applyAlg, invertAlg, parseAlg } from '../core/cube'
import type { CubeView } from '../three/CubeView'
import { reducedMotion } from './Play'

const DEMO = parseAlg("R U R' F2 L' D B2 U' R2 F")
/** First screen: the cube quietly solves itself a few times, then rests so it does not drain a battery. */
export function attract(view: CubeView): () => void {
  let live = true
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
  view.setState(applyAlg(SOLVED, DEMO))
  if (!reducedMotion()) void (async () => {
    for (let round = 0; live && round < 3; round++) {
      await wait(1600)
      for (const m of invertAlg(DEMO)) { if (!live) return; await view.play(m, 520); await wait(180) }
      if (!live) return
      view.celebrate()
      await wait(3800)
      for (const m of DEMO) { if (!live) return; await view.play(m, 130) }
    }
  })()
  return () => { live = false }
}
