import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createCounter, createVoice, type Command, type Ear, type Result } from '../src/ui/voice'

/** Phones as they really behave. */
interface Phone { neverEndsSpeech?: boolean; deafAfterSpeech?: boolean; closesAfter?: number; error?: string; startThrows?: number; echoes?: boolean }
let ears: Ear2[] = [], phone: Phone = {}, speaking = false, said: string[] = [], thrown = 0
class Ear2 {
  onstart: (() => void) | null = null; onresult: ((e: unknown) => void) | null = null; onend: (() => void) | null = null; onerror: ((e: { error: string }) => void) | null = null
  open = false; deaf = false; heard: { transcript: string; confidence: number }[] = []
  start() {
    if (thrown < (phone.startThrows ?? 0)) { thrown++; throw new Error('InvalidStateError') }
    ears.push(this)
    setTimeout(() => { if (phone.error) { this.onerror?.({ error: phone.error }); this.onend?.(); return } this.open = true; this.onstart?.() }, 30)
    if (phone.closesAfter) setTimeout(() => { if (this.open) { this.open = false; this.onend?.() } }, phone.closesAfter)
  }
  abort() { this.open = false }
}
const hear = (text: string) => { const e = ears.at(-1); if (e?.open && !e.deaf) { e.heard.push({ transcript: text, confidence: 0.9 }); e.onresult?.({ results: e.heard.map((h) => Object.assign([h], { isFinal: true })) }) } }
const got: Command[] = [], states: Ear[] = []
let voice: ReturnType<typeof createVoice>

beforeEach(() => {
  vi.useFakeTimers(); ears = []; phone = {}; speaking = false; said = []; thrown = 0; got.length = states.length = 0
  let token = 0
  const synth = {
    get speaking() { return speaking }, cancel() { speaking = false; token++ },
    speak(u: { text: string; onend?: () => void }) {
      if (!u.text.trim()) return
      said.push(u.text); speaking = true
      const mine = ++token
      if (phone.deafAfterSpeech) ears.forEach((e) => { e.deaf = true })
      if (phone.echoes) setTimeout(() => hear(u.text), 200)
      setTimeout(() => { if (mine === token) { speaking = false; if (!phone.neverEndsSpeech) u.onend?.() } }, 1500)
    },
  }
  vi.stubGlobal('window', { speechSynthesis: synth, SpeechRecognition: Ear2 }); vi.stubGlobal('speechSynthesis', synth)
  vi.stubGlobal('SpeechSynthesisUtterance', class { constructor(public text: string) {} })
  voice = createVoice((c) => { got.push(c); if (c !== 'stop') voice.say(`Back, clockwise ${got.length}`) }, (e) => states.push(e), () => {}, true)
})
afterEach(() => { voice.stop(); vi.useRealTimers(); vi.unstubAllGlobals() })
const run = (ms: number) => vi.advanceTimersByTime(ms)
const twenty = () => { voice.start(); voice.say('First'); for (let i = 0; i < 20; i++) { run(4000); hear('next') } expect(got).toHaveLength(20); expect(got.every((c) => c === 'next')).toBe(true) }

const last = (text: string): Result => ({ text, final: true, confidence: 0.9 }), draft = (text: string): Result => ({ text, final: true, confidence: 0 }), live = (text: string): Result => ({ text, final: false, confidence: 0 })
describe('counting commands in one microphone session', () => {
  const play = (events: [number, Result[]][]) => { const f = createCounter(); return events.map(([t, r]) => f(r, t).length).join('') }
  it('counts each "next" once while a phrase grows and is settled', () => expect(play([[0, [live('next')]], [300, [live('next next')]], [600, [last('next next')]], [900, [last('next next'), live('next')]], [1200, [last('next next'), last('next')]]])).toBe('11010'))
  it('does the same when Android sends every draft as a new entry', () => expect(play([[0, [draft('next')]], [250, [draft('next'), draft('next')]], [500, [draft('next'), draft('next'), draft('next next')]], [700, [draft('next'), draft('next'), draft('next next'), last('next next')]], [1000, [draft('next'), draft('next'), draft('next next'), last('next next'), draft('next')]]])).toBe('10101'))
  it('hears a word said again later even without confidence values', () => expect(play([[0, [draft('next')]], [1500, [draft('next'), draft('next')]]])).toBe('11'))
  it('handles a browser that empties its list', () => expect(play([[0, [last('next')]], [900, []], [1800, [last('next')]]])).toBe('101'))
})

describe('hands-free', () => {
  it('keeps the microphone open for quick words, and repeats when asked', () => {
    voice.stop(); voice = createVoice((c) => { got.push(c); voice.say(c === 'repeat' ? said.at(-1)! : `Right, clockwise ${got.length}`) }, () => {}, () => {})
    voice.start(); voice.say('First'); run(300)
    const n = ears.length
    for (let i = 0; i < 10; i++) { hear('next'); run(150) }
    expect(got).toHaveLength(10); expect(ears).toHaveLength(n)
    run(3000); const before = said.at(-1), count = said.length
    hear('repeat'); run(200)
    expect(said).toHaveLength(count + 1); expect(said.at(-1)).toBe(before)
  })
  it('hears "next" twenty times in a row', twenty)
  it('does so when speaking leaves the open microphone deaf', () => { phone = { deafAfterSpeech: true }; twenty() })
  it('does so when the phone never says a sentence ended', () => { phone = { neverEndsSpeech: true }; twenty() })
  it('does so when the phone keeps closing the microphone', () => { phone = { closesAfter: 900 }; voice.start(); voice.say('First'); for (let i = 0; i < 20; i++) { run(3000); for (let k = 0; k < 40 && got.length === i; k++) { run(100); hear('next') } } expect(got).toHaveLength(20) })
  it('takes "next" while it is still speaking, and cuts the sentence short', () => {
    voice.start(); voice.say('First')
    for (let i = 0; i < 20; i++) { run(300); expect(speaking).toBe(true); hear('next'); expect(got).toHaveLength(i + 1) }
    expect(said).toHaveLength(21)
  })
  it('is listening again at once after speaking', () => { voice.start(); voice.say('First'); for (let i = 0; i < 10; i++) { run(1650); hear('next'); expect(got).toHaveLength(i + 1) } })
  it('does not obey its own voice', () => { phone = { echoes: true }; voice.start(); voice.say('Back, clockwise'); run(20_000); expect(got).toEqual([]) })
  it('comes back after a long silence, even if the microphone died quietly', () => { voice.start(); voice.say('First'); run(3000); ears.at(-1)!.deaf = true; run(13_000); hear('next'); expect(got).toEqual(['next']) })
  it('tries again when the microphone is busy', () => { phone = { startThrows: 2 }; voice.start(); voice.say('First'); run(6000); hear('next'); expect(got).toEqual(['next']) })
  it('goes on when a word is misheard, but not while speaking', () => { voice.start(); voice.say('First'); run(300); hear('text'); expect(got).toEqual([]); run(4000); hear('text'); expect(got).toEqual(['next']) })
  it('never shows or obeys its own words, even when they arrive late', () => {
    const shown: string[] = []
    voice.stop(); voice = createVoice((c) => got.push(c), () => {}, (t) => { if (t) shown.push(t) })
    voice.start(); voice.say('Back, counter-clockwise'); run(2700); hear('back counter clockwise'); run(3000); hear('left counter clockwise')
    expect(got).toEqual([]); expect(shown).toEqual([])
    hear('hello there'); expect(shown).toEqual(['hello there'])
  })
  it('says so when blocked, and still reads aloud', () => { phone = { error: 'not-allowed' }; voice.start(); voice.say('First'); run(3000); voice.say('Second'); expect(states.at(-1)).toBe('blocked'); expect(said).toEqual(['First', 'Second']) })
  it('survives a short network fault but not a lasting one', () => { phone = { error: 'network' }; voice.start(); voice.say('First'); run(3500); phone = {}; run(3000); hear('next'); expect(got).toEqual(['next']); phone = { error: 'network' }; run(40_000); expect(states.at(-1)).toBe('unavailable') })
  it('stops completely', () => { voice.start(); voice.say('First'); run(3000); hear('stop'); voice.stop(); const n = ears.length; run(60_000); expect(ears).toHaveLength(n); expect(states.at(-1)).toBe('off') })
  it('waits for the microphone question before speaking', () => { voice.start(); voice.say('First'); expect(said).toEqual([]); run(100); expect(said).toEqual(['First']) })
})
