import { useCallback, useEffect, useRef, useState } from 'react'

export type CameraError = 'insecure' | 'unsupported' | 'denied' | 'none' | 'busy' | 'failed'
type Wish = { facing: 'environment' | 'user'; deviceId?: string; attempt: number }

const reasonOf = (e: unknown): CameraError => {
  const name = e instanceof DOMException ? e.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'none'
  if (name === 'NotReadableError' || name === 'AbortError') return 'busy'
  return 'failed'
}

/** Owns the video stream: starts when `active`, stops every track on the way out. */
export function useCamera(active: boolean) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const trackRef = useRef<MediaStreamTrack | null>(null)
  const [wish, setWish] = useState<Wish>({ facing: 'environment', attempt: 0 })
  const [status, setStatus] = useState<'off' | 'starting' | 'ready' | 'error'>('off')
  const [error, setError] = useState<CameraError | null>(null)
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [front, setFront] = useState(false)
  const [torch, setTorch] = useState<{ supported: boolean; on: boolean }>({ supported: false, on: false })

  useEffect(() => {
    if (!active) { setStatus('off'); return }
    let gone = false, stream: MediaStream | null = null
    const fail = (e: CameraError) => { if (!gone) { setError(e); setStatus('error') } }
    const wake = () => { if (!document.hidden) videoRef.current?.play().catch(() => {}) }
    const start = async () => {
      setStatus('starting'); setError(null); setTorch({ supported: false, on: false })
      if (!window.isSecureContext) return fail('insecure')
      if (!navigator.mediaDevices?.getUserMedia) return fail('unsupported')
      try {
        const got = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, ...(wish.deviceId ? { deviceId: { exact: wish.deviceId } } : { facingMode: { ideal: wish.facing } }) },
        })
        if (gone) { got.getTracks().forEach((t) => t.stop()); return }
        stream = got
        const track = got.getVideoTracks()[0]
        trackRef.current = track
        track.addEventListener('ended', () => fail('busy'))
        const facing = track.getSettings().facingMode
        // Laptops often report no facing mode; their camera looks at the person, so show it like a mirror.
        setFront(facing ? facing === 'user' : wish.facing === 'user' || !matchMedia('(pointer: coarse)').matches)
        const caps = (track.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { torch?: boolean }
        setTorch({ supported: !!caps.torch, on: false })
        const video = videoRef.current
        if (video) { video.srcObject = got; await video.play() }
        if (gone) return
        setStatus('ready')
        const all = await navigator.mediaDevices.enumerateDevices()
        if (!gone) setDevices(all.filter((d) => d.kind === 'videoinput'))
      } catch (e) {
        // play() rejects when the element is replaced mid-start; the next start takes over.
        if (!gone) fail(reasonOf(e))
      }
    }
    void start()
    document.addEventListener('visibilitychange', wake)
    return () => {
      gone = true
      document.removeEventListener('visibilitychange', wake)
      stream?.getTracks().forEach((t) => t.stop())
      trackRef.current = null
    }
  }, [active, wish])

  const switchCamera = useCallback(() => {
    const now = trackRef.current?.getSettings()
    setWish((w) => {
      if (now?.facingMode) return { facing: now.facingMode === 'user' ? 'environment' : 'user', attempt: w.attempt + 1 }
      const at = devices.findIndex((d) => d.deviceId === now?.deviceId)
      return { ...w, deviceId: devices[(at + 1) % devices.length]?.deviceId, attempt: w.attempt + 1 }
    })
  }, [devices])

  const toggleTorch = useCallback(async () => {
    const on = !torch.on
    try {
      await trackRef.current?.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] })
      setTorch({ supported: true, on })
    } catch { setTorch({ supported: false, on: false }) }
  }, [torch.on])

  const retry = useCallback(() => setWish((w) => ({ ...w, attempt: w.attempt + 1 })), [])
  return { videoRef, status, error, front, torch, toggleTorch, canSwitch: devices.length > 1, switchCamera, retry }
}
