import { useCallback, useEffect, useRef, useState } from 'react'
import { SOLVED, invertMove, isRotation, isSolved, type Move } from '../core/cube'
import { newScramble } from '../solver/client'
import type { CubeView } from '../three/CubeView'
import { Pad, PlayTabs } from './Pad'
import { Progress } from './Progress'
import { cheer, click } from './sound'
import { NO_SOLVES, averageOf, formatMs, timeOf, turnCount, useStored, type SolveRecord } from './store'

type Phase = 'free' | 'scrambling' | 'ready' | 'running' | 'solved'
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export function Play({ view, registerOnMove, onSolveThis }: { view: CubeView; registerOnMove: (fn: ((m: Move) => void) | null) => void; onSolveThis: () => void }) {
  const [phase, setPhase] = useState<Phase>('free')
  const [history, setHistory] = useState<Move[]>([])
  const [elapsed, setElapsed] = useState(0)
  const [error, setError] = useState('')
  const [solves, setSolves] = useStored<SolveRecord[]>('solves', NO_SOLVES)
  const [beaten, setBest] = useState<number | null>(null)
  const mine = solves.filter((s) => s.kind === 'virtual')
  const best = Math.min(...mine.map(timeOf))
  const bestRef = useRef(best); bestRef.current = best
  const phaseRef = useRef(phase); phaseRef.current = phase
  const t0 = useRef(0), turns = useRef(0), scramble = useRef(''), alive = useRef(true)

  /** The list is kept in a ref as well, so quick undo taps never read a stale one. */
  const past = useRef<Move[]>([])
  const remember = useCallback((h: Move[]) => { past.current = h; setHistory(h) }, [])
  /** Called once per turn, after it is on the cube. */
  const landed = useCallback((m: Move) => {
    if (!isRotation(m)) turns.current++
    click()
    if (phaseRef.current === 'ready' && !isRotation(m)) { t0.current = performance.now(); phaseRef.current = 'running'; setPhase('running') }
    if (phaseRef.current === 'running' && isSolved(view.state)) {
      const ms = performance.now() - t0.current
      phaseRef.current = 'solved'
      setElapsed(ms); setPhase('solved'); view.celebrate()
      const isBest = ms < bestRef.current
      setBest(isBest && Number.isFinite(bestRef.current) ? bestRef.current : null)
      cheer(isBest)
      setSolves((s) => [...s, { at: Date.now(), ms, kind: 'virtual', scramble: scramble.current, turns: turns.current }])
    }
  }, [setSolves, view])

  const turn = useCallback((m: Move, undo = false) => {
    if (phaseRef.current === 'scrambling') return
    remember(undo ? past.current.slice(0, -1) : [...past.current, m])
    void view.play(m, 150).then(() => { if (alive.current) landed(m) })
  }, [landed, remember, view])

  useEffect(() => view.setState(SOLVED), [view])
  useEffect(() => {
    alive.current = true
    view.setInteractive(true)
    registerOnMove((m) => { remember([...past.current, m]); landed(m) })
    return () => { alive.current = false; registerOnMove(null); view.finishNow(); view.setInteractive(false) }
  }, [landed, registerOnMove, remember, view])

  useEffect(() => {
    if (phase !== 'running') return
    let raf = 0
    const tick = () => { setElapsed(performance.now() - t0.current); raf = requestAnimationFrame(tick) }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [phase])

  async function start() {
    setPhase('scrambling'); phaseRef.current = 'scrambling'
    remember([]); setElapsed(0); setError(''); turns.current = 0
    view.setInteractive(false)
    try {
      const moves = await newScramble()
      if (!alive.current) return
      scramble.current = moves.join(' ')
      view.setState(SOLVED)
      const ms = reducedMotion() ? 0 : 75
      for (const m of moves) { if (!alive.current) return; await view.play(m, ms); if (ms) click(0.45) }
      phaseRef.current = 'ready'; setPhase('ready')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not scramble.'); phaseRef.current = 'free'; setPhase('free')
    }
    if (alive.current) view.setInteractive(true)
  }
  const undo = () => { const m = past.current[past.current.length - 1]; if (m) turn(invertMove(m), true) }
  const reset = () => { view.setState(SOLVED); remember([]); setElapsed(0); phaseRef.current = 'free'; setPhase('free') }

  const avg = averageOf(mine, 5)
  return (
    <div className="pane play">
      <PlayTabs on="free" />
      <p className={`clock ${phase}`} role="timer">{formatMs(elapsed)}</p>
      <p className="clock-note">{{
        free: 'Drag a face to turn it. Drag beside the cube to look around.',
        scrambling: 'Scrambling',
        ready: 'Look it over. The clock starts with your first turn.',
        running: turnCount(turns.current),
        solved: beaten ? `New best, ${formatMs(beaten - elapsed)} faster. ${turnCount(turns.current)}.` : mine.length === 1 ? `Your first solve here, in ${turnCount(turns.current)}. That is the time to beat.` : `Solved in ${turnCount(turns.current)}.`,
      }[phase]}</p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        <button className="btn primary" onClick={start} disabled={phase === 'scrambling'}>{phase === 'free' ? 'Scramble and play' : 'New scramble'}</button>
        <button className="btn" onClick={onSolveThis} disabled={phase === 'scrambling'}>Show me how</button>
      </div>
      <Pad turn={turn} undo={undo} reset={reset} canUndo={!!history.length} disabled={phase === 'scrambling'} />
      <dl className="stats">
        <div><dt>Best</dt><dd>{mine.length ? formatMs(best) : '–'}</dd></div>
        <div><dt>Average of 5</dt><dd>{avg === null ? '–' : formatMs(avg)}</dd></div>
        <div><dt>Solves</dt><dd>{mine.length}</dd></div>
      </dl>
      <Progress solves={mine} />
      <p className="hint-keys">Keyboard: U D L R F B turn a face, M E S the slices, X Y Z the whole cube. Hold Shift to reverse.</p>
    </div>
  )
}
