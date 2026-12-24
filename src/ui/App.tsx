import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { FACES, applyAlg, isSolved, type Facelets, type Move } from '../core/cube'
import { normalizeRotation, randomCube } from '../core/pieces'
import { Scanner } from '../scan/Scanner'
import { warm } from '../solver/client'
import { CubeView } from '../three/CubeView'
import { Learn } from './Learn'
import { Play, reducedMotion } from './Play'
import { Icon } from './Icon'
import { Solve } from './Solve'
import { useStored } from './store'
import { Challenges } from './Challenges'
import { Safe } from './Safe'
import { Timer } from './Timer'

const NAV = [['solve', 'Solve'], ['play', 'Play'], ['learn', 'Learn'], ['timer', 'Timer']] as const
/** The person's own cube, an example, and the one from the Play screen. */
const SLOTS = ['mine', 'example', 'screen'] as const
export type Slot = (typeof SLOTS)[number]
const NO_CUBES: Partial<Record<Slot, Facelets>> = {}
const readRoute = () => location.hash.slice(1).split('/').filter(Boolean)

export function App() {
  const [route, setRoute] = useState(readRoute)
  const [view, setView] = useState<CubeView | null>(null)
  const [failed, setFailed] = useState(false)
  /** Cubes being solved, kept so a reload or a phone clearing its memory loses nothing. */
  const [cubes, setCubes] = useStored<Partial<Record<Slot, Facelets>>>('cubes', NO_CUBES)
  const [sound, setSound] = useStored('sound', true)
  const host = useRef<HTMLDivElement>(null), pane = useRef<HTMLElement>(null)
  const swing = useRef(0)
  const onMove = useRef<((m: Move) => void) | null>(null)
  const page = NAV.some(([k]) => k === route[0]) || route[0] === 'scan' ? route[0] : 'solve'
  /** #solve is the first screen; #solve/mine and the others show a solution, so the back button works. */
  const slot = page === 'solve' ? SLOTS.find((s) => s === route[1]) : undefined
  const cube = (slot && cubes[slot]) || null
  const lastSolve = useRef('#solve')
  if (page === 'solve') lastSolve.current = cube ? `#solve/${slot}` : '#solve'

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
    clearTimeout(swing.current)
    view.setView('default', 500)
    if (page === 'scan') { view.setInteractive(false); view.setState('.'.repeat(54)) }
  }, [page, view, slot])

  const register = useCallback((fn: ((m: Move) => void) | null) => { onMove.current = fn }, [])
  /** Fill in the side just scanned and swing round to show it, then come back. */
  const scanned = (s: Facelets) => {
    const old = view!.state
    view!.setState(s)
    const changed = FACES.filter((_, f) => s.slice(f * 9, f * 9 + 9) !== old.slice(f * 9, f * 9 + 9))
    clearTimeout(swing.current)
    if (changed.length !== 1) return view!.setView('default')
    view!.setView(changed[0], 450)
    swing.current = window.setTimeout(() => view!.setView('default', 600), 1300)
  }
  const open = (s: Facelets, as: Slot) => { setCubes((c) => ({ ...c, [as]: s })); location.hash = `solve/${as}` }
  /** Takes the scanner's place in the history: going back from a solution should not reopen the camera. */
  const scanDone = (s: Facelets) => { setCubes((c) => ({ ...c, mine: s })); location.replace('#solve/mine') }
  const showHow = () => { view!.finishNow(); const s = view!.state; open(isSolved(s) ? randomCube() : applyAlg(s, normalizeRotation(s)), 'screen') }

  let body: ReactNode = null
  if (view) {
    if (page === 'scan') body = <div className="pane"><Scanner onProgress={scanned} onComplete={scanDone} onCancel={() => { location.hash = 'solve' }} /></div>
    else if (page === 'play' && route[1] === 'challenges') body = <Challenges view={view} registerOnMove={register} id={route[2]} />
    else if (page === 'play') body = <Play view={view} registerOnMove={register} onSolveThis={showHow} />
    else if (page === 'timer') body = <Timer view={view} />
    else if (page === 'learn') body = <Learn view={view} registerOnMove={register} path={route.slice(1)} />
    else body = <Solve view={view} registerOnMove={register} cube={cube} slot={slot} onExample={() => open(randomCube(), 'example')} onHome={() => { location.hash = 'solve' }} onResume={cubes.mine ? () => { location.hash = 'solve/mine' } : undefined} onScan={() => { location.hash = 'scan' }} />
  }
  return (
    <div className={`app page-${page}${page === 'learn' || (page === 'play' && route[1]) ? ` learn-${route[2] || ['notation', 'methods'].includes(route[1]) ? 'cube' : 'list'}${route[1] === 'lesson' ? ' in-lesson' : ''}` : ''}`}>
      <header>
        <a className="brand" href="#solve"><img src="./icon.svg" alt="" width="28" height="28" />Sune</a>
        <button className="icon sound" onClick={() => setSound(!sound)} aria-pressed={sound} aria-label="Turn sounds"><Icon name={sound ? 'sound' : 'mute'} /></button>
        <nav aria-label="Main">{NAV.map(([k, n]) => <a key={k} href={k === 'solve' && page !== 'solve' && page !== 'scan' ? lastSolve.current : `#${k}`} aria-current={page === k || (k === 'solve' && page === 'scan') ? 'page' : undefined}>{n}</a>)}</nav>
      </header>
      <div className="stage">
        <div className="host" ref={host} role="img" aria-label="3D cube" />
        <button className="icon centre" onClick={() => view?.setView('default', 400)} aria-label="Straighten the view"><Icon name="centre" /></button>
      </div>
      <main ref={pane}>{failed ? <div className="pane"><h1>The 3D cube needs WebGL</h1><p>Your browser has it turned off or does not support it. Turn on hardware acceleration, or try another browser.</p></div> : <Safe at={route.join('/')}>{body}</Safe>}</main>
    </div>
  )
}
