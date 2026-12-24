import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { algPerm, applyMove, countMoves, invertMove, isRotation, type Facelets, type Move } from '../core/cube'
import { lessonFor } from '../data/lessons'
import type { SolutionStep } from '../solver/types'
import type { CubeView } from '../three/CubeView'
import { canListen, canSpeak, useVoice, type Command } from './voice'
import { useAwake } from './awake'
import { click } from './sound'
import { useStored } from './store'
import { Icon } from './Icon'
import { inWords } from './words'

const COLOR_CLASS: Record<string, string> = { U: 'white', R: 'red', F: 'green', D: 'yellow', L: 'orange', B: 'blue' }
const CENTER: Record<string, number> = { U: 4, R: 13, F: 22, D: 31, L: 40, B: 49 }
/** Colour of the centre a turn belongs to, so a chip can point at the real cube. */
export const chipColor = (s: Facelets, m: Move) => { const c = CENTER[m[0].toUpperCase()]; return c === undefined ? 'none' : (COLOR_CLASS[s[c]] ?? 'none') }

const WORDS: Record<string, string> = {
  U: 'Top', D: 'Bottom', R: 'Right side', L: 'Left side', F: 'Front', B: 'Back', M: 'Middle slice, the way L turns', E: 'Middle layer, the way D turns', S: 'Standing slice, the way F turns',
  u: 'Top two layers', d: 'Bottom two layers', r: 'Right two layers', l: 'Left two layers', f: 'Front two layers', b: 'Back two layers',
  x: 'Whole cube, the way R turns', y: 'Whole cube, the way U turns', z: 'Whole cube, the way F turns',
}
export const describeMove = (m: Move) => `${WORDS[m[0]]}, ${m[1] === '2' ? 'half turn' : m[1] === "'" ? 'counter-clockwise' : 'clockwise'}`

/** Whole-cube turns in words that make sense without looking at the screen. */
const ALOUD: Record<string, string> = {
  x: 'Tip the whole cube back, away from you', "x'": 'Tip the whole cube forward, towards you', x2: 'Flip the whole cube over backwards, so the back faces you',
  y: 'Turn the whole cube so its right side faces you', "y'": 'Turn the whole cube so its left side faces you', y2: 'Turn the whole cube around, so the back faces you',
  z: 'Tip the whole cube to the right', "z'": 'Tip the whole cube to the left', z2: 'Turn the whole cube upside down, keeping the same side facing you',
}
const SPEEDS = [['Slow', 900], ['Normal', 480], ['Fast', 220]] as const

/** Plays steps on the shared 3D cube. Every position is derived from the start state, so it can never drift. */
export type RegisterOnMove = (fn: ((m: Move) => void) | null) => void

const WHOLE = ['Solved', 'That is the whole solve. Go back through any step, or try another method on the same cube.'] as const
const NO_PLACE: { id: string; at: number } | null = null

export function Player({ view, registerOnMove, start, steps, autoStart = false, showSteps = true, lessons = false, saveAs, ending = WHOLE, onEnd }: { /** Remember the place in this solution under this name. */ saveAs?: string; ending?: readonly [string, string]; view: CubeView; registerOnMove: RegisterOnMove; start: Facelets; steps: SolutionStep[]; /** Offer the lesson that explains each stage. */ lessons?: boolean; autoStart?: boolean; showSteps?: boolean; onEnd?: () => void }) {
  const flat = useMemo(() => steps.flatMap((s, si) => s.moves.map((move, mi) => ({ move, si, mi }))), [steps])
  const states = useMemo(() => flat.reduce<Facelets[]>((a, f) => [...a, applyMove(a[a.length - 1], f.move)], [start]), [flat, start])
  const [place, setPlace] = useStored<{ id: string; at: number } | null>('step', NO_PLACE)
  const [from] = useState(() => (saveAs && place?.id === saveAs && place.at <= flat.length ? { start, at: place.at } : null))
  const [cursor, setCursor] = useState(from?.at ?? 0)
  useEffect(() => { if (saveAs) setPlace({ id: saveAs, at: cursor }) }, [cursor, saveAs, setPlace])
  const [playing, setPlaying] = useState(autoStart)
  const [speed, setSpeed] = useStored('speed', 1)
  const [feedback, setFeedback] = useState('')
  const at = useRef(0)
  const list = useRef<HTMLOListElement>(null), card = useRef<HTMLElement>(null)
  const here = flat[Math.min(cursor, flat.length - 1)]
  const done = cursor >= flat.length
  useAwake(!done, cursor)

  const decorate = useCallback((c: number) => {
    const f = flat[c]
    if (!f) { view.setFocus(null); view.showHint(null); return }
    const { focus, moves } = steps[f.si]
    if (focus.length) {
      const p = algPerm(moves.slice(0, f.mi)), want = new Set(focus)
      view.setFocus([...p.keys()].filter((i) => want.has(p[i])))
    } else view.setFocus(null)
    view.showHint(f.move)
  }, [flat, steps, view])

  const jump = useCallback((c: number) => {
    setPlaying(false)
    setFeedback('')
    at.current = c
    setCursor(c)
    view.setState(states[c])
    decorate(c)
  }, [decorate, states, view])

  const step = useCallback((dir: 1 | -1, ms: number) => {
    const from = at.current, to = from + dir
    if (to < 0 || to > flat.length) return Promise.resolve()
    view.finishNow()
    view.setView('default', 350)
    if (view.state !== states[from]) view.setState(states[from])
    view.showHint(null)
    const move = dir > 0 ? flat[from].move : invertMove(flat[to].move)
    at.current = to
    setCursor(to)
    setFeedback('')
    return view.play(move, ms).then(() => {
      if (at.current !== to) return
      click(0.7)
      decorate(to)
      if (to === flat.length) { setPlaying(false); onEnd?.() }
    })
  }, [decorate, flat, onEnd, states, view])

  useEffect(() => {
    const first = from?.start === start ? from.at : 0
    at.current = first
    setCursor(first)
    setFeedback('')
    setPlaying(autoStart)
    view.setState(states[first])
    decorate(first)
    return () => { view.setFocus(null); view.showHint(null) }
  }, [autoStart, decorate, from, start, states, view])

  useEffect(() => {
    if (!playing) return
    let live = true
    void (async () => {
      while (live && at.current < flat.length) {
        const before = flat[at.current].si
        await step(1, SPEEDS[speed][1])
        // Breathe between steps so each one reads as a unit.
        await new Promise((r) => setTimeout(r, flat[at.current] && flat[at.current].si !== before ? 700 : speed === 0 ? 350 : 40))
      }
    })()
    return () => { live = false }
  }, [playing, speed, flat, step])

  // Turning the cube by hand follows the solution too: the right turn moves on, a wrong one swings back.
  useEffect(() => {
    view.setInteractive(!playing && !done)
    registerOnMove((m) => {
      const from = at.current, want = flat[from]?.move
      if (!want) return
      click()
      if (view.state === states[from + 1]) {
        at.current = from + 1
        setCursor(from + 1)
        setFeedback('')
        decorate(from + 1)
        if (from + 1 === flat.length) onEnd?.()
      } else if (want[1] === '2' && [want[0], `${want[0]}'`].some((q) => view.state === applyMove(states[from], q))) {
        setFeedback(`Halfway. ${want} is a half turn, so turn it once more.`)
      } else {
        setFeedback(isRotation(want) ? 'First turn the whole cube: tap the next arrow below.' : `That was ${m}. The next turn is ${want}: ${inWords(want).toLowerCase()}.`)
        const back = invertMove(m)
        void view.play(back, 260).then(() => { if (at.current === from && view.state !== states[from]) view.setState(states[from]) })
      }
    })
    return () => { registerOnMove(null); view.setInteractive(false) }
  }, [decorate, done, flat, onEnd, playing, registerOnMove, states, view])

  const next = () => { setPlaying(false); void step(1, Math.min(SPEEDS[speed][1], 480)) }
  const prev = () => { setPlaying(false); void step(-1, 260) }
  const toggle = () => { if (done) jump(0); setPlaying((p) => !p) }
  const spoken = (c: number) => {
    const f = flat[c]
    // Short, so it keeps up with quick hands. The stage is named once, when it begins.
    return f ? `${f.mi === 0 && steps[f.si - 1]?.stage !== steps[f.si].stage ? `${steps[f.si].stage}. ` : ''}${ALOUD[f.move] ?? describeMove(f.move).replace(' side,', ',')}.` : `${ending[0]}. Well done.`
  }
  /** Where "repeat" went back to, until the place changes. */
  const repeated = useRef<number | null>(null)
  const showing = useRef(0)
  useEffect(() => { if (cursor !== repeated.current) repeated.current = null }, [cursor])
  /** Goes back to before the last turn and plays it, as often as asked. The place stays there, arrow and all. */
  const again = async () => {
    const run = ++showing.current
    setPlaying(false)
    if (at.current && at.current !== repeated.current) { const back = step(-1, 260); repeated.current = at.current; await back }
    const c = at.current, current = () => showing.current === run && at.current === c
    if (!flat[c] || !current()) return
    view.finishNow(); view.setState(states[c]); view.showHint(null)
    await view.play(flat[c].move, 650)
    if (!current()) return
    await new Promise((done) => setTimeout(done, 300))
    if (!current()) return
    view.setState(states[c]); decorate(c)
  }
  /** Off unless asked for: the arrow shows the turn, and a silent app cannot mishear itself. */
  const [aloud, setAloud] = useStored('aloud', false)
  const voice = useVoice((c: Command) => {
    navigator.vibrate?.(15)
    if (c === 'next') { setPlaying(false); void step(1, 260) }
    else if (c === 'back') prev()
    else if (c === 'repeat') { if (aloud && (!at.current || at.current === repeated.current)) voice.say(spoken(at.current)); void again() }
    else voice.stop()
  })
  const { on: handsFree, say, stop: hush } = voice
  const words = useRef(spoken); words.current = spoken
  useEffect(() => { if (handsFree && aloud) say(words.current(cursor)) }, [aloud, cursor, handsFree, say])
  useEffect(() => {
    if (!handsFree || !done) return
    const t = setTimeout(hush, 4000)
    return () => clearTimeout(t)
  }, [done, handsFree, hush])
  useEffect(() => { if (playing) hush() }, [playing, hush])
  const keys = useRef({ next, prev, toggle })
  keys.current = { next, prev, toggle }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest('input,textarea,select')) return
      const act = e.key === 'ArrowRight' ? 'next' : e.key === 'ArrowLeft' ? 'prev' : e.key === ' ' && !(e.target as HTMLElement).closest('button,a') ? 'toggle' : null
      if (act) { e.preventDefault(); keys.current[act]() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    // Scroll only the list itself, never the page.
    const ol = list.current, li = ol?.querySelector<HTMLElement>('[aria-current="step"]')
    if (ol && li && ol.scrollHeight > ol.clientHeight) ol.scrollTo({ top: li.offsetTop - ol.clientHeight / 2 + li.clientHeight / 2, behavior: 'smooth' })
  }, [here?.si])

  if (!flat.length) return <p className="empty">This cube is already solved.</p>
  const cur = steps[here.si]
  const offset = flat.findIndex((f) => f.si === here.si)

  return (
    <div className="player">
      <section className="step-card" ref={card}>
        {showSteps && <div className="step-top">
          <p className="step-meta">{cur.stage}, step {here.si + 1} of {steps.length}</p>
          {(canListen() || canSpeak()) && (!done || handsFree) && <button className="voice" aria-pressed={handsFree} onClick={() => { if (handsFree) return hush(); setPlaying(false); voice.start(aloud); card.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }) }}><Icon name={handsFree ? 'mic' : 'speak'} />{handsFree ? 'Stop' : 'Hands-free'}</button>}
        </div>}
        {handsFree && !done && <div className={`heard ${voice.ear}`} role="status">
          {voice.ear === 'blocked' ? <p>The microphone is blocked, so tap the next arrow instead. You can allow it in your browser settings.</p>
            : voice.ear === 'unavailable' ? <p>This browser cannot listen, so tap the next arrow. Sune can still read each turn aloud.</p>
            : <>
              <p><i ref={voice.dot} /><b>{{ starting: 'Allow the microphone if asked', listening: voice.heard ? `Heard "${voice.heard.word}"` : 'Listening. Say "next" at any time', off: '' }[voice.ear]}</b></p>
              <small>Say repeat to see the last turn again, back to go further back, or stop. Sune listens on this device: no sound is stored or sent.</small>
            </>}
          {canSpeak() && <button className="aloud" role="switch" aria-checked={aloud} onClick={() => { if (aloud) voice.hush(); setAloud(!aloud) }}><i />Read turns aloud</button>}
        </div>}
        <h2>{done && showSteps ? ending[0] : cur.title}</h2>
        <p className="step-text">{done && showSteps ? ending[1] : cur.text}{lessons && !done && lessonFor(cur.stage) && <> <a href={`#learn/lesson/${lessonFor(cur.stage)!.id}`}>Show me how this step works</a></>}</p>
        <div className="chips" role="group" aria-label="Moves in this step">
          {cur.moves.map((m, i) => {
            const n = offset + i
            return <button key={n} className={`chip c-${chipColor(states[n], m)}${n < cursor ? ' past' : ''}`} aria-current={n === cursor || undefined} aria-label={`${m}: ${describeMove(m)}`} onClick={() => jump(n)}>{m}</button>
          })}
        </div>
        {!done && !playing && <p className="try">Turn the cube yourself, or use the buttons.</p>}
        <p className="move-words" aria-live="polite">{done ? '\u00a0' : feedback || `Next: ${flat[cursor].move}. ${inWords(flat[cursor].move)}.`}</p>
      </section>
      <div className="transport">
        <button className="icon" onClick={() => jump(cursor > offset ? offset : Math.max(0, flat.findIndex((f) => f.si === Math.max(0, here.si - 1))))} aria-label="Back to start of step"><Icon name="start" /></button>
        <button className="icon" onClick={prev} disabled={!cursor} aria-label="Previous move"><Icon name="prev" /></button>
        <button className="icon main" onClick={toggle} aria-label={playing ? 'Pause' : done ? 'Play again' : 'Play'}><Icon name={playing ? 'pause' : done ? 'again' : 'play'} /></button>
        <button className="icon" onClick={next} disabled={done} aria-label="Next move"><Icon name="next" /></button>
        <button className="speed" onClick={() => setSpeed((speed + 1) % 3)} aria-label={`Speed: ${SPEEDS[speed][0]}. Change`}>{SPEEDS[speed][0]}</button>
      </div>
      {showSteps && (
        <ol className="steps" ref={list}>
          {steps.map((s, i) => (
            <li key={i} aria-current={i === here.si && !done ? 'step' : undefined} className={i < here.si || done ? 'past' : ''}>
              {(i === 0 || steps[i - 1].stage !== s.stage) && <h3>{s.stage}<span>{countMoves(steps.filter((x) => x.stage === s.stage).flatMap((x) => x.moves)) || ''}</span></h3>}
              <button onClick={() => { jump(flat.findIndex((f) => f.si === i)); card.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }) }}><b>{s.title}</b><code>{s.moves.join(' ')}</code></button>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
