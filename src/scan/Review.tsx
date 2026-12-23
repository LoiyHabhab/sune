import { useMemo, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { FACES, type Face, type Facelets } from '../core/cube'
import { checkCube } from '../core/pieces'
import { COLOR_INFO, LOW_CONFIDENCE } from './color'
import { orientFaces, turnFaces } from './orient'
import { capital, stepOf } from './guide'

export interface ReviewProps {
  state: Facelets
  confidence: number[]
  /** Faces turned by the scanner to make the pieces fit, and whether another arrangement fits too. */
  turned: Face[]
  ambiguous: boolean
  byHand: boolean
  onChange: (state: Facelets, touched: number[]) => void
  onRetake: (f: Face) => void
  onUse: () => void
}

const PALETTE: readonly Face[] = ['U', 'D', 'F', 'B', 'R', 'L']
const list = (faces: Face[]) => faces.map((f) => COLOR_INFO[f].name).join(', ').replace(/, ([^,]*)$/, ' and $1')
const word = (c: string) => (c === '.' ? 'no colour' : COLOR_INFO[c as Face].name)

export function Review({ state, confidence, turned, ambiguous, byHand, onChange, onRetake, onUse }: ReviewProps) {
  const check = useMemo(() => checkCube(state), [state])
  const bad = useMemo(() => new Set(check.ok || state.includes('.') ? [] : check.stickers), [check, state])
  const blank = [...state].filter((c) => c === '.').length
  const unsure = confidence.map((c, i) => (state[i] !== '.' && i % 9 !== 4 && c < LOW_CONFIDENCE ? i : -1)).filter((i) => i >= 0)
  const [at, setAt] = useState(() => {
    const first = blank ? state.indexOf('.') : check.ok ? unsure[0] ?? 18 : check.stickers.find((i) => i % 9 !== 4) ?? 18
    return Math.max(0, first)
  })
  const face = FACES[Math.floor(at / 9)], base = Math.floor(at / 9) * 9
  // Only offered when it settles the matter: one real cube, reached by turning sides.
  const turnFix = useMemo(() => {
    if (check.ok || blank) return null
    const r = orientFaces(state)
    return r.status === 'unique' ? r.candidates[0] : null
  }, [state, check, blank])

  const paint = (c: Face) => {
    if (at % 9 === 4) return
    const next = state.slice(0, at) + c + state.slice(at + 1)
    onChange(next, [at])
    if (state[at] === '.') {
      const after = next.indexOf('.', at)
      const to = after >= 0 ? after : next.indexOf('.')
      if (to >= 0) setAt(to)
    }
  }
  const keys = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const f = FACES.find((x) => COLOR_INFO[x].letter === e.key.toUpperCase())
    if (f) { e.preventDefault(); paint(f) }
  }
  const pickInNet = (e: MouseEvent<HTMLButtonElement>, f: number) => {
    const box = e.currentTarget.getBoundingClientRect()
    // Keyboard activation has no position: land on the centre.
    const col = e.detail ? Math.min(2, Math.max(0, Math.floor((3 * (e.clientX - box.left)) / box.width))) : 1
    const row = e.detail ? Math.min(2, Math.max(0, Math.floor((3 * (e.clientY - box.top)) / box.height))) : 1
    setAt(f * 9 + row * 3 + col)
  }
  const marks = (i: number) => `scan-c-${state[i] === '.' ? 'none' : state[i]}${bad.has(i) ? ' scan-bad' : unsure.includes(i) ? ' scan-unsure' : ''}${i === at ? ' scan-at' : ''}`

  let title = 'This cube checks out', text = 'Every piece is accounted for.'
  if (blank) { title = `${blank} ${blank === 1 ? 'sticker' : 'stickers'} to go`; text = 'Pick a colour for the marked sticker. The next empty one follows by itself.' }
  else if (!check.ok) { title = 'Something does not add up'; text = check.reason }
  else if (ambiguous) { title = 'Check this against your cube'; text = 'More than one real cube fits what the camera saw. Make sure each side below looks like yours.' }
  else if (turned.length) text = `The ${list(turned)} ${turned.length > 1 ? 'sides were' : 'side was'} turned to make the pieces fit. Compare with your cube.`
  else if (unsure.length) text = `${unsure.length} ${unsure.length === 1 ? 'sticker was' : 'stickers were'} hard to read, marked with a dot. Compare with your cube.`

  return (
    <>
      <div className="scan-step">
        <h2 tabIndex={-1} data-scan-focus>{byHand && blank ? 'Enter your cube' : 'Check the colours'}</h2>
        <p>Hold your cube with white on top and green facing you. Tap a sticker, then its colour.</p>
      </div>
      <div className={`scan-verdict${check.ok ? ' scan-ok' : blank ? '' : ' scan-wrong'}`} role="status" id="scan-verdict">
        <strong>{title}</strong><span>{text}</span>
        {turnFix && (
          <button type="button" className="scan-button" onClick={() => onChange(turnFix.facelets, [])}>
            Turn the {list(FACES.filter((_, f) => turnFix.rotations[f]))} {turnFix.corrections > 1 ? 'sides' : 'side'} to fit
          </button>
        )}
      </div>
      <div className="scan-net" role="group" aria-label="All six sides">
        {FACES.map((f, n) => (
          <button key={f} type="button" className={`scan-net-face scan-net-${f}`} aria-pressed={f === face} onClick={(e) => pickInNet(e, n)}
            aria-label={`${COLOR_INFO[f].name} side${[...bad].some((i) => Math.floor(i / 9) === n) ? ', has a problem' : unsure.some((i) => Math.floor(i / 9) === n) ? ', has unsure stickers' : ''}`}>
            {Array.from({ length: 9 }, (_, i) => <i key={i} className={marks(n * 9 + i)} />)}
          </button>
        ))}
      </div>
      <div className="scan-edit" onKeyDown={keys}>
        <div>
          <p className="scan-edge">{capital(COLOR_INFO[stepOf(face).top].name)} at the top</p>
          <div className="scan-face" role="group" aria-label={`${COLOR_INFO[face].name} side, ${COLOR_INFO[stepOf(face).top].name} at the top`}>
            {Array.from({ length: 9 }, (_, i) => {
              const n = base + i, note = i === 4 ? ', centre, fixed' : bad.has(n) ? ', problem' : unsure.includes(n) ? ', unsure' : ''
              return (
                <button key={i} type="button" className={`scan-tile ${marks(n)}`} aria-pressed={n === at} onClick={() => setAt(n)}
                  aria-label={`Row ${Math.floor(i / 3) + 1}, column ${(i % 3) + 1}: ${word(state[n])}${note}`}>
                  {state[n] === '.' ? '' : COLOR_INFO[state[n] as Face].letter}
                </button>
              )
            })}
          </div>
        </div>
        <div className="scan-tools">
          <p><strong>{capital(COLOR_INFO[face].name)} side</strong>{at % 9 === 4 ? 'Centres never move, so this one is fixed.' : `Row ${Math.floor((at % 9) / 3) + 1}, column ${(at % 3) + 1}: ${word(state[at])}`}</p>
          <button type="button" className="scan-button" onClick={() => onChange(turnFaces(state, FACES.map((f) => (f === face ? 1 : 0))), [])}>Turn side</button>
          <button type="button" className="scan-button" onClick={() => onRetake(face)}>{byHand ? 'Scan side' : 'Retake side'}</button>
        </div>
        <div className="scan-palette" role="group" aria-label="Colour for the marked sticker">
          {PALETTE.map((f) => (
            <button key={f} type="button" className={`scan-tile scan-c-${f}`} disabled={at % 9 === 4} aria-pressed={state[at] === f} aria-label={COLOR_INFO[f].name} onClick={() => paint(f)}>{COLOR_INFO[f].letter}</button>
          ))}
        </div>
      </div>
      <button type="button" className="scan-button scan-primary" disabled={!check.ok} aria-describedby="scan-verdict" onClick={onUse}>Use this cube</button>
    </>
  )
}
