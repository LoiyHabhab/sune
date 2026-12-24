import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SOLVED, applyAlg, applyMove, type Facelets, type Move } from '../core/cube'
import { newScramble } from '../solver/client'
import type { CubeView } from '../three/CubeView'
import { chipColor, describeMove } from './Player'
import { useAwake } from './awake'
import { Progress } from './Progress'
import { cheer, click } from './sound'
import { NO_SOLVES, TOO_FAST, averageOf, formatMs, timeOf, useStored, type SolveRecord } from './store'

type Phase = 'idle' | 'holding' | 'armed' | 'running'

/** Timer for a real cube: scramble it any way, or by the turns shown, hold to arm, release to start, touch to stop. */
export function Timer({ view }: { view: CubeView }) {
  const [scramble, setScramble] = useState<Move[]>([])
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [phase, setPhase] = useState<Phase>('idle')
  const [elapsed, setElapsed] = useState(0)
  const [solves, setSolves] = useStored<SolveRecord[]>('solves', NO_SOLVES)
  const [news, setNews] = useState('')
  /** The time just deleted, until it is put back or the screen is left. */
  const [gone, setGone] = useState<SolveRecord | null>(null)
  const solvesRef = useRef(solves); solvesRef.current = solves
  const ref = useRef<Phase>('idle'), t0 = useRef(0), hold = useRef(0), text = useRef(''), stoppedAt = useRef(0)
  /** Off: the cube was mixed any way the person liked, and there is nothing to match. */
  const [given, setGiven] = useStored('timer.given', false)
  const givenRef = useRef(given); givenRef.current = given
  /** Turns done in the turn-by-turn guide, or null when the cube shows the finished scramble. */
  const [guide, setGuide] = useState<number | null>(null)
  const at = useRef<number | null>(null)
  const states = useMemo(() => scramble.reduce<Facelets[]>((a, m) => [...a, applyMove(a[a.length - 1], m)], [SOLVED]), [scramble])
  useAwake(phase !== 'idle' || guide !== null, phase === 'idle' ? guide : 'timing')
  const step2 = useRef<HTMLElement>(null)
  const goTo = (n: number | null) => {
    at.current = n; setGuide(n)
    view.finishNow(); view.setView('default'); view.setState(states[n ?? scramble.length]); view.showHint(n === null ? null : (scramble[n] ?? null))
  }
  const choose = (on: boolean) => {
    setGiven(on); goTo(null)
    if (!on) view.setState(SOLVED)
  }
  const nextTurn = (n: number) => {
    view.finishNow(); view.showHint(null)
    at.current = n + 1; setGuide(n + 1)
    void view.play(scramble[n], 480).then(() => { if (at.current === n + 1) { click(0.5); view.showHint(scramble[n + 1] ?? null) } })
  }
  const go = (p: Phase) => { ref.current = p; setPhase(p) }

  const fresh = useCallback(() => {
    // The old scramble stays in view until the next is ready, but cannot be opened: it would change halfway through.
    text.current = ''; setReady(false)
    newScramble().then((m) => { setScramble(m); setReady(true); setError(''); text.current = m.join(' '); at.current = null; setGuide(null); view.finishNow(); view.showHint(null); if (givenRef.current) view.setState(applyAlg(SOLVED, m)) }, (e: Error) => setError(e.message))
  }, [view])
  useEffect(() => { view.setInteractive(false); if (!givenRef.current) view.setState(SOLVED); fresh(); return () => { at.current = null; view.finishNow(); view.showHint(null) } }, [fresh, view])

  const down = useCallback(() => {
    if (ref.current === 'running') {
      const ms = performance.now() - t0.current
      stoppedAt.current = performance.now()
      go('idle')
      if (ms < TOO_FAST) { setElapsed(0); setNews(`Stopped after ${formatMs(ms)}, so it was not saved. Hold to start again.`); click(); return }
      setElapsed(ms)
      const old = Math.min(...solvesRef.current.filter((s) => s.kind === 'real').map(timeOf))
      const first = !Number.isFinite(old)
      setNews(!first && ms < old ? `New best, ${formatMs(old - ms)} faster` : '')
      if (first || ms < old) cheer(!first)
      else click()
      setSolves((s) => [...s, { at: Date.now(), ms, kind: 'real', scramble: givenRef.current ? text.current : '' }])
      fresh()
    } else if (ref.current === 'idle' && (text.current || !givenRef.current) && performance.now() - stoppedAt.current > 500) {
      go('holding')
      hold.current = window.setTimeout(() => { go('armed'); setElapsed(0); setNews('') }, 400)
    }
  }, [fresh, setSolves])
  const up = useCallback(() => {
    clearTimeout(hold.current)
    if (ref.current === 'armed') { t0.current = performance.now(); go('running') } else if (ref.current === 'holding') go('idle')
  }, [])
  const cancel = useCallback(() => { clearTimeout(hold.current); if (ref.current !== 'running') go('idle') }, [])

  useEffect(() => {
    const isSpace = (e: KeyboardEvent) => e.code === 'Space' && !(e.target as HTMLElement).closest('input,select,textarea,.guide')
    const kd = (e: KeyboardEvent) => { if (ref.current === 'running' || isSpace(e)) { if (!e.repeat) down(); e.preventDefault() } }
    const ku = (e: KeyboardEvent) => { if (isSpace(e)) { e.preventDefault(); up() } }
    // Any touch stops the clock: nobody should have to aim at the end of a solve.
    // The same touch must not also press what is under it, such as Delete or another tab.
    let swallow = false
    const touch = (e: PointerEvent) => { swallow = ref.current === 'running'; if (swallow) { e.preventDefault(); down() } }
    const tap = (e: MouseEvent) => { if (swallow && e.detail) { e.preventDefault(); e.stopPropagation() } swallow = false }
    window.addEventListener('pointerdown', touch, true); window.addEventListener('click', tap, true)
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku); window.addEventListener('blur', cancel)
    return () => { clearTimeout(hold.current); window.removeEventListener('pointerdown', touch, true); window.removeEventListener('click', tap, true); window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); window.removeEventListener('blur', cancel) }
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
  const remove = (s: SolveRecord) => { edit(s, null); setGone(s) }
  const putBack = () => { if (gone) setSolves((all) => [...all, gone].sort((a, b) => a.at - b.at)); setGone(null) }
  const rows = (gone ? [...mine, gone].sort((a, b) => a.at - b.at) : mine).slice(-50).reverse()
  const penalty = (p: '+2' | 'dnf') => edit(last, { penalty: last.penalty === p ? undefined : p })
  const stat = (v: number | null) => (v === null ? '–' : formatMs(v))
  return (
    <div className="pane timer">
      <h1>Time your real cube</h1>
      <div className="timer-mode" role="group" aria-label="How your cube is mixed">
        <button aria-pressed={!given} disabled={phase === 'running'} onClick={() => choose(false)}>I mixed it myself</button>
        <button aria-pressed={given} disabled={phase === 'running'} onClick={() => choose(true)}>Give me a scramble</button>
      </div>
      {!given && <p className="note">Mix up your cube any way you like, then time how long you take to solve it.</p>}
      {given && <section className="timer-step">
        <h2><i>1</i>Scramble your cube</h2>
        <p className="note">Start with your cube <b>solved</b>, white on top and green facing you. Then do these turns, so every solve starts from a fair mix.</p>
        {error || !scramble.length ? <p className="note">{error || 'Making a scramble'}</p>
          : <ol className="scramble" aria-label="Turns to do">{scramble.map((m, i) => <li key={i} className={`chip c-${chipColor(states[i], m)}${guide !== null && i < guide ? ' past' : ''}`} aria-current={i === guide ? 'step' : undefined} aria-label={`${m}: ${describeMove(m)}`}>{m}</li>)}</ol>}
        {guide === null ? <>
          <p className="note">When you finish, your cube should look like the one shown.</p>
          <div className="row">
            <button className="btn primary" onClick={() => goTo(0)} disabled={!ready || phase === 'running'}>Show me each turn</button>
            <button className="btn" onClick={fresh} disabled={phase === 'running'}>New scramble</button>
          </div>
          <p className="note">Cube not solved yet? <a href="#scan">Scan it and solve it first</a>.</p>
        </> : <div className="guide">
          <p className="guide-now" aria-live="polite">{guide < scramble.length ? <><small>Turn {guide + 1} of {scramble.length}</small>{describeMove(scramble[guide])}</> : <><small>Scrambled</small>Your cube should look like this one</>}</p>
          {guide === scramble.length && <p className="note">Looks different? That is fine. It is still a good mix to solve.</p>}
          <div className="row">
            <button className="btn" onClick={() => goTo(guide - 1)} disabled={!guide}>Back</button>
            {guide < scramble.length ? <button className="btn primary grow" onClick={() => nextTurn(guide)}>Done, next turn</button>
              : <button className="btn primary grow" onClick={() => { goTo(null); step2.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }) }}>Go to the timer</button>}
            <button className="btn quiet" onClick={() => goTo(null)}>Close</button>
          </div>
        </div>}
      </section>}
      <section className="timer-step" ref={step2}>
        {given && <h2><i>2</i>Solve it as fast as you can</h2>}
      <button className={`touchpad ${phase}`} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); down() }} onPointerUp={up} onPointerCancel={cancel} onContextMenu={(e) => e.preventDefault()}>
        <span className="clock">{phase === 'idle' && last && elapsed ? formatMs(timeOf(last)) : formatMs(elapsed)}</span>
        <span>{{ idle: news || (matchMedia('(pointer: coarse)').matches ? 'Hold here, then let go to start' : 'Hold here or hold Space, then let go to start'), holding: 'Keep holding', armed: 'Let go to start', running: 'Tap anywhere or press any key to stop' }[phase]}</span>
      </button>
      {last && <div className={`row fixes${phase === 'idle' ? '' : ' off'}`}>
        <span className="note">Last solve went wrong?</span>
        <button className="btn" aria-pressed={last.penalty === '+2'} onClick={() => penalty('+2')}>Add 2 seconds</button>
        <button className="btn" aria-pressed={last.penalty === 'dnf'} onClick={() => penalty('dnf')}>Did not finish</button>
      </div>}
      </section>
      <dl className="stats">
        <div><dt>Best</dt><dd>{stat(mine.length ? Math.min(...mine.map(timeOf)) : null)}</dd></div>
        <div><dt>Average of 5</dt><dd>{stat(averageOf(mine, 5))}</dd></div>
        <div><dt>Average of 12</dt><dd>{stat(averageOf(mine, 12))}</dd></div>
      </dl>
      <Progress solves={mine} />
      {rows.length > 0 && <ol className="times" reversed>
        {rows.map((s) => s === gone ? <li key={s.at} role="status"><b>Deleted</b><code>{formatMs(timeOf(s))}</code><button onClick={putBack}>Undo</button></li> : <li key={s.at}><b>{formatMs(timeOf(s))}{s.penalty === '+2' ? ' (+2)' : ''}</b><code>{s.scramble || 'Your own mix'}</code><button onClick={() => remove(s)} aria-label={`Delete ${formatMs(timeOf(s))}`}>Delete</button></li>)}
      </ol>}
    </div>
  )
}
