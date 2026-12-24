import { useEffect, useRef, useState } from 'react'
import { FACES, SOLVED, applyAlg, invertAlg, parseAlg } from '../core/cube'
import type { CubeView } from '../three/CubeView'

const MIX = parseAlg("R U R' F2 L' D B2 U' R2 F"), SCRAMBLED = applyAlg(SOLVED, MIX)
const PAGES = [
  ['Show it your cube', 'Turn your cube in front of the camera. Each side is saved as soon as it is read, in any order.'],
  ['Follow the arrows', 'An arrow shows every turn. Make it on your own cube, then go on. Hands full? Go hands-free and just say "next".'],
  ['Have you solved one before?', 'If not, the lessons take you there from zero, one small step at a time. If you have, scan your cube or look around.'],
] as const

/** Three short pages on the first visit, each acted out by the cube. */
export function Tour({ view, onDone, onLearn, onScan }: { view: CubeView; onLearn: () => void; onDone: () => void; onScan: () => void }) {
  const [page, setPage] = useState(0)
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    let live = true
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
    view.finishNow(); view.showHint(null); view.setInteractive(false)
    void (async () => {
      if (page === 0) {
        view.setState('.'.repeat(54))
        for (let n = 1; n <= 6; n++) { await wait(n === 1 ? 700 : 480); if (!live) return; view.setState(FACES.map((_, f) => (['F', 'R', 'U', 'B', 'L', 'D'].indexOf(FACES[f]) < n ? SCRAMBLED.slice(f * 9, f * 9 + 9) : '.'.repeat(9))).join('')) }
      } else if (page === 1) {
        view.setState(SCRAMBLED)
        for (const m of invertAlg(MIX)) { view.showHint(m); await wait(1000); if (!live) return; view.showHint(null); await view.play(m, 480); if (!live) return }
        view.celebrate()
      } else {
        view.setState(SOLVED); await wait(500)
        for (const m of parseAlg('M2 E2 S2')) { if (!live) return; await view.play(m, 520); await wait(120) }
      }
    })()
    if (page) title.current?.focus({ preventScroll: true })
    return () => { live = false; view.showHint(null) }
  }, [page, view])
  const last = page === PAGES.length - 1
  return (
    <div className="pane intro tour">
      <div className="row between top"><span className="dots" role="img" aria-label={`Page ${page + 1} of ${PAGES.length}`}>{PAGES.map((_, i) => <i key={i} className={i === page ? 'on' : ''} />)}</span><button className="btn quiet" onClick={onDone}>Skip</button></div>
      <h1 ref={title} tabIndex={-1}>{PAGES[page][0]}</h1>
      <p>{PAGES[page][1]}</p>
      <div className="row">
        {last ? <><button className="btn primary" onClick={onLearn}>Teach me</button><button className="btn" onClick={onScan}>Scan my cube</button></>
          : <button className="btn primary" onClick={() => setPage(page + 1)}>Next</button>}
        {page > 0 && <button className="btn quiet" onClick={() => setPage(page - 1)}>Back</button>}
      </div>
    </div>
  )
}
