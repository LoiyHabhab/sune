import { useEffect, useMemo, useRef, useState } from 'react'
import { applyAlg, countMoves, parseAlg, type Facelets, type Move } from '../core/cube'
import { ALGS } from '../data/algs'
import { METHODS } from '../data/methods'
import { LESSONS, isDone, type Lesson as LessonData } from '../data/lessons'
import { TRIGGERS } from '../data/notation'
import { ROADMAP } from '../data/roadmap'
import type { AlgCase, AlgSet, MethodGuide } from '../data/types'
import type { SolutionStep } from '../solver/types'
import type { CubeView } from '../three/CubeView'
import { YELLOW_UP, caseState } from '../data/cases'
import { Diagram } from './Diagram'
import { Icon } from './Icon'
import { Player, type RegisterOnMove } from './Player'
import { Lesson, NO_LESSON, actOut, startOf, type Place } from './Lesson'
import { inWords } from './words'
import { NO_CASES, NO_DONE, turnCount, useStored, type CaseStatus } from './store'

const STATES = new Map<string, Facelets>()
const stateOf = (c: AlgCase) => { let s = STATES.get(c.id); if (!s) STATES.set(c.id, s = caseState(c)); return s }
const SECTIONS = [['path', 'Lessons'], ['notation', 'Letters'], ['f2l', 'Algorithms'], ['methods', 'Methods']] as const
const SETS = [['f2l', 'First two layers', 'F2L'], ['oll', 'Yellow top', 'OLL'], ['pll', 'Last pieces', 'PLL']] as const
const ABOUT: Record<AlgSet, string> = {
  f2l: 'For when you can already solve the cube. Pair a white corner with its edge, then drop both into the slot together. Learn to see these rather than recite them.',
  oll: 'Make the whole top yellow. Start with the 10 two-look cases, which cover every solve in two steps. Tap one and the cube shows it.',
  pll: 'Move the top pieces to their places. Learn the 6 two-look cases first, then fill in the rest. Tap one and the cube shows it.',
}
const Pic = ({ c }: { c: AlgCase }) => <Diagram state={stateOf(c)} view={c.set === 'f2l' ? 'corner' : 'top'} />
const NEXT: Record<string, CaseStatus | undefined> = { none: 'learning', learning: 'known', known: undefined }
const STATUS_LABEL = { none: 'Not started', learning: 'Learning', known: 'Known' }

export function Learn({ view, registerOnMove, path }: { view: CubeView; registerOnMove: RegisterOnMove; path: string[] }) {
  const [section = 'path', id] = path
  const [status, setStatus] = useStored<Record<string, CaseStatus>>('cases', NO_CASES)
  const cycle = (c: string) => setStatus((s) => { const n = { ...s }, v = NEXT[s[c] ?? 'none']; if (v) n[c] = v; else delete n[c]; return n })
  const tabs = useRef<HTMLElement>(null)
  useEffect(() => {
    const t = tabs.current, a = t?.querySelector<HTMLElement>('[aria-current]')
    if (t && a) t.scrollLeft = a.offsetLeft - t.offsetLeft - (t.clientWidth - a.clientWidth) / 2
  }, [section, id])
  const isSet = section === 'f2l' || section === 'oll' || section === 'pll'
  const showsCube = (isSet && !!id) || section === 'lesson' || section === 'path'
  useEffect(() => { if (!showsCube) { view.setState(YELLOW_UP); view.setFocus(null); view.showHint(null); view.setInteractive(false) } }, [showsCube, view])

  const lesson = section === 'lesson' ? LESSONS.find((l) => l.id === id) : undefined
  const lost = section === 'lesson' && !lesson
  useEffect(() => { if (lost) location.replace('#learn') }, [lost])
  if (lesson) return <Lesson key={lesson.id} lesson={lesson} view={view} registerOnMove={registerOnMove} />
  const found = isSet && id ? ALGS.find((c) => c.id === id) : undefined
  if (isSet && id === 'drill') return <Drill set={section} view={view} registerOnMove={registerOnMove} status={status} />
  if (found) return <Case c={found} view={view} registerOnMove={registerOnMove} status={status[found.id]} onCycle={() => cycle(found.id)} />
  return (
    <div className="pane learn">
      <nav className="tabs" aria-label="Learn" ref={tabs}>{SECTIONS.map(([k, n]) => <a key={k} href={`#learn/${k}`} aria-current={k === section || (k === 'f2l' && isSet) || (k === 'path' && section === 'lesson') ? 'page' : undefined}>{n}</a>)}</nav>
      {isSet ? <CaseList set={section} status={status} view={view} /> : section === 'methods' ? <Methods view={view} /> : section === 'notation' ? <Letters view={view} /> : <Lessons view={view} status={status} />}
    </div>
  )
}

function CaseList({ set, status, view }: { set: AlgSet; status: Record<string, CaseStatus>; view: CubeView }) {
  const [only2, setOnly2] = useStored('twolook', true)
  const inSet = ALGS.filter((c) => c.set === set)
  const cases = set !== 'f2l' && only2 ? inSet.filter((c) => c.twoLook) : inSet
  const groups = [...new Set(cases.map((c) => c.group))]
  return <>
    <nav className="sets" aria-label="Algorithms">{SETS.map(([k, name, short]) => <a key={k} href={`#learn/${k}`} aria-current={k === set ? 'page' : undefined}><b>{name}</b><span>{short}</span></a>)}</nav>
    <p>{ABOUT[set]}</p>
    <div className="row between">
      {set !== 'f2l' ? <div className="switch" role="radiogroup" aria-label="Which cases">
        <button role="radio" aria-checked={only2} onClick={() => setOnly2(true)}>Two-look first</button>
        <button role="radio" aria-checked={!only2} onClick={() => setOnly2(false)}>All {inSet.length}</button>
      </div> : <span className="note">{inSet.filter((c) => status[c.id] === 'known').length} of {inSet.length} known</span>}
      <a className="btn primary" href={`#learn/${set}/drill`}>Practise</a>
    </div>
    {groups.map((g) => <section key={g}>
      <h3>{g}</h3>
      <ul className="cases">{cases.filter((c) => c.group === g).map((c) => <li key={c.id}><a href={`#learn/${set}/${c.id}`} onPointerEnter={() => view.setState(stateOf(c))} onFocus={() => view.setState(stateOf(c))}><Pic c={c} /><b>{c.name}</b>{status[c.id] && <span className={`tag ${status[c.id]}`}>{STATUS_LABEL[status[c.id]]}</span>}</a></li>)}</ul>
    </section>)}
  </>
}

const caseSteps = (c: AlgCase, alg: string): SolutionStep[] => [{ stage: c.set.toUpperCase(), title: c.name, text: [c.recognize, c.tip].filter(Boolean).join(' '), moves: parseAlg(alg), focus: [], caseId: c.id }]

function Case({ c, view, registerOnMove, status, onCycle }: { registerOnMove: RegisterOnMove; c: AlgCase; view: CubeView; status?: CaseStatus; onCycle: () => void }) {
  const [alg, setAlg] = useState(c.alg)
  useEffect(() => setAlg(c.alg), [c])
  const start = useMemo(() => caseState({ set: c.set, alg }), [c, alg])
  const steps = useMemo(() => caseSteps(c, alg), [c, alg])
  const all = ALGS.filter((x) => x.set === c.set), i = all.indexOf(c)
  return (
    <div className="pane case">
      <div className="row between">
        <a className="btn quiet" href={`#learn/${c.set}`}><Icon name="back" />All {c.set.toUpperCase()}</a>
        <button className={`btn status ${status ?? ''}`} onClick={onCycle}>{STATUS_LABEL[status ?? 'none']}</button>
      </div>
      <div className="case-head"><Pic c={c} /><p className="note">{c.group}{c.odds && <><br />Comes up {c.odds.replace('/', ' in ')} solves</>}<br />{turnCount(countMoves(parseAlg(alg)))}</p></div>
      <Player key={alg} view={view} registerOnMove={registerOnMove} start={start} steps={steps} showSteps={false} />
      {c.alts?.length ? <section><h3>Algorithms</h3><div className="alts" role="radiogroup" aria-label="Algorithm">{[c.alg, ...c.alts].map((a) => <button key={a} role="radio" aria-checked={a === alg} onClick={() => setAlg(a)}><code>{a}</code></button>)}</div></section> : null}
      <div className="row between"><a className="btn quiet" href={`#learn/${c.set}/${all[(i + all.length - 1) % all.length].id}`}>Previous</a><a className="btn quiet" href={`#learn/${c.set}/${all[(i + 1) % all.length].id}`}>Next case</a></div>
    </div>
  )
}

const AUF: Move[][] = [[], ['U'], ['U2'], ["U'"]]
/** Flash cards: see a case from a random angle, recall it, then check. */
function Drill({ set, view, registerOnMove, status }: { registerOnMove: RegisterOnMove; set: AlgSet; view: CubeView; status: Record<string, CaseStatus> }) {
  const [pool, setPool] = useStored<'learning' | 'two' | 'all'>(`drill.${set}`, set === 'f2l' ? 'all' : 'two')
  const [score, setScore] = useState({ right: 0, seen: 0 })
  const [misses, setMisses] = useState<string[]>([])
  const [shown, setShown] = useState(false)
  const learning = ALGS.filter((c) => c.set === set && status[c.id] === 'learning')
  const cases = pool === 'learning' && learning.length ? learning : ALGS.filter((c) => c.set === set && (pool !== 'two' || c.twoLook))
  const deal = (last?: string) => {
    // Missed cases come back about half the time.
    const from = misses.length && Math.random() < 0.5 ? ALGS.filter((c) => misses.includes(c.id)) : cases
    const options = from.length > 1 ? from.filter((c) => c.id !== last) : from
    return { c: options[Math.floor(Math.random() * options.length)], auf: AUF[Math.floor(Math.random() * 4)] }
  }
  const [card, setCard] = useState(() => deal())
  const start = useMemo(() => applyAlg(stateOf(card.c), card.auf), [card])
  const steps = useMemo(() => { const s = caseSteps(card.c, card.c.alg); const undo = card.auf.map((m) => (m === 'U' ? "U'" : m === "U'" ? 'U' : m)); return [{ ...s[0], moves: [...undo, ...s[0].moves] }] }, [card])
  useEffect(() => { if (!shown) { view.setInteractive(false); view.setFocus(null); view.showHint(null); view.setState(start) } }, [shown, start, view])
  const answer = (right: boolean) => {
    setScore((s) => ({ right: s.right + Number(right), seen: s.seen + 1 }))
    setMisses((m) => (right ? m.filter((x) => x !== card.c.id) : [...new Set([...m, card.c.id])]))
    setShown(false); setCard(deal(card.c.id))
  }
  const choose = (p: typeof pool) => { setPool(p); setShown(false); const list = ALGS.filter((c) => c.set === set && (p === 'learning' ? status[c.id] === 'learning' : p === 'all' || c.twoLook)); setMisses([]); setCard({ c: list[Math.floor(Math.random() * list.length)], auf: [] }) }
  return (
    <div className="pane drill">
      <div className="row between"><a className="btn quiet" href={`#learn/${set}`}><Icon name="back" />All {set.toUpperCase()}</a><span className="note">{score.seen > 0 && `${score.right} of ${score.seen} recalled`}</span></div>
      <div className="switch" role="radiogroup" aria-label="Cases to practise">
        {set !== 'f2l' && <button role="radio" aria-checked={pool === 'two'} onClick={() => choose('two')}>Two-look</button>}
        <button role="radio" aria-checked={pool === 'all'} onClick={() => choose('all')}>All</button>
        <button role="radio" aria-checked={pool === 'learning'} disabled={!learning.length} onClick={() => choose('learning')}>Learning ({learning.length})</button>
      </div>
      {shown ? <>
        <Player view={view} registerOnMove={registerOnMove} start={start} steps={steps} showSteps={false} />
        <div className="row"><button className="btn primary" onClick={() => answer(true)}>I knew it</button><button className="btn" onClick={() => answer(false)}>Show it again later</button></div>
      </> : <>
        <h1>Which case is this?</h1>
        <p>Name it and do the algorithm on your own cube, or in your head. Then check yourself.</p>
        <button className="btn primary" onClick={() => setShown(true)}>Show the answer</button>
      </>}
    </div>
  )
}

/** The lessons in order, with one clear place to start or carry on. */
function Lessons({ view, status }: { view: CubeView; status: Record<string, CaseStatus> }) {
  const [done] = useStored<string[]>('levels', NO_DONE)
  const [place] = useStored<Place>('lesson', NO_LESSON)
  const open = LESSONS.find((l) => l.id === place?.id && !isDone(done, l)), next = open ?? LESSONS.find((l) => !isDone(done, l))
  const fresh = !done.length && !place?.page && (!place || place.id === LESSONS[0].id)
  useEffect(() => { if (next) view.setState(next.goal) }, [next, view])
  const list = (group: LessonData['group']) => LESSONS.filter((l) => l.group === group)
  const left = list('first').filter((l) => !isDone(done, l)).length
  return <>
    {next ? <section className="next">
      <h1>{fresh ? 'Learn to solve it, from zero' : left ? 'Your next lesson' : 'Now get faster'}</h1>
      <p>{fresh ? 'One small step at a time. The cube shows you everything, and you can follow along with your own.' : `${LESSONS.indexOf(next) + 1}. ${next.title}. ${next.about}.`}</p>
      <a className="btn primary wide" href={`#learn/lesson/${next.id}`}>{fresh ? 'Start lesson 1' : open && place!.page ? `Carry on at card ${place!.page + 1}` : 'Start'}</a>
    </section> : <section className="next"><h1>Every lesson done</h1><p>Now chase your average in Timer, and come back to any lesson you like.</p></section>}
    {([['first', 'Your first solve', left ? `${list('first').length - left} of ${list('first').length} done` : 'All done'], ['fast', 'Get faster', 'When you can solve it without help']] as const).map(([g, name, note]) => <section key={g}>
      <div className="row between"><h2>{name}</h2><span className="note">{note}</span></div>
      <ol className="lessons">{list(g).map((l) => {
        const known = LEARNT[l.id]?.filter((c) => status[c] === 'known').length
        return <li key={l.id}><a href={`#learn/lesson/${l.id}`} className={isDone(done, l) ? 'done' : l === next ? 'now' : ''}>
          <Diagram state={l.goal} view="corner" /><span><b>{LESSONS.indexOf(l) + 1}. {l.title}</b><small>{l.about}{known ? `. ${known} of ${LEARNT[l.id]!.length} cases known` : ''}</small></span>{isDone(done, l) && <i aria-label="Done">✓</i>}
        </a></li>
      })}</ol>
    </section>)}
  </>
}
/** Cases that belong to a lesson. */
const LEARNT: Record<string, string[] | undefined> = Object.fromEntries(ROADMAP.map((r) => [r.id, r.cases]))

/** Tap a stage and the cube plays it. */
function Methods({ view }: { view: CubeView }) {
  const run = useRef(0)
  const [on, setOn] = useState<{ key: string; turn: number } | null>(null)
  useEffect(() => () => { run.current++; view.finishNow(); view.showHint(null) }, [view])
  const show = (m: MethodGuide, i: number) => {
    const mine = ++run.current, moves = parseAlg(m.stages[i].moves), key = `${m.id}${i}`
    const start = startOf(YELLOW_UP, m.stages.slice(i).flatMap((s) => parseAlg(s.moves)))
    void actOut(view, start, moves, () => run.current === mine, (turn) => setOn({ key, turn }), moves.length > 12 ? 240 : 380)
  }
  return <>
    <h1>Ways to solve a cube</h1>
    <p>New here? You need none of this: the <a href="#learn">lessons</a> pick the right one for you. Tap a step to see the cube do it.</p>
    {METHODS.map((m) => <details key={m.id} open={m.id === 'beginner'}>
      <summary><b>{m.name}</b><span>{m.oneLine}</span></summary>
      <ol className="stages">{m.stages.map((s, i) => { const at = on?.key === `${m.id}${i}` ? on.turn : -1; return <li key={s.name} className={at >= 0 ? 'now' : ''}><button onClick={() => show(m, i)}><b><Icon name="play" />{i + 1}. {s.name}</b><span>{s.goal}</span>{at >= 0 && <code>{parseAlg(s.moves).map((t, k) => <i key={k} className={k === at ? 'now' : ''}>{t} </i>)}</code>}</button><p className="note">{s.detail}</p></li> })}</ol>
      <dl className="facts"><div><dt>Turns</dt><dd>{m.moves}</dd></div><div><dt>Algorithms</dt><dd>{m.algCount}</dd></div><div><dt>Best for</dt><dd>{m.bestFor}</dd></div></dl>
      <h3>Good</h3><ul>{m.pros.map((p) => <li key={p}>{p}</li>)}</ul>
      <h3>Not so good</h3><ul>{m.cons.map((p) => <li key={p}>{p}</li>)}</ul>
    </details>)}
  </>
}

const SIDES = [['R', 'Right'], ['L', 'Left'], ['U', 'Top (up)'], ['D', 'Bottom (down)'], ['F', 'Front'], ['B', 'Back']] as const
const MORE = [['Two layers at once', ['r', 'l', 'u', 'd', 'f', 'b']], ['Middle slices', ['M', 'E', 'S']], ['The whole cube', ['x', 'y', 'z']]] as const
const three = (l: string) => [l, `${l}'`, `${l}2`]

/** Every letter stays within reach of the cube: the cube and the words under it never scroll away. */
function Letters({ view }: { view: CubeView }) {
  /** Only the latest demonstration runs, and none after leaving. */
  const run = useRef(0)
  const [on, setOn] = useState<{ alg: string; turn: number } | null>(null)
  useEffect(() => () => { run.current++; view.finishNow(); view.showHint(null) }, [view])
  const show = (alg: string) => { const mine = ++run.current; void actOut(view, YELLOW_UP, parseAlg(alg), () => run.current === mine, (turn) => setOn({ alg, turn })) }
  const moves = on ? parseAlg(on.alg) : [], at = Math.min(on?.turn ?? 0, moves.length - 1)
  const key = (m: string) => <button key={m} className="chip" aria-pressed={on?.alg === m} aria-label={`${m}: ${inWords(m)}`} onClick={() => show(m)}>{m}</button>
  return <>
    <div className="saying" aria-live="polite">{on ? <><b>{moves.length > 1 ? moves.map((m, i) => <i key={i} className={i === at ? 'now' : ''}>{m} </i>) : moves[0]}</b><span>{inWords(moves[at])}</span></> : <><b>Tap a letter</b><span>The cube shows you what it means</span></>}</div>
    <p>Each letter is a side. A mark <b>'</b> turns it back, a <b>2</b> turns it twice.</p>
    <div className="letters">{SIDES.map(([l, name]) => <div key={l}><span>{name}</span>{three(l).map(key)}</div>)}</div>
    <p className="note">That is all you need for your first solve.</p>
    <details><summary><b>More letters, for later</b><span>Wide turns, slices and turning the whole cube</span></summary>
      {MORE.map(([name, ls]) => <div key={name}><h3>{name}</h3><div className="letters">{ls.map((l) => <div key={l}>{three(l).map(key)}</div>)}</div></div>)}
    </details>
    <details><summary><b>Turns that belong together</b><span>Short sets your hands learn as one motion</span></summary>
      <ul className="triggers">{TRIGGERS.map((t) => <li key={t.name}><button className="alg" aria-pressed={on?.alg === t.alg} onClick={() => show(t.alg)}><b>{t.name}</b><code>{t.alg}</code></button><span>{t.note}</span></li>)}</ul>
    </details>
  </>
}
