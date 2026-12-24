import { useCallback, useEffect, useRef, useState } from 'react'
import { FACES, type Face, type Facelets } from '../core/cube'
import { COLOR_INFO, LOW_CONFIDENCE, type RGB } from './color'
import { Capture, type Source } from './Capture'
import { BLANK, STEPS, blankWithCentres, partialState, type Shots } from './guide'
import { resolveScan } from './orient'
import { Review } from './Review'
import { useStored } from '../ui/store'
import { useAwake } from '../ui/awake'
import './scan.css'

export interface ScannerProps {
  /** 54 characters after every capture or edit, '.' where nothing is known yet. */
  onProgress?: (facelets: string) => void
  onComplete: (facelets: string) => void
  onCancel: () => void
}

interface Draft { state: Facelets; confidence: number[]; turned: Face[]; ambiguous: boolean }
const EMPTY: Draft = { state: blankWithCentres, confidence: Array(54).fill(1) as number[], turned: [], ambiguous: false }
/** Kept while the person looks elsewhere or the phone reloads the page. Only colours, never pictures. */
interface Saved { shots: Shots; draft: Draft; phase: 'capture' | 'review'; edited: boolean; source: Source }
const NOTHING: Saved | null = null
type Phase = 'intro' | 'capture' | 'review'

export function Scanner({ onProgress, onComplete, onCancel }: ScannerProps) {
  const [phase, setPhase] = useState<Phase>('intro')
  const [source, setSource] = useState<Source>('camera')
  const [shots, setShots] = useState<Shots>({})
  const [target, setTarget] = useState<Face>(STEPS[0].face)
  const [redo, setRedo] = useState(false)
  const [draft, setDraft] = useState<Draft>(EMPTY)
  const [edited, setEdited] = useState(false)
  const [saved, setSaved] = useStored<Saved | null>('scan', NOTHING)
  const [spoken, setSpoken] = useState('')
  const root = useRef<HTMLElement>(null)
  const progress = useRef(onProgress)
  useEffect(() => { progress.current = onProgress })
  const say = useCallback((text: string) => setSpoken(text), [])

  useAwake(phase === 'capture', shots)
  const shownState = phase === 'review' ? draft.state : phase === 'intro' ? BLANK : redo ? draft.state : partialState(shots)
  useEffect(() => { progress.current?.(shownState) }, [shownState])
  useEffect(() => {
    if (phase !== 'intro') root.current?.querySelector<HTMLElement>('[data-scan-focus]')?.focus({ preventScroll: true })
    root.current?.scrollIntoView?.({ block: 'nearest' })
  }, [phase])

  useEffect(() => {
    if (phase === 'intro' || (!Object.keys(shots).length && !edited)) return
    setSaved({ shots, draft, phase: redo ? 'review' : phase, edited, source })
  }, [phase, shots, draft, redo, edited, source, setSaved])

  const begin = (s: Source) => { setSaved(null); setSource(s); setPhase('capture') }
  const resume = (s: Saved) => {
    setShots(s.shots); setDraft(s.draft); setEdited(s.edited); setSource(s.source === 'photo' ? 'photo' : 'camera')
    setTarget(STEPS.find((x) => !s.shots[x.face])?.face ?? STEPS[0].face)
    setPhase(s.phase === 'review' ? 'review' : 'capture')
  }
  const finish = (s: Facelets) => { setSaved(null); onComplete(s) }
  const byHand = () => { setDraft((d) => (redo ? d : { ...EMPTY, state: fillCentres(partialState(shots)) })); setEdited(true); setRedo(false); setPhase('review') }
  const newByHand = () => { setSaved(null); byHand() }

  const keep = (face: Face, colors: RGB[]) => {
    const next: Shots = { ...shots, [face]: colors }
    const missing = STEPS.find((s) => !next[s.face])
    say(`${COLOR_INFO[face].name} side captured.${missing ? ` Next, ${COLOR_INFO[missing.face].name}.` : ''}`)
    if (redo && missing) {
      // The rest was entered by hand: read this side alone.
      const n = FACES.indexOf(face) * 9
      setDraft((d) => ({ ...d, state: d.state.slice(0, n) + partialState(next).slice(n, n + 9) + d.state.slice(n + 9) }))
      setShots(next); setRedo(false); setPhase('review')
      return
    }
    if (missing) { setShots(next); setTarget(missing.face); return }
    const r = resolveScan(FACES.map((f) => next[f]!), FACES)
    // Nothing to ask about: straight to the solution.
    if (!redo && r.legal && !r.ambiguous && Math.min(...r.confidence) >= LOW_CONFIDENCE) { finish(r.facelets); return }
    // Keep each capture under the face its centre turned out to be.
    setShots(Object.fromEntries(FACES.map((f, i) => [f, next[FACES[r.source[i]]]!])) as Shots)
    const fresh: Draft = { state: r.facelets, confidence: r.confidence, turned: FACES.filter((_, f) => r.rotations[f]), ambiguous: r.ambiguous }
    if (redo && edited) {
      // Corrections made by hand on other sides outrank a new reading of them.
      const n = FACES.indexOf(face) * 9, mine = (i: number) => i >= n && i < n + 9
      setDraft((d) => ({ ...d, state: [...d.state].map((c, i) => (mine(i) ? fresh.state[i] : c)).join(''), confidence: d.confidence.map((c, i) => (mine(i) ? fresh.confidence[i] : c)) }))
    } else setDraft(fresh)
    setRedo(false); setPhase('review')
  }

  return (
    <section className="scan" aria-label="Scan your cube" ref={root}>
      <div className="scan-bar">
        <span>{phase === 'intro' ? '' : 'Scan your cube'}</span>
        {redo && phase === 'capture' && <button type="button" className="scan-link" onClick={() => { setRedo(false); setPhase('review') }}>Back to check</button>}
        <button type="button" className="scan-link" onClick={onCancel}>{phase === 'intro' ? 'Cancel' : 'Close'}</button>
      </div>
      {phase === 'intro' && (
        <div className="scan-intro">
          <h2>Scan your cube</h2>
          <p>Show each of the six sides to the camera. Just turn it in front of the camera: each side is saved the moment it is read.</p>
          <ul>
            <li>Use bright, even light. Daylight is best.</li>
            <li>Any order, any way up. Sune works out how they fit together.</li>
            <li>Pictures stay on this device.</li>
          </ul>
          {saved && <button type="button" className="scan-button scan-primary" onClick={() => resume(saved)}>{saved.phase === 'review' ? 'Continue checking your cube' : `Continue, ${Object.keys(saved.shots).length} of 6 sides done`}</button>}
          <button type="button" className={`scan-button${saved ? '' : ' scan-primary'}`} onClick={() => begin('camera')}>{saved ? 'Start a new scan' : 'Start camera'}</button>
          <div className="scan-row">
            <button type="button" className="scan-button" onClick={() => begin('photo')}>Use photos</button>
            <button type="button" className="scan-button" onClick={newByHand}>Enter by hand</button>
          </div>
        </div>
      )}
      {phase === 'capture' && (
        <Capture source={source} shots={shots} target={target} redo={redo} onTarget={setTarget} onShot={keep} onSource={setSource} onManual={byHand} say={say} />
      )}
      {phase === 'review' && (
        <Review {...draft} byHand={FACES.some((f) => !shots[f])}
          onChange={(state, touched) => {
            setEdited(true)
            setDraft((d) => ({ state, turned: [], ambiguous: false, confidence: d.confidence.map((c, i) => (touched.includes(i) ? 1 : c)) }))
          }}
          onRetake={(f) => { setTarget(f); setRedo(true); setPhase('capture') }}
          onUse={() => finish(draft.state)} />
      )}
      <p className="scan-sr" aria-live="polite">{spoken}</p>
    </section>
  )
}

const fillCentres = (s: Facelets): Facelets => [...s].map((c, i) => (i % 9 === 4 ? FACES[Math.floor(i / 9)] : c)).join('')
