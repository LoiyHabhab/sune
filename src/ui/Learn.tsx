import { useEffect, useMemo, useRef, useState } from 'react'
import { applyAlg, countMoves, parseAlg, type Facelets, type Move } from '../core/cube'
import { ALGS } from '../data/algs'
import { METHODS } from '../data/methods'
import { NOTATION, TRIGGERS } from '../data/notation'
import { ROADMAP } from '../data/roadmap'
import type { AlgCase, AlgSet } from '../data/types'
import type { SolutionStep } from '../solver/types'
import type { CubeView } from '../three/CubeView'
import { YELLOW_UP, caseState } from './cases'
import { Diagram } from './Diagram'
import { Icon } from './Icon'
import { Player, type RegisterOnMove } from './Player'
import { cheer, click } from './sound'
import { NO_CASES, NO_DONE, turnCount, useStored, type CaseStatus } from './store'

const STATES = new Map<string, Facelets>()
const stateOf = (c: AlgCase) => { let s = STATES.get(c.id); if (!s) STATES.set(c.id, s = caseState(c)); return s }
const SECTIONS = [['path', 'Roadmap'], ['f2l', 'F2L'], ['oll', 'OLL'], ['pll', 'PLL'], ['methods', 'Methods'], ['notation', 'Notation']] as const
const ABOUT: Record<AlgSet, string> = {
  f2l: 'First two layers. Pair a white corner with its edge, then drop both into the slot together. Learn to see these rather than recite them.',
  oll: 'Orient the last layer: make the whole top yellow. Start with the 10 two-look cases, which cover every solve in two steps.',
  pll: 'Permute the last layer: move the top pieces to their places. Learn the 6 two-look cases first, then fill in the rest.',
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
  const showsCube = isSet && !!id
  useEffect(() => { if (!showsCube) { view.setState(YELLOW_UP); view.setFocus(null); view.showHint(null); view.setInteractive(false) } }, [showsCube, view])

  const found = isSet && id ? ALGS.find((c) => c.id === id) : undefined
  if (isSet && id === 'drill') return <Drill set={section} view={view} registerOnMove={registerOnMove} status={status} />
  if (found) return <Case c={found} view={view} registerOnMove={registerOnMove} status={status[found.id]} onCycle={() => cycle(found.id)} />
  return (
    <div className="pane learn">
      <nav className="tabs" aria-label="Learn" ref={tabs}>{SECTIONS.map(([k, n]) => <a key={k} href={`#learn/${k}`} aria-current={k === section ? 'page' : undefined}>{n}</a>)}</nav>
      {isSet ? <CaseList set={section} status={status} view={view} /> : section === 'methods' ? <Methods /> : section === 'notation' ? <Notation view={view} /> : <Roadmap status={status} />}
    </div>
  )
}

function CaseList({ set, status, view }: { set: AlgSet; status: Record<string, CaseStatus>; view: CubeView }) {
  const [only2, setOnly2] = useStored('twolook', true)
  const inSet = ALGS.filter((c) => c.set === set)
  const cases = set !== 'f2l' && only2 ? inSet.filter((c) => c.twoLook) : inSet
  const groups = [...new Set(cases.map((c) => c.group))]
  return <>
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

function Roadmap({ status }: { status: Record<string, CaseStatus> }) {
  const [done, setDone] = useStored<string[]>('levels', NO_DONE)
  const [, setMethod] = useStored<string>('method', 'beginner')
  const current = ROADMAP.findIndex((r) => !done.includes(r.id))
  const toggle = (id: string) => { if (!done.includes(id)) cheer(); setDone((d) => (d.includes(id) ? d.filter((x) => x !== id) : [...d, id])) }
  return <>
    <h1>From first solve to fast</h1>
    <div className="levels" role="img" aria-label={`${done.length} of ${ROADMAP.length} levels done`}>{ROADMAP.map((r, i) => <i key={r.id} className={done.includes(r.id) ? 'done' : i === current ? 'now' : ''} />)}</div>
    <p className="note">{current < 0 ? 'Every level done. Now chase your average.' : `Level ${current + 1} of ${ROADMAP.length}. Tick each one off when you hit its time.`}</p>
    <ol className="roadmap">{ROADMAP.map((r, i) => {
      const known = r.cases?.filter((c) => status[c] === 'known').length ?? 0
      const set = r.cases?.[0]?.split('-')[0]
      return <li key={r.id} className={done.includes(r.id) ? 'done' : i === current ? 'now' : ''}>
        <div className="row between"><h2>{r.title}</h2><button className="btn" aria-pressed={done.includes(r.id)} aria-label={`${r.title}: done`} onClick={() => toggle(r.id)}>Done</button></div><p className="target">{r.target}</p><p>{r.why}</p>
        <ul>{r.drills.map((d) => <li key={d}>{d}</li>)}</ul>
        {r.guide && <p className="links"><a href="#solve" onClick={() => setMethod(r.guide!.method)}>{r.guide.label}</a>{i === 0 && <a href="#learn/notation">Learn the turn letters</a>}</p>}
        {r.cases?.length ? <><div className="bar" role="img" aria-label={`${known} of ${r.cases.length} cases known`}><i style={{ width: `${(known / r.cases.length) * 100}%` }} /></div><a href={`#learn/${set}`}>{known} of {r.cases.length} cases known</a></> : null}
      </li>
    })}</ol>
  </>
}

function Methods() {
  return <>
    <h1>Ways to solve a cube</h1>
    {METHODS.map((m) => <details key={m.id} open={m.id === 'cfop'}>
      <summary><b>{m.name}</b><span>{m.oneLine}</span></summary>
      <dl className="facts"><div><dt>Turns</dt><dd>{m.moves}</dd></div><div><dt>Algorithms</dt><dd>{m.algCount}</dd></div><div><dt>Best for</dt><dd>{m.bestFor}</dd></div></dl>
      <ol>{m.stages.map((s) => <li key={s.name}><b>{s.name}.</b> {s.goal} {s.detail} {s.moves && <code>{s.moves}</code>}</li>)}</ol>
      <h3>Good</h3><ul>{m.pros.map((p) => <li key={p}>{p}</li>)}</ul>
      <h3>Not so good</h3><ul>{m.cons.map((p) => <li key={p}>{p}</li>)}</ul>
    </details>)}
  </>
}

function Notation({ view }: { view: CubeView }) {
  /** Only the latest demonstration runs, and none after leaving. */
  const run = useRef(0)
  useEffect(() => () => { run.current++; view.finishNow() }, [view])
  const demo = async (alg: string) => {
    const mine = ++run.current
    view.finishNow(); view.setState(YELLOW_UP)
    for (const m of parseAlg(alg)) { await view.play(m, 420); if (run.current !== mine) return; click(0.7) }
  }
  const tryIt = (alg: string) => { try { parseAlg(alg) } catch { return undefined } return () => void demo(alg) }
  return <>
    <h1>Reading the moves</h1>
    <p>Each letter is a face, turned a quarter clockwise as if you were looking straight at it. Tap one to see it on the cube.</p>
    <ul className="notation">{NOTATION.map((n) => <li key={n.move}><button className="chip" onClick={tryIt(n.move)} disabled={!tryIt(n.move)}>{n.move}</button><span>{n.meaning}</span></li>)}</ul>
    <h2>Triggers</h2>
    <p>Short bursts your hands learn as one motion. Most algorithms are built from them.</p>
    <ul className="triggers">{TRIGGERS.map((t) => <li key={t.name}><button className="alg" onClick={tryIt(t.alg)}><b>{t.name}</b><code>{t.alg}</code></button><span>{t.note}</span></li>)}</ul>
  </>
}
