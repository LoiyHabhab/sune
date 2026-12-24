import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createVoice, type Command, type Ear } from '../src/ui/voice'
import type { EarEvents } from '../src/listen/mic'

let ear: EarEvents, opened = 0, closed = 0, speaking = false, said: string[] = [], neverEnds = false, drops = 0
const got: Command[] = [], states: Ear[] = []
let voice: ReturnType<typeof createVoice>
const run = (ms: number) => vi.advanceTimersByTime(ms)

beforeEach(() => {
  vi.useFakeTimers(); opened = closed = drops = 0; speaking = neverEnds = false; said = []; got.length = states.length = 0
  let token = 0
  const synth = {
    get speaking() { return speaking }, cancel() { speaking = false; token++ },
    speak(u: { text: string; onend?: () => void }) {
      if (!u.text.trim()) return
      if (drops-- > 0) return
      said.push(u.text); speaking = true
      const mine = ++token
      setTimeout(() => { if (mine === token) { speaking = false; if (!neverEnds) u.onend?.() } }, 1500)
    },
  }
  vi.stubGlobal('window', { speechSynthesis: synth }); vi.stubGlobal('speechSynthesis', synth)
  vi.stubGlobal('SpeechSynthesisUtterance', class { constructor(public text: string) {} })
  voice = createVoice((c) => got.push(c), (e) => states.push(e), () => {}, (on) => { ear = on; opened++; return { close() { closed++ }, refresh() {} } })
})
afterEach(() => { voice.stop(); vi.useRealTimers(); vi.unstubAllGlobals() })

describe('hands-free', () => {
  it('passes on every word at once and never reopens the microphone', () => {
    voice.start(false); ear.open()
    for (let i = 0; i < 20; i++) { ear.word('next'); run(i % 3 ? 250 : 9000) }
    ear.word('repeat'); ear.word('repeat')
    expect(got).toHaveLength(22); expect(opened).toBe(1); expect(closed).toBe(0); expect(said).toEqual([])
  })
  it('waits for the microphone question before the first sentence', () => {
    voice.start(); voice.say('Right, clockwise'); run(3000)
    expect(said).toEqual([])
    ear.open()
    expect(said).toEqual(['Right, clockwise']); expect(states).toEqual(['starting', 'listening'])
  })
  it('lets "next" cut a sentence short, and the next sentence still follows', () => {
    voice.start(); ear.open(); voice.say('Right, clockwise'); run(300)
    ear.word('next')
    expect(got).toEqual(['next']); expect(speaking).toBe(false)
    voice.say('Top, clockwise'); run(200)
    expect(said.at(-1)).toBe('Top, clockwise')
  })
  it('does not obey its own voice, but does obey the person right after', () => {
    voice.start(); ear.open(); voice.say('Back, clockwise'); run(600)
    ear.word('back'); run(1200); ear.word('back')
    expect(got).toEqual([])
    run(1000); ear.word('back')
    expect(got).toEqual(['back'])
  })
  it('copes with phones that never report the end of a sentence, or drop one', () => {
    neverEnds = true
    voice.start(); ear.open(); voice.say('Back, clockwise'); run(2600); ear.word('back')
    expect(got).toEqual(['back'])
    drops = 1; voice.say('Left, clockwise'); run(1200)
    expect(said.at(-1)).toBe('Left, clockwise')
  })
  it('still reads aloud when the microphone is blocked', () => {
    voice.start(); voice.say('Right, clockwise'); ear.fail('blocked')
    expect(states.at(-1)).toBe('blocked'); expect(said).toEqual(['Right, clockwise']); expect(closed).toBe(1)
  })
  it('hears nothing after it is stopped', () => {
    voice.start(); ear.open(); voice.stop(); ear.word('next')
    expect(got).toEqual([]); expect(states.at(-1)).toBe('off'); expect(closed).toBe(1)
  })
})
