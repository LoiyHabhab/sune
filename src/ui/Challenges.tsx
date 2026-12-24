import { useCallback, useEffect, useRef, useState } from 'react'
import { SOLVED, applyAlg, applyMove, invertMove, isRotation, type Facelets, type Move } from '../core/cube'
import { CHALLENGES, SPEED, heldStill, nextOn, stepsUntil, turnsUsed, type Challenge, type Group } from '../data/challenges'
import { normalizeRotation } from '../core/pieces'
import { solveAsync } from '../solver/client'
import type { SolutionStep } from '../solver/types'
import type { CubeView } from '../three/CubeView'
import { Diagram } from './Diagram'
import { Icon } from './Icon'
import { Pad, PlayTabs } from './Pad'
import { Player, chipColor, describeMove, type RegisterOnMove } from './Player'
import { cheer, click } from './sound'
import { NO_SOLVES, TOO_FAST, formatMs, timeOf, turnCount, useStored, type SolveRecord } from './store'

interface Result { stars: number; turns: number; ms: number }
const NONE: Record<string, Result> = {}
const GROUPS: [Group, string, string][] = [
  ['quick', 'Quick solves', 'A few turns from solved. Each level adds one more.'],
  ['pattern', 'Patterns', 'Start with a solved cube and make the picture. These work on your real cube too.'],
  ['steps', 'Step by step', 'The parts of a full solve, one at a time.'],
]
const clockTarget = (s: number) => (s < 60 ? `${s} seconds` : s % 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : s === 60 ? '1 minute' : `${s / 60} minutes`)
const Stars = ({ n }: { n: number }) => <span className="stars" role="img" aria-label={`${n} of 3 stars`}>{[1, 2, 3].map((i) => <i key={i} className={i <= n ? 'on' : ''}>★</i>)}</span>

export function Challenges({ view, registerOnMove, id }: { view: CubeView; registerOnMove: RegisterOnMove; id?: string }) {
  const [results, setResults] = useStored<Record<string, Result>>('challenges', NONE)
  const [solves] = useStored<SolveRecord[]>('solves', NO_SOLVES)
  const at = CHALLENGES.findIndex((c) => c.id === id)
  const save = useCallback((key: string, r: Result) => setResults((all) => {
    const old = all[key]
    return old && (old.stars > r.stars || (old.stars === r.stars && old.ms <= r.ms)) ? all : { ...all, [key]: r }
  }), [setResults])
  useEffect(() => { if (at < 0) { view.setInteractive(false); view.setView('default'); view.setState(SOLVED) } }, [at, view])
  if (at >= 0) return <Level key={id} c={CHALLENGES[at]} next={CHALLENGES[at + 1]?.group === CHALLENGES[at].group ? CHALLENGES[at + 1] : undefined} best={results[id!]} view={view} registerOnMove={registerOnMove} onWin={save} />

  const best = Math.min(...solves.filter((s) => s.ms >= TOO_FAST).map(timeOf)), beaten = SPEED.filter((s) => best < s * 1000).length
  const done = CHALLENGES.filter((c) => results[c.id]).length + beaten
  return (
    <div className="pane challenges">
      <PlayTabs on="challenges" />
      <h1>Challenges</h1>
      <p className="note">{done} of {CHALLENGES.length + SPEED.length} done. Finish one for a star. Use few turns, then be quick, for all three.</p>
      {GROUPS.map(([g, name, about]) => <section key={g}>
        <h2>{name}</h2><p className="note">{about}</p>
        <ul className="levels-grid">{CHALLENGES.filter((c) => c.group === g).map((c) => <li key={c.id}><a href={`#play/challenges/${c.id}`}>
          {g === 'quick' ? <b className="count" aria-hidden="true">{c.turns}</b> : <Diagram state={c.picture ?? c.goal} view="corner" />}
          <span>{c.title}</span><Stars n={results[c.id]?.stars ?? 0} />
        </a></li>)}</ul>
      </section>)}
      <section>
        <h2>Beat the clock</h2>
        <p className="note">Solve a fully mixed cube. {Number.isFinite(best) ? `Your best so far is ${formatMs(best)}.` : 'Your times on both the timer and the screen count.'}</p>
        <ul className="clock-goals">{SPEED.map((s, i) => <li key={s} className={i < beaten ? 'done' : ''}>Under {clockTarget(s)}{i < beaten && <b aria-label="done">✓</b>}</li>)}</ul>
        <div className="row"><a className="btn primary" href="#timer">Time my real cube</a><a className="btn" href="#play">Play on screen</a></div>
      </section>
    </div>
  )
}

const ENDING = ['That is it', 'This is what the challenge asks for. Now try one yourself.'] as const
type Phase = 'ready' | 'running' | 'won' | 'watching' | 'helping'

function Level({ c, next, best, view, registerOnMove, onWin }: { c: Challenge; next?: Challenge; best?: Result; view: CubeView; registerOnMove: RegisterOnMove; onWin: (id: string, r: Result) => void }) {
  const [game, setGame] = useState(c.begin)
  const [phase, setPhaseState] = useState<Phase>('ready')
  const [moves, setMoves] = useState<Move[]>([])
  const [elapsed, setElapsed] = useState(0)
  const [won, setWon] = useState(0)
  const [shown, setShown] = useState(0)
  const [help, setHelp] = useState<{ start: Facelets; steps: SolutionStep[] } | null>(null)
  const [error, setError] = useState('')
  const [hint, setHint] = useState('')
  const [hinted, setHinted] = useState(false)
  /** A way worked out for an earlier hint, so the next hint carries on from it. */
  const way = useRef<{ start: Facelets; moves: Move[] } | null>(null), helped = useRef(false)
  const phaseRef = useRef<Phase>('ready'), past = useRef<Move[]>([]), t0 = useRef(0)
  /** Changes with every new start, so a turn still in the air cannot count for the next try. */
  const run = useRef(0)
  const setPhase = useCallback((p: Phase) => { phaseRef.current = p; setPhaseState(p) }, [])
  const remember = useCallback((m: Move[]) => { past.current = m; setMoves(m) }, [])

  const clearHint = useCallback(() => { setHint(''); view.showHint(null) }, [view])
  const begin = useCallback((start: Facelets) => {
    run.current++
    clearHint(); way.current = null; helped.current = false; setHinted(false)
    view.finishNow(); view.setState(start); view.setInteractive(true)
    remember([]); setElapsed(0); setShown(0); setHelp(null); setError(''); setPhase('ready')
  }, [clearHint, remember, setPhase, view])

  const landed = useCallback((m: Move) => {
    click()
    if (phaseRef.current === 'ready' && !isRotation(m)) { t0.current = performance.now(); setPhase('running') }
    if (phaseRef.current !== 'running' || !c.done(view.state)) return
    const ms = performance.now() - t0.current, turns = turnsUsed(past.current)
    const stars = turns > c.turns ? 1 : helped.current || ms > c.seconds * 1000 ? 2 : 3
    setElapsed(ms); setWon(stars); setPhase('won')
    view.setInteractive(false); view.celebrate(); cheer(stars === 3)
    onWin(c.id, { stars, turns, ms })
  }, [c, onWin, setPhase, view])

  const turn = useCallback((m: Move, undo = false) => {
    if (phaseRef.current !== 'ready' && phaseRef.current !== 'running') return
    const mine = run.current
    clearHint()
    remember(undo ? past.current.slice(0, -1) : [...past.current, m])
    void view.play(m, 150).then(() => { if (run.current === mine) landed(m) })
  }, [clearHint, landed, remember, view])

  useEffect(() => { view.setView('default'); begin(game.start) }, [begin, game, view])
  useEffect(() => {
    if (help) return // The guide listens to the cube while it is open.
    registerOnMove((m) => { clearHint(); remember([...past.current, m]); landed(m) })
    return () => registerOnMove(null)
  }, [clearHint, help, landed, registerOnMove, remember])
  useEffect(() => () => { run.current++; view.finishNow(); view.showHint(null); view.setInteractive(false) }, [view])
  useEffect(() => {
    if (phase !== 'running') return
    let raf = 0
    const tick = () => { setElapsed(performance.now() - t0.current); raf = requestAnimationFrame(tick) }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [phase])

  const answer = game.answer
  const watch = async () => {
    begin(game.start); setPhase('watching'); view.setInteractive(false)
    const mine = run.current
    await new Promise((r) => setTimeout(r, 500))
    for (let i = 0; i < answer!.length; i++) {
      if (run.current !== mine) return
      setShown(i); await view.play(answer![i], 620)
      if (run.current !== mine) return
      click(0.5); await new Promise((r) => setTimeout(r, 180))
    }
    if (run.current === mine) setShown(answer!.length)
  }
  const giveHint = async () => {
    view.finishNow()
    const now = view.state, mine = run.current
    let m = answer ? nextOn(game.start, answer, now) : way.current && nextOn(way.current.start, way.current.moves, now), text = ''
    if (!m && answer) { const last = past.current.at(-1); if (last) { m = invertMove(last); text = 'Take that turn back. ' } }
    if (!m && c.help) {
      const hold = normalizeRotation(now), from = applyAlg(now, hold)
      try {
        const s = await solveAsync(from, c.help)
        if (run.current !== mine || view.state !== now) return
        way.current = { start: now, moves: heldStill([...hold, ...stepsUntil(c.done, s.start, s.steps).flatMap((x) => x.moves)]) }
        m = way.current.moves[0] ?? null
      } catch (e) { return setError((e as Error).message) }
    }
    if (!m) return
    helped.current = true; setHinted(true)
    view.setView('default', 300); view.showHint(m); setHint(`${text}${m}: ${describeMove(m).toLowerCase()}.`)
  }
  /** Steps from where the cube is now, so nobody has to start over to get unstuck. */
  const guide = async () => {
    clearHint(); view.finishNow(); view.setInteractive(false); setPhase('helping')
    const mine = ++run.current, now = applyAlg(view.state, normalizeRotation(view.state))
    try {
      const s = await solveAsync(now, c.help!)
      if (run.current === mine) setHelp({ start: s.start, steps: stepsUntil(c.done, s.start, s.steps) })
    } catch (e) { if (run.current === mine) { begin(game.start); setError((e as Error).message) } }
  }
  const same = () => begin(game.start), other = () => setGame(c.begin())
  /** After watching the answer to a random cube, trying it needs a new one. */
  const again = c.group === 'pattern' ? same : other
  const used = turnsUsed(moves)

  return (
    <div className="pane play challenge">
      <div className="row between top"><a className="btn quiet" href="#play/challenges"><Icon name="back" />Challenges</a>{best && <Stars n={best.stars} />}</div>
      <div className="brief">
        <div><h1>{c.title}</h1><p>{c.text}</p></div>
        {c.goal !== SOLVED && <figure><Diagram state={c.goal} view="corner" /><figcaption>Make this</figcaption></figure>}
      </div>
      {phase === 'helping' ? <>
        {help ? <Player view={view} registerOnMove={registerOnMove} start={help.start} steps={help.steps} ending={ENDING} /> : <p className="note">Working it out</p>}
        <div className="row"><button className="btn" onClick={other}>Try it myself</button></div>
      </> : phase === 'watching' && answer ? <>
        <ol className="scramble" aria-label="Turns">{answer.map((m, i) => <li key={i} className={`chip c-${chipColor(answer.slice(0, i).reduce(applyMove, game.start), m)}${i < shown ? ' past' : ''}`} aria-current={i === shown ? 'step' : undefined}>{m}</li>)}</ol>
        <p className="note" aria-live="polite">{shown < answer.length ? describeMove(answer[shown]) : 'That is all of it. Now try it yourself.'}</p>
        <div className="row"><button className="btn primary" onClick={again}>Try it myself</button>{shown === answer.length && <button className="btn" onClick={watch}>Watch again</button>}</div>
      </> : phase === 'won' ? <div className="result" role="status">
        <Stars n={won} />
        <h2>{won === 3 ? 'Perfect' : 'You did it'}</h2>
        <p>{turnCount(used)} in {formatMs(elapsed)}. {won === 1 ? `Use ${c.turns} or fewer for the second star.` : won === 2 ? hinted ? 'Do it without a hint for the third star.' : `Finish in ${clockTarget(c.seconds)} for the third star.` : ''}</p>
        <div className="row middle">
          {next && <a className="btn primary" href={`#play/challenges/${next.id}`}>Next: {next.title}</a>}
          <button className={`btn${next ? '' : ' primary'}`} onClick={same}>Play again</button>
          {c.group !== 'pattern' && <button className="btn" onClick={other}>Different cube</button>}
        </div>
      </div> : <>
        <div className="score"><p className="clock" role="timer">{formatMs(elapsed)}</p><p><b>{used}</b> {used === 1 ? 'turn' : 'turns'}</p></div>
        <ul className="aims"><li><i>★</i>Finish it</li><li className={used > c.turns ? 'missed' : ''}><i>★★</i>In {turnCount(c.turns)}{c.turns > 1 && ' or fewer'}</li><li className={hinted || elapsed > c.seconds * 1000 ? 'missed' : ''}><i>★★★</i>And in {clockTarget(c.seconds)}, no hints</li></ul>
        {hint && <p className="hint" role="status"><b>Hint</b>{hint}</p>}
        <Pad turn={turn} undo={() => { const m = past.current.at(-1); if (m) turn(invertMove(m), true) }} canUndo={!!moves.length} reset={() => begin(game.start)} resetLabel="Restart" />
        <div className="row">
          <button className="btn" onClick={giveHint}>Hint</button>
          {answer && <button className="btn" onClick={watch}>Show me how</button>}
          {c.help && <button className="btn" onClick={guide}>Help me from here</button>}
          {c.group !== 'pattern' && <button className="btn" onClick={other}>Different cube</button>}
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </>}
    </div>
  )
}
