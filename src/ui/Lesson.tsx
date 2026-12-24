import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { algPerm, applyAlg, applyMove, invertAlg, invertMove, isRotation, type Facelets, type Move } from '../core/cube'
import { normalizeRotation, randomCube } from '../core/pieces'
import { heldStill, nextOn } from '../data/challenges'
import { DONE, LESSONS, type Lesson as LessonData, type Page } from '../data/lessons'
import { ROADMAP } from '../data/roadmap'
import { solveAsync } from '../solver/client'
import type { CubeView } from '../three/CubeView'
import { Diagram } from './Diagram'
import { Icon } from './Icon'
import { chipColor, type RegisterOnMove } from './Player'
import { cheer, click } from './sound'
import { NO_DONE, useStored } from './store'
import { inWords } from './words'

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
export type Place = { id: string; page: number } | null
export const NO_LESSON: Place = null

/** One idea per card, acted out by the cube above it. */
export function Lesson({ lesson, view, registerOnMove }: { lesson: LessonData; view: CubeView; registerOnMove: RegisterOnMove }) {
  const [place, setPlace] = useStored<Place>('lesson', NO_LESSON)
  const [, setDone] = useStored<string[]>('levels', NO_DONE)
  const [n, setN] = useState(() => (place?.id === lesson.id && place.page < lesson.pages.length ? place.page : 0))
  const [, setMethod] = useStored<string>('method', 'beginner')
  const [ready, setReady] = useState(false)
  const [finished, setFinished] = useState(false)
  const title = useRef<HTMLHeadingElement>(null)
  const cases = lesson.group === 'fast' ? ROADMAP.find((r) => r.id === lesson.id)?.cases : undefined
  const page = lesson.pages[n], next = LESSONS[LESSONS.indexOf(lesson) + 1]
  useEffect(() => { setPlace({ id: lesson.id, page: n }) }, [lesson.id, n, setPlace])
  const go = (to: number) => {
    if (to >= lesson.pages.length) {
      setDone((d) => (d.includes(lesson.id) ? d : [...d, lesson.id]))
      if (next) setPlace({ id: next.id, page: 0 })
      cheer(true); view.celebrate(); setFinished(true)
    } else { setReady(false); setN(to) }
    window.scrollTo(0, 0); document.querySelector('main')?.scrollTo(0, 0)
    title.current?.focus({ preventScroll: true })
  }
  const pass = useCallback(() => setReady(true), [])
  const task = page.kind === 'turn' || page.kind === 'try' || page.kind === 'ask'
  if (finished) return (
    <div className="pane lesson"><div className="result" role="status">
      <h1>{lesson.id === 'whole-solve' ? 'You can solve a cube' : 'Lesson done'}</h1>
      <p>{lesson.title}: got it.{next ? ` Next: ${next.title.charAt(0).toLowerCase()}${next.title.slice(1)}.` : ''}</p>
      <div className="row middle">{next && <a className="btn primary" href={`#learn/lesson/${next.id}`}>Next lesson</a>}<a className="btn" href="#learn">All lessons</a></div>
    </div></div>
  )
  return (
    <div className="pane lesson">
      <div className="row between top"><a className="btn quiet" href="#learn"><Icon name="back" />Lessons</a><span className="note">{n + 1} of {lesson.pages.length}</span></div>
      <div className="cards" aria-hidden="true">{lesson.pages.map((_, i) => <i key={i} className={i < n ? 'done' : i === n ? 'now' : ''} />)}</div>
      <h1 ref={title} tabIndex={-1}>{page.title}</h1>
      <p>{page.text}</p>
      <Act key={n} page={page} view={view} registerOnMove={registerOnMove} onPass={pass} />
      {page.kind === 'own' && lesson.group === 'first' && <p className="stuck"><a className="btn" href="#scan" onClick={() => setMethod('beginner')}>Stuck? Scan my cube</a><span className="note">Sune carries on from where you are.</span></p>}
      {page.kind === 'own' && cases && <p className="stuck"><a className="btn" href={`#learn/${cases[0].split('-')[0]}`}>See all the cases</a></p>}
      <div className="transport">
        <button className="btn quiet" onClick={() => go(n - 1)} disabled={!n}>Back</button>
        <button className={`btn grow${!task || ready ? ' primary' : ''}`} onClick={() => go(n + 1)}>{n === lesson.pages.length - 1 ? 'Finish lesson' : task && !ready ? 'Skip' : 'Next'}</button>
      </div>
    </div>
  )
}

interface ActProps<P> { page: P; view: CubeView; registerOnMove: RegisterOnMove; onPass: () => void }
function Act({ page, ...rest }: ActProps<Page>) {
  if (page.kind === 'turn') return <Turn page={page} {...rest} />
  if (page.kind === 'ask') return <Ask page={page} {...rest} />
  if (page.kind === 'try') return <Try page={page} {...rest} />
  return <Look page={page} {...rest} />
}

/** Shows a position, or plays turns or pictures in a loop until the card is left. */
function useShow(view: CubeView, cube: Facelets, { play, frames, focus, rounds = 3 }: { play?: Move[]; frames?: Facelets[]; focus?: number[]; rounds?: number }) {
  const [now, setNow] = useState<number | null>(null)
  const [run, setRun] = useState(0)
  const [over, setOver] = useState(false)
  useEffect(() => {
    let live = true
    view.finishNow(); view.setInteractive(false); view.showHint(null); view.setView('default', 400)
    view.setState(cube); view.setFocus(focus ?? null); setNow(null); setOver(false)
    void (async () => {
      if (frames) for (let r = 0; r < rounds; r++) for (const [i, f] of frames.entries()) { if (!live) return; view.setState(f); setNow(i); await wait(i === frames.length - 1 ? 2200 : 1500) }
      if (play) {
        // Long sets go quicker, so nobody waits half a minute for the end.
        const pace = play.length > 14 ? 0.45 : play.length > 7 ? 0.8 : 1
        for (let r = 0; r < rounds; r++) {
          if (r) { view.setState(cube); setNow(null) }
          await wait(900)
          for (const [i, m] of play.entries()) {
            if (!live) return
            setNow(i); view.showHint(m); await wait(620 * pace)
            if (!live) return
            view.showHint(null); await view.play(m, 560 * pace); if (!live) return
            click(0.5); await wait(140 * pace)
          }
          setNow(play.length); await wait(1700)
          if (!live) return
        }
      }
      if (live) setOver(true)
    })()
    return () => { live = false; view.finishNow(); view.showHint(null); view.setFocus(null) }
  }, [cube, focus, frames, play, rounds, run, view])
  return { now, over, again: () => setRun((r) => r + 1) }
}

function Look({ page, view }: ActProps<Extract<Page, { kind: 'look' | 'own' }>>) {
  const { now, over, again } = useShow(view, page.cube, page.kind === 'look' ? page : {})
  if (page.kind === 'own') return <ol className="own">{page.steps.map((s) => <li key={s}>{s}</li>)}</ol>
  return <>
    {page.play && <>{!page.play.every(isRotation) && <Chips cube={page.cube} moves={page.play} now={now ?? -1} />}<p className="move-words">{now !== null && page.play[now] ? inWords(page.play[now]) : '\u00a0'}</p></>}
    {over && (page.play || page.frames) && <div className="row"><button className="btn" onClick={again}><Icon name="again" />Show again</button></div>}
  </>
}

function Chips({ cube, moves, now }: { cube: Facelets; moves: Move[]; now: number }) {
  const row = useRef<HTMLDivElement>(null)
  const states = useMemo(() => moves.reduce<Facelets[]>((a, m) => [...a, applyMove(a.at(-1)!, m)], [cube]), [cube, moves])
  useEffect(() => { const r = row.current, c = r?.children[Math.min(now, moves.length - 1)] as HTMLElement | undefined; if (r && c) r.scrollTo({ left: c.offsetLeft - r.offsetLeft - r.clientWidth / 2 + c.clientWidth / 2, behavior: 'smooth' }) }, [moves, now])
  return <div className="chips strip" ref={row} aria-label="Turns" role="img">{moves.map((m, i) => <span key={i} className={`chip c-${chipColor(states[i], m)}${i < now ? ' past' : ''}`} aria-current={i === now || undefined}>{m}</span>)}</div>
}

/** The learner makes each turn. A wrong one swings back, so the cube is always in step with the card. */
function Turn({ page, view, registerOnMove, onPass }: ActProps<Extract<Page, { kind: 'turn' }>>) {
  const states = useMemo(() => page.moves.reduce<Facelets[]>((a, m) => [...a, applyMove(a.at(-1)!, m)], [page.cube]), [page])
  const [now, setNow] = useState(0)
  const [note, setNote] = useState('')
  const at = useRef(0)
  const settle = useCallback((to: number) => {
    at.current = to; setNow(to); setNote('')
    view.showHint(page.moves[to] ?? null)
    if (to === page.moves.length) { view.setInteractive(false); cheer(); onPass() }
  }, [onPass, page, view])
  const begin = useCallback(() => {
    view.finishNow(); view.setView('default', 400); view.setFocus(page.focus ?? null)
    view.setState(page.cube); view.setInteractive(true); at.current = 0; setNow(0); setNote(''); view.showHint(page.moves[0])
  }, [page, view])
  useEffect(() => { begin(); return () => { at.current = -1; view.finishNow(); view.showHint(null); view.setFocus(null); view.setInteractive(false) } }, [begin, view])
  useEffect(() => {
    registerOnMove((m) => {
      const from = at.current, want = page.moves[from]
      if (from < 0 || !want) return
      click()
      if (view.state === states[from + 1]) return settle(from + 1)
      if (want[1] === '2' && [want[0], `${want[0]}'`].some((q) => view.state === applyMove(states[from], q))) return setNote('Half way. Turn it once more.')
      setNote(`Not that one. Look at the arrow: ${inWords(want).toLowerCase()}.`)
      void view.play(invertMove(m), 260).then(() => { if (at.current === from && view.state !== states[from]) view.setState(states[from]) })
    })
    return () => registerOnMove(null)
  }, [page, registerOnMove, settle, states, view])
  const doIt = () => {
    const from = at.current, m = page.moves[from]
    if (from < 0 || !m) return
    view.finishNow(); if (view.state !== states[from]) view.setState(states[from])
    view.showHint(null); at.current = from + 1; setNow(from + 1); setNote('')
    void view.play(m, 380).then(() => { if (at.current === from + 1) { click(0.7); settle(from + 1) } })
  }
  const over = now === page.moves.length
  return <>
    <Chips cube={page.cube} moves={page.moves} now={now} />
    <p className={`do${over ? ' good' : ''}`} aria-live="polite">{over ? 'That is it.' : note || inWords(page.moves[now])}</p>
    <div className="row">{over ? <button className="btn" onClick={begin}><Icon name="again" />Do it again</button> : <><button className="btn" onClick={doIt}><Icon name="next" />Turn it for me</button><span className="note">or drag the cube</span></>}</div>
  </>
}

function Ask({ page, view, onPass }: ActProps<Extract<Page, { kind: 'ask' }>>) {
  const { again } = useShow(view, page.cube, page)
  const [picked, setPicked] = useState<number | null>(null)
  const right = picked === page.answer
  return <>
    <div className="answers">{page.options.map((o, i) => <button key={o} className={picked === i ? (right ? 'right' : 'wrong') : ''} disabled={right && i !== picked} onClick={() => { if (right) return; setPicked(i); if (i === page.answer) { cheer(); onPass() } else click() }}>{o}</button>)}</div>
    <p className={`do${right ? ' good' : ''}`} role="status">{picked === null ? '\u00a0' : right ? page.why : 'Not quite. Have another look.'}</p>
    {page.play && !right && <div className="row"><button className="btn" onClick={again}><Icon name="again" />Show again</button></div>}
  </>
}

const ORDER: Record<string, string[]> = { beginner: ['Hold', 'Daisy', 'White cross', 'White corners', 'Middle layer', 'Yellow cross', 'Yellow edges', 'Place yellow corners', 'Twist yellow corners'], cfop2: ['Hold', 'Cross', 'F2L', 'OLL', 'PLL'], cfop: ['Hold', 'Cross', 'F2L', 'OLL', 'PLL'] }
/** Steps that never need the whole cube turned, so hints never ask for it. */
const STILL = new Set(['Daisy', 'White cross', 'Yellow cross', 'Yellow edges', 'Twist yellow corners', 'Cross'])
const TURNED: [Move[], string][] = [[], ['y'], ["y'"], ['y2']].map((r) => [r, algPerm(r).join()])

/** The way from here to the end of a stage as this person holds the cube, or null when an earlier stage is broken. */
export async function wayFrom(now: Facelets, page: Pick<Extract<Page, { kind: 'try' }>, 'stage' | 'method' | 'done'>): Promise<Move[] | null> {
  if (page.stage === 'White cross') { const m = petalsDown(now); if (m) return m }
  const hold = normalizeRotation(now), s = await solveAsync(applyAlg(now, hold), page.method)
  const order = ORDER[page.method], first = s.steps.find((x) => x.stage !== 'Hold')
  if (!first || order.indexOf(first.stage) < order.indexOf(page.stage)) return null
  let state = s.start
  const moves = [...hold]
  for (const m of s.steps.flatMap((x) => x.moves)) { if (page.done(state)) break; moves.push(m); state = applyMove(state, m) }
  if (STILL.has(page.stage)) return heldStill(moves)
  const lead = moves.findIndex((m) => !isRotation(m)), at = lead < 0 ? moves.length : lead, net = algPerm(moves.slice(0, at)).join()
  return [...(TURNED.find(([, p]) => p === net)?.[0] ?? moves.slice(0, at)), ...moves.slice(at)]
}
/** Petals can go down in any order. The solver would build the daisy again, so they are worked out here. */
export function petalsDown(now: Facelets): Move[] | null {
  const out: Move[] = [], centre = (i: number) => Math.floor(i / 9) * 9 + 4
  const SIDES: [Move, number, number, number, number][] = [['F2', 7, 19, 28, 25], ['R2', 5, 10, 32, 16], ['L2', 3, 37, 30, 43], ['B2', 1, 46, 34, 52]]
  let s = now
  const settled = () => SIDES.filter(([, , , d, side]) => s[d] === s[31] && s[side] === s[centre(side)]).length
  while (settled() < 4) {
    const found = [[], ['U'], ["U'"], ['U2']].flatMap((a) => { const t = applyAlg(s, a); return SIDES.filter(([, u, side]) => t[u] === t[31] && t[side] === t[centre(side)]).map(([m]) => [...a, m]) })[0]
    if (!found) return null
    out.push(...found); s = applyAlg(s, found)
  }
  return out
}

/** A mixed cube that is just ready for this stage. */
async function deal(page: Extract<Page, { kind: 'try' }>): Promise<Facelets> {
  const order = ORDER[page.method], before = order[order.indexOf(page.stage) - 1], ready = DONE[before]
  for (let tries = 0; tries < 40; tries++) {
    const { start, steps } = await solveAsync(randomCube(), page.method)
    const mine = steps.filter((x) => x.stage === page.stage), step = page.last ? mine.at(-1) : mine[0]
    if (!step || (page.last && mine.length < 2)) continue
    // Two twisted corners show the idea. Four are only more of the same.
    if (page.stage === 'Twist yellow corners' && mine.flatMap((x) => x.moves).length > 28) continue
    const s = steps.slice(0, steps.indexOf(step)).reduce((a, x) => applyAlg(a, x.moves), start)
    // Bring green back to the front, the way every card shows it.
    const held = applyAlg(s, TURNED.find(([r]) => applyAlg(s, r)[22] === 'F')![0])
    if (!page.done(held) && (!ready || ready(held))) return held
  }
  throw new Error('No cube found')
}

/** On their own, with the next turn one tap away. */
function Try({ page, view, registerOnMove, onPass }: ActProps<Extract<Page, { kind: 'try' }>>) {
  const [start, setStart] = useState<Facelets | null>(null)
  const [round, setRound] = useState(0)
  const [hint, setHint] = useState<{ move: Move; text: string } | null>(null)
  const [won, setWon] = useState(false)
  const [error, setError] = useState('')
  const [count, setCount] = useState(0)
  const past = useRef<Move[]>([]), way = useRef<{ start: Facelets; moves: Move[] } | null>(null), run = useRef(0), over = useRef(false)
  const clear = useCallback(() => { setHint(null); view.showHint(null) }, [view])
  const begin = useCallback((s: Facelets) => {
    run.current++; past.current = []; way.current = null; over.current = false
    clear(); setWon(false); setCount(0); setError('')
    view.finishNow(); view.setFocus(null); view.setView('default', 400); view.setState(s); view.setInteractive(true)
  }, [clear, view])
  useEffect(() => {
    let live = true
    setStart(null); view.setInteractive(false)
    deal(page).then((s) => { if (live) { setStart(s); begin(s) } }, () => { if (live) setError('That did not work. Tap Another cube.') })
    return () => { live = false }
  }, [begin, page, round, view])
  useEffect(() => () => { run.current++; view.finishNow(); view.showHint(null); view.setInteractive(false) }, [view])
  const landed = useCallback(() => {
    click(0.8)
    if (over.current || !page.done(view.state)) return
    over.current = true; setWon(true); view.setInteractive(false); cheer(true); view.celebrate(); onPass()
  }, [onPass, page, view])
  useEffect(() => {
    registerOnMove((m) => { clear(); past.current.push(m); setCount(past.current.length); landed() })
    return () => registerOnMove(null)
  }, [clear, landed, registerOnMove])
  /** `guided`: the turn came from a hint, so the next one follows without asking. */
  const turn = (m: Move, undo = false, guided = false) => {
    if (over.current || !start) return
    const mine = run.current
    clear(); if (undo) past.current.pop(); else past.current.push(m); setCount(past.current.length)
    void view.play(m, 320).then(() => { if (run.current !== mine) return; landed(); if (guided && !over.current) void help() })
  }
  const help = async () => {
    view.finishNow()
    const now = view.state, mine = run.current
    let m = way.current && nextOn(way.current.start, way.current.moves, now), text = ''
    if (!m) {
      let found: Move[] | null = null
      try { found = await wayFrom(now, page) } catch (e) { return setError((e as Error).message) }
      if (run.current !== mine || view.state !== now) return
      if (found?.length) { way.current = { start: now, moves: found }; m = found[0] }
      else if (past.current.length) { m = invertMove(past.current.at(-1)!); text = 'Take the last turn back. ' }
    }
    if (!m) return
    view.setView('default', 300); view.showHint(m); setHint({ move: m, text: text + inWords(m) })
  }
  if (won) return <div className="result" role="status"><h2>You did it</h2><p>{page.last ? 'That is the whole trick.' : 'All by yourself, from a mixed cube.'}</p><button className="btn" onClick={() => setRound((r) => r + 1)}>Another one</button></div>
  return <>
    <div className="aim"><Diagram state={page.goal} view="corner" /><p><b>Get here.</b> Drag a side of the cube to turn it. Drag beside the cube to look around it.</p></div>
    {hint && <div className="hint" role="status"><b>{hint.move}</b>{hint.text}<button className="btn primary" onClick={() => turn(hint.move, hint.text.startsWith('Take'), true)}>Turn it</button></div>}
    {error && <p className="error" role="alert">{error}</p>}
    <div className="row tools">
      <button className="btn primary" onClick={help} disabled={!start}>Hint</button>
      <button className="btn" onClick={() => turn('y')} disabled={!start}>Turn whole cube</button>
      <button className="btn" onClick={() => { const m = past.current.at(-1); if (m) turn(invertMove(m), true) }} disabled={!count}><Icon name="undo" />Undo</button>
      <button className="btn quiet" onClick={() => start && begin(start)} disabled={!count}>Start over</button>
      <button className="btn quiet" onClick={() => setRound((r) => r + 1)}>Another cube</button>
    </div>
  </>
}

/** Used by the reference pages, which act out single turns and whole stages. */
export async function actOut(view: CubeView, cube: Facelets, moves: Move[], live: () => boolean, onTurn: (i: number) => void = () => {}, ms = 460) {
  view.finishNow(); view.setView('default', 300); view.setState(cube)
  for (const [i, m] of moves.entries()) {
    onTurn(i); view.showHint(m); await wait(ms * 1.1); if (!live()) return
    view.showHint(null); await view.play(m, ms); if (!live()) return
    click(0.6)
  }
  onTurn(moves.length)
}
export const startOf = (end: Facelets, moves: Move[]) => applyAlg(end, invertAlg(moves))
