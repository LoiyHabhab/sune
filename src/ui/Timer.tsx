import { useCallback, useEffect, useRef, useState } from 'react'
import { SOLVED, applyAlg, type Move } from '../core/cube'
import { newScramble } from '../solver/client'
import type { CubeView } from '../three/CubeView'
import { cheer, click } from './sound'
import { NO_SOLVES, averageOf, formatMs, timeOf, useStored, type SolveRecord } from './store'

type Phase = 'idle' | 'holding' | 'armed' | 'running'

/** Timer for a real cube: scramble it to match the picture, hold to arm, release to start, touch to stop. */
export function Timer({ view }: { view: CubeView }) {
  const [scramble, setScramble] = useState<Move[]>([])
  const [error, setError] = useState('')
  const [phase, setPhase] = useState<Phase>('idle')
  const [elapsed, setElapsed] = useState(0)
  const [solves, setSolves] = useStored<SolveRecord[]>('solves', NO_SOLVES)
  const [news, setNews] = useState('')
  const solvesRef = useRef(solves); solvesRef.current = solves
  const ref = useRef<Phase>('idle'), t0 = useRef(0), hold = useRef(0), text = useRef(''), stoppedAt = useRef(0)
  const go = (p: Phase) => { ref.current = p; setPhase(p) }

  const fresh = useCallback(() => {
    newScramble().then((m) => { setScramble(m); setError(''); text.current = m.join(' '); view.setState(applyAlg(SOLVED, m)) }, (e: Error) => setError(e.message))
  }, [view])
  useEffect(() => { view.setInteractive(false); fresh() }, [fresh, view])

  const down = useCallback(() => {
    if (ref.current === 'running') {
      const ms = performance.now() - t0.current
      stoppedAt.current = performance.now()
      go('idle'); setElapsed(ms)
      const old = Math.min(...solvesRef.current.filter((s) => s.kind === 'real').map(timeOf))
      const first = !Number.isFinite(old)
      setNews(!first && ms < old ? `New best, ${formatMs(old - ms)} faster` : '')
      if (first || ms < old) cheer(!first)
      else click()
      setSolves((s) => [...s, { at: Date.now(), ms, kind: 'real', scramble: text.current }])
      fresh()
    } else if (ref.current === 'idle' && text.current && performance.now() - stoppedAt.current > 500) {
      go('holding')
      hold.current = window.setTimeout(() => { go('armed'); setElapsed(0) }, 400)
    }
  }, [fresh, setSolves])
  const up = useCallback(() => {
    clearTimeout(hold.current)
    if (ref.current === 'armed') { t0.current = performance.now(); go('running') } else if (ref.current === 'holding') go('idle')
  }, [])
  const cancel = useCallback(() => { clearTimeout(hold.current); if (ref.current !== 'running') go('idle') }, [])

  useEffect(() => {
    const isSpace = (e: KeyboardEvent) => e.code === 'Space' && !(e.target as HTMLElement).closest('input,select,textarea')
    const kd = (e: KeyboardEvent) => { if (ref.current === 'running' || isSpace(e)) { if (!e.repeat) down(); e.preventDefault() } }
    const ku = (e: KeyboardEvent) => { if (isSpace(e)) { e.preventDefault(); up() } }
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku); window.addEventListener('blur', cancel)
    return () => { clearTimeout(hold.current); window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); window.removeEventListener('blur', cancel) }
  }, [cancel, down, up])
  useEffect(() => {
    if (phase !== 'running') return
    let raf = 0
    const tick = () => { setElapsed(performance.now() - t0.current); raf = requestAnimationFrame(tick) }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [phase])

  const mine = solves.filter((s) => s.kind === 'real')
  const last = mine[mine.length - 1]
  const edit = (rec: SolveRecord, change: Partial<SolveRecord> | null) => setSolves((all) => all.flatMap((s) => (s !== rec ? [s] : change ? [{ ...s, ...change }] : [])))
  const penalty = (p: '+2' | 'dnf') => edit(last, { penalty: last.penalty === p ? undefined : p })
  const stat = (v: number | null) => (v === null ? '–' : formatMs(v))
  return (
    <div className="pane timer">
      <h1>Time your real cube</h1>
      <p className="scramble" aria-label="Scramble">{error || (scramble.length ? scramble.join('  ') : 'Making a scramble')}</p>
      <p className="note">Hold white on top and green in front, then do these turns. Your cube should match the one shown.</p>
      <button className={`touchpad ${phase}`} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); down() }} onPointerUp={up} onPointerCancel={cancel} onContextMenu={(e) => e.preventDefault()}>
        <span className="clock">{phase === 'idle' && last && elapsed ? formatMs(timeOf(last)) : formatMs(elapsed)}</span>
        <span>{{ idle: news || (matchMedia('(pointer: coarse)').matches ? 'Hold here, then let go to start' : 'Hold here or hold Space, then let go to start'), holding: 'Keep holding', armed: 'Let go to start', running: 'Tap or press any key to stop' }[phase]}</span>
      </button>
      <div className="row">
        <button className="btn" onClick={fresh} disabled={phase === 'running'}>New scramble</button>
        {last && <>
          <button className="btn" aria-pressed={last.penalty === '+2'} onClick={() => penalty('+2')}>+2</button>
          <button className="btn" aria-pressed={last.penalty === 'dnf'} onClick={() => penalty('dnf')}>DNF</button>
        </>}
      </div>
      <dl className="stats">
        <div><dt>Best</dt><dd>{stat(mine.length ? Math.min(...mine.map(timeOf)) : null)}</dd></div>
        <div><dt>Average of 5</dt><dd>{stat(averageOf(mine, 5))}</dd></div>
        <div><dt>Average of 12</dt><dd>{stat(averageOf(mine, 12))}</dd></div>
      </dl>
      {mine.length > 0 && <ol className="times" reversed>
        {[...mine].reverse().slice(0, 50).map((s) => <li key={s.at}><b>{formatMs(timeOf(s))}{s.penalty === '+2' ? ' (+2)' : ''}</b><code>{s.scramble}</code><button onClick={() => edit(s, null)} aria-label={`Delete ${formatMs(timeOf(s))}`}>Delete</button></li>)}
      </ol>}
    </div>
  )
}
