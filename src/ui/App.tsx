import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { SOLVED, applyAlg, isSolved, type Facelets, type Move } from '../core/cube'
import { normalizeRotation, randomCube } from '../core/pieces'
import { Scanner } from '../scan/Scanner'
import { warm } from '../solver/client'
import { CubeView } from '../three/CubeView'
import { Learn } from './Learn'
import { Play, reducedMotion } from './Play'
import { Solve } from './Solve'
import { Timer } from './Timer'

const NAV = [['solve', 'Solve'], ['play', 'Play'], ['learn', 'Learn'], ['timer', 'Timer']] as const
const readRoute = () => location.hash.slice(1).split('/').filter(Boolean)

export function App() {
  const [route, setRoute] = useState(readRoute)
  const [view, setView] = useState<CubeView | null>(null)
  const [failed, setFailed] = useState(false)
  const [cube, setCube] = useState<Facelets | null>(null)
  const host = useRef<HTMLDivElement>(null), pane = useRef<HTMLElement>(null)
  const onMove = useRef<((m: Move) => void) | null>(null)
  const page = NAV.some(([k]) => k === route[0]) || route[0] === 'scan' ? route[0] : 'solve'

  useEffect(() => {
    const h = () => { setRoute(readRoute()); pane.current?.scrollTo(0, 0); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', h)
    return () => window.removeEventListener('hashchange', h)
  }, [])
  useEffect(() => {
    let v: CubeView
    try { v = new CubeView(host.current!, { onMove: (m) => onMove.current?.(m), reducedMotion: reducedMotion() }) } catch (e) { console.error(e); setFailed(true); return }
    setView(v); warm()
    return () => v.dispose()
  }, [])
  // Each screen starts from a settled camera and a clean cube.
  useEffect(() => {
    if (!view) return
    view.setView('default', 500)
    if (page === 'play') view.setState(SOLVED)
    if (page === 'scan') { view.setInteractive(false); view.setState('.'.repeat(54)) }
    if (page === 'solve' && !cube) view.setState(DEMO)
  }, [page, view, cube])

  const register = useCallback((fn: ((m: Move) => void) | null) => { onMove.current = fn }, [])
  const solveFrom = (s: Facelets) => { setCube(s); location.hash = 'solve' }
  const showHow = () => { view!.finishNow(); const s = view!.state; solveFrom(isSolved(s) ? randomCube() : applyAlg(s, normalizeRotation(s))) }

  let body: ReactNode = null
  if (view) {
    if (page === 'scan') body = <div className="pane"><Scanner onProgress={(s) => view.setState(s)} onComplete={solveFrom} onCancel={() => { location.hash = 'solve' }} /></div>
    else if (page === 'play') body = <Play view={view} registerOnMove={register} onSolveThis={showHow} />
    else if (page === 'timer') body = <Timer view={view} />
    else if (page === 'learn') body = <Learn view={view} path={route.slice(1)} />
    else body = <Solve view={view} cube={cube} onCube={setCube} onScan={() => { location.hash = 'scan' }} />
  }
  return (
    <div className={`app page-${page}`}>
      <header>
        <a className="brand" href="#solve"><img src="./icon.svg" alt="" width="28" height="28" />Sune</a>
        <nav aria-label="Main">{NAV.map(([k, n]) => <a key={k} href={`#${k}`} aria-current={page === k || (k === 'solve' && page === 'scan') ? 'page' : undefined}>{n}</a>)}</nav>
      </header>
      <div className="stage" ref={host} role="img" aria-label="3D cube" />
      <main ref={pane}>{failed ? <div className="pane"><h1>The 3D cube needs WebGL</h1><p>Your browser has it turned off or does not support it. Turn on hardware acceleration, or try another browser.</p></div> : body}</main>
    </div>
  )
}
/** A handsome mixed-up cube for the first screen. */
const DEMO = applyAlg(SOLVED, "R U R' F2 L' D B2 U' R2 F")
