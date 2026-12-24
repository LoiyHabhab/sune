/**
 * Hears four words in a stream of sound, on the device: next, back, repeat and stop. A small causal network
 * (about 78,000 numbers) reads 50 slices of sound a second. How it was made: docs/ARCHITECTURE.md.
 */
export const RATE = 16000
export type Spoken = 'next' | 'back' | 'repeat' | 'stop'
export const SPOKEN: Spoken[] = ['next', 'back', 'repeat', 'stop']

const WINDOW = 400, HOP = 160, FFT = 512, BINS = 257, MELS = 40, CH = 96, TAPS = 5
const DILATIONS = [1, 1, 2, 2, 4, 4]

const hann = Float32Array.from({ length: WINDOW }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WINDOW))
const cos = Float64Array.from({ length: FFT / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / FFT)), sin = Float64Array.from({ length: FFT / 2 }, (_, i) => Math.sin((2 * Math.PI * i) / FFT))
const reversed = Uint16Array.from({ length: FFT }, (_, i) => { let r = 0; for (let b = 0; b < 9; b++) r |= ((i >> b) & 1) << (8 - b); return r })
const bank = (() => {
  const mel = (f: number) => 2595 * Math.log10(1 + f / 700), hz = (m: number) => 700 * (10 ** (m / 2595) - 1)
  const lo = mel(60), hi = mel(7600), edge = Array.from({ length: MELS + 2 }, (_, i) => hz(lo + ((hi - lo) * i) / (MELS + 1)))
  return Array.from({ length: MELS }, (_, m) => {
    const w = Float32Array.from({ length: BINS }, (_, k) => { const f = (k * RATE) / FFT; return Math.max(0, Math.min((f - edge[m]) / (edge[m + 1] - edge[m]), (edge[m + 2] - f) / (edge[m + 2] - edge[m + 1]))) })
    const from = w.findIndex((v) => v > 0), to = w.findLastIndex((v) => v > 0)
    return { from, w: w.slice(from, to + 1) }
  })
})()

const re = new Float64Array(FFT), im = new Float64Array(FFT), power = new Float64Array(BINS)
/** Loudness in 40 bands of pitch for one 25 ms window. */
export function bands(x: Float32Array, at: number, out: Float32Array) {
  im.fill(0)
  for (let i = 0; i < FFT; i++) { const j = reversed[i]; re[i] = j < WINDOW ? x[at + j] * hann[j] : 0 }
  for (let size = 2; size <= FFT; size *= 2) {
    const half = size / 2, hop = FFT / size
    for (let i = 0; i < FFT; i += size) for (let j = 0; j < half; j++) {
      const a = i + j, b = a + half, c = cos[j * hop], s = sin[j * hop], r = re[b] * c + im[b] * s, q = im[b] * c - re[b] * s
      re[b] = re[a] - r; im[b] = im[a] - q; re[a] += r; im[a] += q
    }
  }
  for (let k = 0; k < BINS; k++) power[k] = re[k] * re[k] + im[k] * im[k]
  for (let m = 0; m < MELS; m++) { const { from, w } = bank[m]; let e = 0; for (let k = 0; k < w.length; k++) e += power[from + k] * w[k]; out[m] = Math.log(e + 1e-6) / 4 }
}

/** The file holds each table as its largest value, then whole numbers. */
export function readModel(file: ArrayBuffer) {
  const view = new DataView(file)
  let at = 0
  const table = (n: number) => {
    const scale = view.getFloat32(at, true) / 32767, t = new Float32Array(n)
    at += 4
    for (let i = 0; i < n; i++, at += 2) t[i] = view.getInt16(at, true) * scale
    return t
  }
  const classes = view.getUint32(0, true)
  at = 4
  const model = { classes, first: table(TAPS * MELS * CH), firstBias: table(CH), blocks: DILATIONS.map((dilation) => ({ dilation, taps: table(TAPS * CH), tapsBias: table(CH), mix: table(CH * CH), mixBias: table(CH) })), last: table(CH * classes), lastBias: table(classes) }
  if (at !== file.byteLength) throw new Error('The listening file is damaged')
  return model
}
export type Model = ReturnType<typeof readModel>

/** Feeds sound in, chances per word out: one set for every 20 ms. */
export function createNet(model: Model, onChances: (p: Float32Array) => void) {
  let sound = new Float32Array(0), slice = 0
  const recent = Array.from({ length: TAPS }, () => new Float32Array(MELS))
  // What the padding of the first windows means to the network: nothing at all.
  recent.forEach((r) => r.fill(-1.5))
  const past = model.blocks.map((b) => ({ at: 0, rows: Array.from({ length: (TAPS - 1) * b.dilation + 1 }, () => new Float32Array(CH)) }))
  const chances = new Float32Array(model.classes)

  const think = () => {
    let x = Float32Array.from(model.firstBias)
    for (let t = 0; t < TAPS; t++) for (let m = 0; m < MELS; m++) {
      const v = recent[t][m] + 1.5, o = (t * MELS + m) * CH
      for (let c = 0; c < CH; c++) x[c] += v * model.first[o + c]
    }
    for (let c = 0; c < CH; c++) if (x[c] < 0) x[c] = 0
    model.blocks.forEach((b, i) => {
      const { rows } = past[i], n = rows.length, now = past[i].at
      rows[now].set(x); past[i].at = (now + 1) % n
      const y = Float32Array.from(b.mixBias)
      for (let c = 0; c < CH; c++) {
        let v = b.tapsBias[c]
        for (let t = 0; t < TAPS; t++) v += rows[(now - (TAPS - 1 - t) * b.dilation + n) % n][c] * b.taps[t * CH + c]
        if (v > 0) { const o = c * CH; for (let d = 0; d < CH; d++) y[d] += v * b.mix[o + d] }
      }
      const z = new Float32Array(CH)
      for (let c = 0; c < CH; c++) z[c] = Math.max(0, x[c] + y[c])
      x = z
    })
    let top = -Infinity, sum = 0
    for (let k = 0; k < model.classes; k++) { let v = model.lastBias[k]; for (let c = 0; c < CH; c++) v += x[c] * model.last[c * model.classes + k]; chances[k] = v; if (v > top) top = v }
    for (let k = 0; k < model.classes; k++) sum += chances[k] = Math.exp(chances[k] - top)
    for (let k = 0; k < model.classes; k++) chances[k] /= sum
    onChances(chances)
  }

  return (more: Float32Array) => {
    const all = new Float32Array(sound.length + more.length)
    all.set(sound); all.set(more, sound.length)
    let at = 0
    for (; at + WINDOW <= all.length; at += HOP) {
      const row = recent.shift()!
      bands(all, at, row)
      recent.push(row)
      if (slice++ % 2 === 0) think()
    }
    sound = all.slice(at)
  }
}

/** How sure to be of each word. A missed "next" is worse than an extra one; a false "stop" ends everything. */
const SURE = [0.6, 0.65, 0.65, 0.85]

/** Turns chances into words: each spoken word once, and ready for the same word again as soon as it has ended. */
export function createPicker(onWord: (w: Spoken) => void) {
  const last = new Float32Array(SPOKEN.length)
  let armed = true, calm = 0, since = 99
  return (p: Float32Array) => {
    let best = 0, top = -1
    for (let k = 0; k < SPOKEN.length; k++) { const v = (p[k + 1] + last[k]) / 2; last[k] = p[k + 1]; if (v > top) { top = v; best = k } }
    since++
    if (armed) { if (top > SURE[best] && since > 8) { armed = false; calm = since = 0; onWord(SPOKEN[best]) } }
    else { calm = top < 0.35 ? calm + 1 : 0; if (calm >= 2) armed = true }
  }
}

/** Microphones run at 44,100 or 48,000 samples a second. Brings any rate down to 16,000 without folding high sounds in. */
export function createResampler(from: number) {
  if (from === RATE) return (x: Float32Array) => x
  const ratio = from / RATE, reach = Math.ceil(12 * Math.max(1, ratio)), cut = Math.min(1, 1 / ratio) * 0.94
  // A table of the filter at 32 positions between samples.
  const FINE = 32, tables = Array.from({ length: FINE + 1 }, (_, f) => {
    const t = Float32Array.from({ length: reach * 2 }, (_, i) => { const d = i - reach + 1 - f / FINE, a = Math.PI * d * cut; return (Math.abs(a) < 1e-9 ? 1 : Math.sin(a) / a) * (0.5 + 0.5 * Math.cos((Math.PI * d) / (reach + 1))) })
    const sum = t.reduce((a, b) => a + b, 0)
    return t.map((v) => v / sum)
  })
  let kept: Float32Array = new Float32Array(reach * 2), pos = reach
  return (x: Float32Array) => {
    const all = new Float32Array(kept.length + x.length)
    all.set(kept); all.set(x, kept.length)
    const out: number[] = []
    while (Math.floor(pos) + reach < all.length) {
      const i = Math.floor(pos), t = tables[Math.round((pos - i) * FINE)]
      let v = 0
      for (let k = 0; k < t.length; k++) v += t[k] * all[i - reach + 1 + k]
      out.push(v); pos += ratio
    }
    const drop = Math.max(0, Math.floor(pos) - reach)
    kept = all.slice(drop); pos -= drop
    return Float32Array.from(out)
  }
}
