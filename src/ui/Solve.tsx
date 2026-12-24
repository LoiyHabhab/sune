import { useCallback, useEffect, useState } from 'react'
import type { Facelets } from '../core/cube'
import { solveAsync } from '../solver/client'
import type { Method, Solution } from '../solver/types'
import type { CubeView } from '../three/CubeView'
import { Icon } from './Icon'
import { attract } from './attract'
import { Backup } from './Backup'
import { Tour } from './Tour'
import { Install } from './Install'
import { Player, type RegisterOnMove } from './Player'
import { cheer } from './sound'
import { firstVisit, turnCount, useStored } from './store'

const METHODS: { id: Method; name: string; about: string }[] = [
  { id: 'beginner', name: 'Easy', about: 'Layer by layer. Long, but only a handful of short patterns to remember.' },
  { id: 'cfop2', name: '2-look CFOP', about: 'The speedsolving method with 16 last-layer algorithms. The best next step after the easy way.' },
  { id: 'cfop', name: 'Full CFOP', about: 'What most fast solvers use: all 57 OLL and 21 PLL cases, one look each.' },
  { id: 'shortest', name: 'Computer', about: 'About 20 turns found by search. Nothing to learn, but it is the quickest way to fix a cube.' },
]

/** People who already use Sune do not need showing around. */
const known = !firstVisit()

export function Solve({ view, registerOnMove, cube, slot, onExample, onScan, onHome, onResume }: { slot?: string; onExample: () => void; onHome: () => void; onResume?: () => void; view: CubeView; registerOnMove: RegisterOnMove; cube: Facelets | null; onScan: () => void }) {
  const [method, setMethod] = useStored<Method>('method', 'beginner')
  const [toured, setToured] = useStored('toured', known)
  const [solution, setSolution] = useState<Solution | null>(null)
  const [error, setError] = useState('')
  const [turns, setTurns] = useState<Partial<Record<Method, number>>>({})

  useEffect(() => {
    if (cube) return view.setState(cube)
    view.setInteractive(false)
    if (toured) return attract(view)
  }, [cube, toured, view])
  useEffect(() => {
    if (!cube) return
    let live = true
    setError(''); setTurns({})
    // Every method is solved up front so their lengths can be compared.
    for (const m of METHODS) solveAsync(cube, m.id).then((s) => { if (live) setTurns((t) => ({ ...t, [m.id]: s.turns })) }, () => {})
    return () => { live = false }
  }, [cube])
  useEffect(() => {
    if (!cube) return
    let live = true
    setSolution(null)
    solveAsync(cube, method).then((s) => { if (live) setSolution(s) }, (e: Error) => { if (live) setError(e.message) })
    return () => { live = false }
  }, [cube, method])

  const example = slot === 'example'
  const finished = useCallback(() => { view.celebrate(); cheer() }, [view])

  if (!cube && !toured) return <Tour view={view} onDone={() => setToured(true)} onLearn={() => { setToured(true); location.hash = 'learn' }} onScan={() => { setToured(true); onScan() }} />
  if (!cube) return (
    <div className="pane intro">
      <h1>Solve the cube in your hands</h1>
      <p>Show each side to your camera, then follow the 3D solution one turn at a time.</p>
      {onResume && <button className="btn resume" onClick={onResume}>Return to your cube's solution</button>}
      <div className="row">
        <button className="btn primary" onClick={onScan}>Scan my cube</button>
        <a className="btn" href="#learn">Teach me to solve it</a>
        <button className="btn quiet" onClick={onExample}>Show me an example</button>
      </div>
      <p className="note">No cube with you? <a href="#play">Play on screen</a> instead. Camera pictures never leave your device.</p>
      <Install />
      <Backup />
      <button className="btn quiet again" onClick={() => setToured(false)}>Show me around</button>
    </div>
  )
  return (
    <div className="pane solve">
      <div className="row between top">
        <button className="btn quiet" onClick={onHome}><Icon name="back" />Back</button>
        <button className={`btn ${slot !== 'mine' ? 'primary' : ''}`} onClick={onScan}>{slot !== 'mine' ? 'Scan my cube' : 'Scan again'}</button>
      </div>
      {example && <p className="example"><b>Example cube.</b> Pick a method and watch it, or make each turn yourself.</p>}
      <div className="methods" role="radiogroup" aria-label="Method">
        {METHODS.map((m) => <button key={m.id} role="radio" aria-checked={m.id === method} onClick={() => setMethod(m.id)}><b>{m.name}</b><span>{turns[m.id] === undefined ? '\u00a0' : turnCount(turns[m.id]!)}</span></button>)}
      </div>
      <p className="note about">{METHODS.find((m) => m.id === method)!.about}</p>
      {error ? <p className="error" role="alert">{error}</p> : solution ? <Player key={method + cube} view={view} registerOnMove={registerOnMove} start={solution.start} steps={solution.steps} saveAs={method + cube} lessons={method === 'beginner'} onEnd={finished} /> : <p className="note">Working it out</p>}
      <div className="row foot">
        <button className="btn" onClick={onExample}>{example ? 'Another example' : 'Show me an example'}</button>
      </div>
    </div>
  )
}
