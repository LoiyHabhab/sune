import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createNet, createPicker, createResampler, readModel, type Spoken } from '../src/listen/spot'

const file = (path: string) => new Uint8Array(readFileSync(new URL(path, import.meta.url))).buffer
const model = readModel(file('../src/listen/words.bin'))
const clip = (name: string) => Float32Array.from(new Int16Array(file(`sound/${name}.wav`).slice(44)), (v) => v / 32768)
/** The clip as a phone would record it at another rate. */
const at = (x: Float32Array, rate: number) => { const n = Math.floor((x.length * rate) / 16000) - 4, out = new Float32Array(n); for (let i = 0; i < n; i++) { const p = (i * 16000) / rate, k = Math.floor(p); out[i] = x[k] + (x[k + 1] - x[k]) * (p - k) } return out }
const hear = (x: Float32Array, rate = 16000) => {
  const got: Spoken[] = [], net = createNet(model, createPicker((w) => got.push(w))), resample = createResampler(rate)
  for (let i = 0; i < x.length; i += 1024) net(resample(x.slice(i, i + 1024)))
  return got.join(' ')
}

describe('listening for words', () => {
  it('counts every "next" in a quick row', () => expect(hear(clip('quick'))).toBe('next next next next next next'))
  it('tells the four words apart, and hears "repeat" twice', () => expect(hear(clip('words'))).toBe('next back repeat repeat next stop'))
  it('hears the same at the rates phones record in', () => { for (const rate of [44100, 48000]) expect(hear(at(clip('words'), rate), rate), String(rate)).toBe('next back repeat repeat next stop') })
  it('ignores talk, silence and knocks', () => {
    expect(hear(clip('talk'))).toBe(''); expect(hear(new Float32Array(48000))).toBe('')
    let seed = 1
    const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1 }
    expect(hear(Float32Array.from({ length: 80000 }, (_, i) => noise() * 0.6 * Math.exp(-(i % 5600) / 120)))).toBe('')
  })
  it('refuses a damaged file', () => expect(() => readModel(file('../src/listen/words.bin').slice(0, 5000))).toThrow())
})
