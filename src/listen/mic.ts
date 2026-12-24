import wordsUrl from './words.bin?url'
import { createNet, createPicker, createResampler, readModel, type Model, type Spoken } from './spot'

/** Runs beside the page: gathers sound into pieces of about 20 ms and hands them over. */
const COLLECT = `registerProcessor('collect', class extends AudioWorkletProcessor {
  constructor() { super(); this.piece = new Float32Array(1024); this.n = 0 }
  process([input]) {
    const x = input[0]
    if (x) for (let i = 0; i < x.length; i++) { this.piece[this.n++] = x[i]; if (this.n === this.piece.length) { this.port.postMessage(this.piece, [this.piece.buffer]); this.piece = new Float32Array(1024); this.n = 0 } }
    return true
  }
})`

let loaded: Promise<Model> | undefined
const load = () => (loaded ??= fetch(wordsUrl).then((r) => { if (!r.ok) throw new Error('missing'); return r.arrayBuffer() }).then(readModel).catch((e) => { loaded = undefined; throw e }))

export interface EarEvents { open(): void; word(w: Spoken): void; level(loud: number): void; fail(why: 'blocked' | 'unavailable'): void }
export interface OpenEar { close(): void; refresh(): void }
export const canListen = () => typeof AudioWorkletNode === 'function' && !!navigator.mediaDevices?.getUserMedia

/** Phones can take the microphone away without saying so. After this long without any sound data, open it again. */
const SILENT = 2500

/**
 * Opens the microphone once and keeps it open, so no word falls into a gap. Call from a tap. The sound is read on
 * this device and forgotten; none of it is stored or sent.
 */
export function openEar(on: EarEvents, cancelOwnVoice: boolean): OpenEar {
  let live = true, turn = 0, tries = 0, stream: MediaStream | null = null, last = Date.now()
  const context = new AudioContext()
  void context.resume()
  const drop = () => { stream?.getTracks().forEach((t) => { t.onended = null; t.stop() }); stream = null }

  const ready = (async () => {
    const url = URL.createObjectURL(new Blob([COLLECT], { type: 'text/javascript' }))
    try { return (await Promise.all([load(), context.audioWorklet.addModule(url)]))[0] } finally { URL.revokeObjectURL(url) }
  })()
  let node: AudioWorkletNode | null = null, source: MediaStreamAudioSourceNode | null = null

  const open = async () => {
    const mine = ++turn
    last = Date.now() + 5000 // Opening may take a while, and the first time there is a question to answer.
    source?.disconnect(); node?.disconnect(); drop()
    try {
      const got = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: cancelOwnVoice, noiseSuppression: false, autoGainControl: true, channelCount: 1 } })
      if (!live || mine !== turn) return got.getTracks().forEach((t) => t.stop())
      stream = got
      const model = await ready
      if (!live || mine !== turn) return
      got.getAudioTracks()[0].onended = () => { if (mine === turn) void open() }
      const net = createNet(model, createPicker((w) => { if (live && mine === turn) on.word(w) })), resample = createResampler(context.sampleRate)
      node = new AudioWorkletNode(context, 'collect')
      node.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
        if (!live || mine !== turn) return
        last = Date.now(); tries = 0
        let sum = 0
        for (const v of data) sum += v * v
        on.level(Math.sqrt(sum / data.length))
        net(resample(data))
      }
      source = context.createMediaStreamSource(got)
      // Browsers only run what leads to the speakers, so lead there in silence.
      const mute = context.createGain()
      mute.gain.value = 0
      source.connect(node).connect(mute).connect(context.destination)
      if (context.state !== 'running') void context.resume()
      last = Date.now()
      on.open()
    } catch (e) {
      if (!live || mine !== turn) return
      const name = (e as Error).name
      if (name === 'NotAllowedError' || name === 'SecurityError') on.fail('blocked')
      else if (name !== 'NotReadableError' && name !== 'AbortError' || ++tries > 5) on.fail('unavailable')
      else setTimeout(() => { if (live && mine === turn) void open() }, 400)
    }
  }
  const watch = setInterval(() => {
    if (document.hidden) { last = Date.now(); return }
    if (context.state !== 'running') void context.resume()
    if (Date.now() - last > SILENT) void open()
  }, 500)
  void open()

  return {
    /** Coming back to the page: the phone may have closed the microphone meanwhile. */
    refresh() { void context.resume(); if (stream && stream.getAudioTracks()[0]?.readyState !== 'live') void open() },
    close() { live = false; turn++; clearInterval(watch); drop(); ready.catch(() => {}); void context.close().catch(() => {}) },
  }
}
