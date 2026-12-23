import { useCallback, useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent, type PointerEvent, type RefObject } from 'react'
import { FACES, type Face } from '../core/cube'
import { COLOR_INFO, roughColor, type RGB } from './color'
import { ROI_SCALE, ROI_SIZE, AgreementTracker, detectFace, locateFace, sampleQuad, squareQuad, type FaceReading, type Quad } from './detect'
import { STEPS, inNeutralLight, knownCentres, placeWords, labelsOf, recogniseFace, sameLabels, sameSide, type Shots } from './guide'
import { useCamera, type CameraError } from './useCamera'

/** Guide square as a share of the stage's shorter side. The searched region around it must still fit. */
const GUIDE = 0.72
const GUIDE_PX = ROI_SIZE / ROI_SCALE
const CENTRED: Quad = squareQuad(ROI_SIZE / 2, ROI_SIZE / 2, GUIDE_PX)
const FRAME_MS = 30

export type Source = 'camera' | 'photo'
export interface CaptureProps {
  source: Source
  shots: Shots
  target: Face
  /** Set when one face is being redone from the review. */
  redo: boolean
  onTarget: (f: Face) => void
  onShot: (f: Face, colors: RGB[]) => void
  onSource: (s: Source) => void
  onManual: () => void
  say: (text: string) => void
}

type Grab = () => ImageData | null
const newPad = () => {
  const pad = document.createElement('canvas')
  pad.width = pad.height = ROI_SIZE
  return pad.getContext('2d', { willReadFrequently: true })!
}

export function Swatch({ face }: { face: Face }) {
  return <span className={`scan-swatch scan-c-${face}`} aria-hidden="true">{COLOR_INFO[face].letter}</span>
}

const listOf = (w: string[]) => (w.length < 2 ? w.join('') : `${w.slice(0, -1).join(', ')} and ${w.at(-1)}`)

const spot = (q: Quad, i: number, mirrored: boolean): [number, number] => {
  const u = ((i % 3) + 0.5) / 3, v = (Math.floor(i / 3) + 0.5) / 3
  const mix = (k: number) => (1 - v) * ((1 - u) * q[k] + u * q[k + 2]) + v * ((1 - u) * q[k + 6] + u * q[k + 4])
  const x = toGuide(mix(0)), y = toGuide(mix(1))
  return [mirrored ? 102 - x : x, y]
}
const sidesLeft = (shots: Shots) => {
  const left = STEPS.filter((x) => !shots[x.face]).map((x) => COLOR_INFO[x.face].name)
  return left.length > 3 ? 'Show a new side' : `Now ${left.join(' or ')}`
}
/** Search-region pixels to the overlay's units, where the guide spans 1 to 101. */
const toGuide = (px: number) => ((px - ROI_SIZE / 2) / GUIDE_PX + 0.5) * 100 + 1

/** Guide, colours read off each tile where it was found, which colour goes on top, hold-still progress. */
function Overlay({ colors, quad, shots, target, progress = 0, mirrored = false, flash = false, align = false }: {
  /** Show the 3x3 grid to line a photo up with. Live, the cube is found wherever it is. */
  align?: boolean
  colors: RGB[] | null; quad: Quad; shots: Shots; target: Face; progress?: number; mirrored?: boolean; flash?: boolean
}) {
  const lit = inNeutralLight(shots, colors ?? []), known = knownCentres(lit.shots)
  const corners = [0, 2, 4, 6].map((k) => { const x = toGuide(quad[k]); return `${mirrored ? 102 - x : x},${toGuide(quad[k + 1])}` }).join(' ')
  return (
    <div className={`scan-guide${align ? '' : ' scan-live'}${flash ? ' scan-flash' : ''}`} style={{ width: `${GUIDE * 100}%` }}>
      <svg viewBox="0 0 102 102" aria-hidden="true">
        {align && <g className={`scan-grid${colors ? ' scan-faint' : ''}`}>
          {[0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => <rect key={`${r}${c}`} x={1 + c * 33.33 + 1.4} y={1 + r * 33.33 + 1.4} width="30.5" height="30.5" rx="4" />))}
        </g>}
        <rect className="scan-ring" x="1" y="1" width="100" height="100" rx="6" pathLength="1" style={{ strokeDashoffset: 1 - progress, opacity: progress > 0 ? 1 : 0 }} />
        {colors ? <polygon className="scan-lock" points={corners} /> : align && <circle cx="51" cy="51" r="6" className={`scan-aim scan-c-${target}`} />}
        {colors?.map((_, i) => {
          const f = roughColor(lit.view[i], known).face, [x, y] = spot(quad, i, mirrored)
          return (
            <g key={i} className={`scan-chip scan-c-${f}`} style={{ transform: `translate(${x}px, ${y}px)` }}>
              <circle r="6.4" /><text y="2.5">{COLOR_INFO[f].letter}</text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

const CAMERA_ERRORS: Record<CameraError, [string, string]> = {
  insecure: ['The camera needs a secure page', 'Browsers only allow the camera on an https address. Open the site over https, or use photos.'],
  unsupported: ['This browser has no camera access', 'If you opened this from inside another app, open it in Safari or Chrome instead. Photos work here too.'],
  denied: ['Camera access is blocked', 'Allow the camera for this site in your browser settings, then try again. Pictures stay on this device.'],
  none: ['No camera found', 'Connect a camera and try again, or carry on with photos.'],
  busy: ['The camera is in use', 'Close other apps or tabs that use the camera, then try again.'],
  failed: ['The camera did not start', 'Try again, or carry on with photos.'],
}

export function Capture(p: CaptureProps) {
  const { source, shots, target, redo } = p
  const at = STEPS.findIndex((s) => s.face === target), step = STEPS[at]
  const cam = useCamera(source === 'camera')
  const mirrored = source === 'camera' && cam.front
  const left = STEPS.filter((x) => !shots[x.face]).map((x) => COLOR_INFO[x.face].name)
  const again = redo || !!shots[target]
  const title = again ? `Show the ${COLOR_INFO[target].name} side` : left.length === 6 ? 'Show any side' : left.length === 1 ? `Last one: ${left[0]}` : 'Turn to a new side'
  const lit = inNeutralLight(shots).shots, known = knownCentres(lit)
  const how = redo ? placeWords(step) : again ? 'Any way up is fine.' : left.length === 6
    ? 'Any order, any way up. Easiest: go round the four sides, then the top and the bottom.'
    : left.length === 1 ? 'Any way up is fine.' : `Any way up. Still to scan: ${listOf(left)}.`
  return (
    <>
      <div className="scan-step">
        <p className="scan-count">{redo ? 'Retake' : `Side ${Math.min(6, FACES.filter((f) => shots[f]).length + 1)} of 6`}</p>
        <h2 tabIndex={-1} data-scan-focus>{source === 'photo' ? `Show the ${COLOR_INFO[target].name} side` : title}</h2>
        <p>{how}</p>
      </div>
      <div className="scan-shots" role="group" aria-label="Sides">
        {STEPS.map((s) => {
          const done = lit[s.face], name = COLOR_INFO[s.face].name
          return (
            <button key={s.face} type="button" className="scan-shot" aria-current={(source === 'photo' || again) && s.face === target ? 'step' : undefined} data-done={done ? '' : undefined} onClick={() => p.onTarget(s.face)}
              aria-label={done ? `Retake ${name} side` : `Go to ${name} side`}>
              {Array.from({ length: 9 }, (_, i) => <i key={i} className={done ? `scan-c-${i === 4 ? s.face : roughColor(done[i], known).face}` : i === 4 ? `scan-c-${s.face}` : ''} />)}
            </button>
          )
        })}
      </div>
      {source === 'camera' ? <CameraStage {...p} cam={cam} mirrored={mirrored} /> : <PhotoStage key={target} {...p} />}
      {FACES.some((f) => shots[f]) && <p className="scan-fix">Something saved wrong? Tap that side to scan it again.</p>}
      {!(source === 'camera' && cam.status === 'error') && <div className="scan-alt">
        <button type="button" className="scan-link" onClick={() => p.onSource(source === 'camera' ? 'photo' : 'camera')}>{source === 'camera' ? 'Use photos' : 'Use live camera'}</button>
        <button type="button" className="scan-link" onClick={p.onManual}>Enter by hand</button>
      </div>}
    </>
  )
}

function CameraStage({ shots, target, onShot, onSource, onManual, say, cam, mirrored, redo }: CaptureProps & { cam: ReturnType<typeof useCamera>; mirrored: boolean }) {
  const stage = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<{ reading: FaceReading | null; progress: number; hint: string }>({ reading: null, progress: 0, hint: '' })
  const [flash, setFlash] = useState(false)
  const grab = useVideoGrab(cam.videoRef, stage)
  const latest = useRef({ shots, target, onShot, redo })
  useEffect(() => { latest.current = { shots, target, onShot, redo } })

  const take = useCallback((face: Face, colors: RGB[]) => {
    setFlash(true); setTimeout(() => setFlash(false), 140)
    navigator.vibrate?.(25)
    latest.current.onShot(face, colors)
  }, [])

  useEffect(() => {
    if (cam.status !== 'ready') return
    const tracker = new AgreementTracker()
    const finder = new Worker(new URL('./detect.worker.ts', import.meta.url), { type: 'module' })
    let frame = 0, last = 0, sent = 0, gotUntil = 0, got: Face | null = null, seenAt = performance.now(), quad: Quad | undefined, before = latest.current.target
    const handle = (r: FaceReading, now: number) => {
      const { shots: have, target: want, redo: again } = latest.current
      if (want !== before) { before = want; tracker.reset() }
      quad = r.found ? r.quad : undefined
      let hint = again ? `Show the ${COLOR_INFO[want].name} side` : sidesLeft(have), progress = 0
      if (!r.found) {
        tracker.push(r, '', now)
        // A dark table is no problem; only speak up when nothing has been found for a while.
        if (now - seenAt > 6000) hint = r.brightness < 45 ? 'Cannot find the cube. More light may help.' : 'Cannot find the cube. Hold one side flat to the camera.'
      } else {
        seenAt = now
        const lit = inNeutralLight(have, r.colors), known = knownCentres(lit.shots)
        let seen = recogniseFace(lit.view[4], want, lit.shots)
        // Red still in view must not pass for orange, nor white for yellow.
        const twin = want !== seen.face || seen.repeat ? undefined : FACES.find((f) => f !== want && lit.shots[f] && sameSide(lit.view, lit.shots[f]!))
        if (twin) seen = { face: twin, repeat: true, sure: true }
        const labels = labelsOf(lit.view, known)
        if (r.size < 0.38) { hint = 'Move a little closer'; tracker.reset() }
        else if (!seen.sure) { hint = `Centre colour unclear. Add light, or press the button if this is ${COLOR_INFO[want].name}.`; tracker.reset() }
        else if (again && seen.face !== want) { hint = `That is ${COLOR_INFO[seen.face].name}. Show ${COLOR_INFO[want].name}.`; tracker.reset() }
        else if (seen.repeat) {
          hint = `Already have ${COLOR_INFO[seen.face].name}. ${sidesLeft(have)}`
          // A longer, cleaner look that disagrees with what was saved wins.
          const kept = lit.shots[seen.face]!
          if (!r.clean || sameLabels(labels, labelsOf(kept, known))) tracker.reset()
          else { const s = tracker.push(r, labels, now, 3); if (s.colors) latest.current.onShot(seen.face, s.colors) }
        } else {
          const s = tracker.push(r, labels, now)
          hint = 'Reading'; progress = s.progress
          if (s.colors) { got = seen.face; gotUntil = now + 900; progress = 0; take(seen.face, s.colors) }
        }
      }
      if (got && now < gotUntil) hint = `Got ${COLOR_INFO[got].name}`
      setView({ reading: r.found ? r : null, progress, hint })
    }
    let broken = false
    finder.onmessage = (e: MessageEvent<FaceReading>) => { sent = 0; handle(e.data, performance.now()) }
    finder.onerror = () => { broken = true; sent = 0 }
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop)
      if (sent || now - last < (broken ? 90 : FRAME_MS)) return
      const img = grab()
      if (!img) return
      last = now
      if (broken) { handle(detectFace(img, undefined, quad), now); return }
      sent = now
      finder.postMessage({ img: { data: img.data, width: img.width, height: img.height }, last: quad }, [img.data.buffer])
    }
    frame = requestAnimationFrame(loop)
    return () => { cancelAnimationFrame(frame); finder.terminate() }
  }, [cam.status, grab, take])

  // Spoken hints wait until they settle, so a screen reader is not flooded.
  useEffect(() => {
    if (!view.hint) return
    const t = setTimeout(() => say(view.hint), 1200)
    return () => clearTimeout(t)
  }, [view.hint, say])

  const shoot = () => {
    const img = grab()
    if (!img) return
    const r = detectFace(img)
    const colors = r.found ? r.colors : sampleQuad(img, CENTRED)
    const lit = inNeutralLight(shots, colors), seen = recogniseFace(lit.view[4], target, lit.shots)
    take(seen.repeat || redo || !seen.sure ? target : seen.face, colors)
  }

  if (cam.status === 'error') {
    const [title, text] = CAMERA_ERRORS[cam.error!]
    return (
      <div className="scan-problem" role="alert">
        <h3>{title}</h3><p>{text}</p>
        <button type="button" className="scan-button scan-primary" onClick={() => onSource('photo')}>Use photos</button>
        <button type="button" className="scan-button" onClick={cam.retry}>Try again</button>
        <button type="button" className="scan-button" onClick={onManual}>Enter by hand</button>
      </div>
    )
  }
  const ready = cam.status === 'ready'
  return (
    <>
      <div className="scan-stage" ref={stage}>
        <video ref={cam.videoRef} className={mirrored ? 'scan-mirror' : ''} playsInline muted autoPlay aria-label="Camera picture" />
        <Overlay colors={view.reading?.colors ?? null} quad={view.reading?.quad ?? CENTRED} shots={shots} target={target} progress={view.progress} mirrored={mirrored} flash={flash} />
        <span className="scan-hint">{ready ? view.hint : 'Starting the camera'}</span>
      </div>
      <div className="scan-controls">
        {cam.canSwitch ? <button type="button" className="scan-button" onClick={cam.switchCamera}>Switch camera</button> : <span />}
        <button type="button" className="scan-shutter" onClick={shoot} disabled={!ready} aria-label={`Capture ${COLOR_INFO[target].name} side now`}><i /></button>
        {cam.torch.supported ? <button type="button" className="scan-button" aria-pressed={cam.torch.on} onClick={cam.toggleTorch}>Light {cam.torch.on ? 'off' : 'on'}</button> : <span />}
      </div>
    </>
  )
}

/** Reads the part of the video behind the guide. Always from the raw frame, so a mirrored preview changes nothing. */
function useVideoGrab(video: RefObject<HTMLVideoElement | null>, stage: RefObject<HTMLDivElement | null>): Grab {
  const pad = useRef<CanvasRenderingContext2D | null>(null)
  return useCallback(() => {
    const v = video.current, box = stage.current
    if (!v || !box || v.readyState < 2 || !v.videoWidth) return null
    const ctx = (pad.current ??= newPad())
    // object-fit: cover, centred
    const { clientWidth: w, clientHeight: h } = box
    const scale = Math.max(w / v.videoWidth, h / v.videoHeight)
    const side = (Math.min(w, h) * GUIDE * ROI_SCALE) / scale
    ctx.drawImage(v, (v.videoWidth - side) / 2, (v.videoHeight - side) / 2, side, side, 0, 0, ROI_SIZE, ROI_SIZE)
    return ctx.getImageData(0, 0, ROI_SIZE, ROI_SIZE)
  }, [video, stage])
}

interface Fit { cx: number; cy: number; side: number }

function PhotoStage({ shots, target, onShot, say }: CaptureProps) {
  const [photo, setPhoto] = useState<HTMLCanvasElement | null>(null)
  const [fit, setFit] = useState<Fit>({ cx: 0, cy: 0, side: 1 })
  const [read, setRead] = useState<{ colors: RGB[]; quad: Quad } | null>(null)
  const [message, setMessage] = useState('')
  const [width, setWidth] = useState(0)
  const stage = useRef<HTMLDivElement>(null), shown = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ id: number; x: number; y: number } | null>(null)
  const name = COLOR_INFO[target].name

  const load = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const url = URL.createObjectURL(file)
    try {
      const img = new Image()
      img.src = url
      await img.decode()
      const k = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight))
      const draw = (scale: number) => {
        const c = document.createElement('canvas')
        c.width = Math.max(1, Math.round(img.naturalWidth * scale)); c.height = Math.max(1, Math.round(img.naturalHeight * scale))
        const ctx = c.getContext('2d', { willReadFrequently: true })!
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(img, 0, 0, c.width, c.height)
        return { c, ctx }
      }
      const { c } = draw(k), down = Math.min(1, 200 / Math.max(img.naturalWidth, img.naturalHeight))
      const small = draw(down), r = locateFace(small.ctx.getImageData(0, 0, small.c.width, small.c.height))
      const up = c.width / small.c.width, q = r.quad, short = Math.min(c.width, c.height)
      setFit(r.found
        ? { cx: ((q[0] + q[2] + q[4] + q[6]) / 4) * up, cy: ((q[1] + q[3] + q[5] + q[7]) / 4) * up, side: r.size * short }
        : { cx: c.width / 2, cy: c.height / 2, side: short * 0.7 })
      const text = r.found ? 'Cube found. Check that the grid lines up.' : 'No cube found on its own. Drag and zoom until the grid lines up.'
      setMessage(text); say(text)
      setPhoto(c)
    } catch {
      setMessage('That file could not be opened as a picture. Try a JPEG or PNG.')
    } finally { URL.revokeObjectURL(url) }
  }

  useEffect(() => {
    const box = stage.current
    if (!box) return
    const watch = new ResizeObserver(() => setWidth(box.clientWidth))
    watch.observe(box)
    return () => watch.disconnect()
  }, [photo])

  useEffect(() => {
    const c = shown.current
    if (!photo || !c || !width) return
    const dpr = Math.min(2, devicePixelRatio || 1), px = Math.round(width * dpr), k = (px * GUIDE) / fit.side
    c.width = c.height = px
    c.getContext('2d')!.drawImage(photo, px / 2 - fit.cx * k, px / 2 - fit.cy * k, photo.width * k, photo.height * k)
    const pad = newPad(), z = GUIDE_PX / fit.side
    pad.imageSmoothingQuality = 'high'
    pad.drawImage(photo, ROI_SIZE / 2 - fit.cx * z, ROI_SIZE / 2 - fit.cy * z, photo.width * z, photo.height * z)
    const img = pad.getImageData(0, 0, ROI_SIZE, ROI_SIZE), r = detectFace(img)
    setRead(r.found ? r : { colors: sampleQuad(img, CENTRED), quad: CENTRED })
  }, [photo, fit, width])

  const pan = (dx: number, dy: number) => photo && setFit((f) => {
    const k = f.side / (width * GUIDE)
    return { ...f, cx: Math.min(photo.width, Math.max(0, f.cx - dx * k)), cy: Math.min(photo.height, Math.max(0, f.cy - dy * k)) }
  })
  const move = (e: PointerEvent) => {
    const d = drag.current
    if (d?.id !== e.pointerId) return
    pan(e.clientX - d.x, e.clientY - d.y)
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
  }
  const keys = (e: KeyboardEvent) => {
    const d = { ArrowLeft: [-4, 0], ArrowRight: [4, 0], ArrowUp: [0, -4], ArrowDown: [0, 4] }[e.key]
    if (d) { e.preventDefault(); pan(d[0], d[1]) }
  }
  const pick = (label: string, primary: boolean, camera: boolean) => (
    <label className={`scan-button${primary ? ' scan-primary' : ''}`}>
      {label}<input type="file" accept="image/*" capture={camera ? 'environment' : undefined} onChange={load} />
    </label>
  )

  if (!photo) return (
    <div className="scan-problem">
      <h3>Photo of the {name} side</h3>
      <p>Fill most of the picture with that one side, square on, in even light.</p>
      {pick('Take a photo', true, true)}
      {pick('Choose a photo', false, false)}
      {message && <p role="alert">{message}</p>}
    </div>
  )
  const short = Math.min(photo.width, photo.height)
  return (
    <>
      <div className="scan-stage scan-drag" ref={stage} tabIndex={0} role="group" aria-label="Photo. Drag, or use the arrow keys, to line it up with the grid."
        onKeyDown={keys} onPointerDown={(e) => { drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId) }}
        onPointerMove={move} onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}>
        <canvas ref={shown} />
        <Overlay colors={read?.colors ?? null} quad={read?.quad ?? CENTRED} shots={shots} target={target} align />
        <span className="scan-hint">{message}</span>
      </div>
      <label className="scan-zoom">Zoom
        <input type="range" min="0" max="100" value={Math.round((100 * Math.log(short / fit.side)) / Math.log(6))}
          onChange={(e) => { const side = short / 6 ** (Number(e.target.value) / 100); setFit((f) => ({ ...f, side })) }} />
      </label>
      <div className="scan-row">
        {pick('Another photo', false, false)}
        <button type="button" className="scan-button scan-primary" disabled={!read} onClick={() => read && onShot(target, read.colors)}>Use this photo</button>
      </div>
    </>
  )
}
