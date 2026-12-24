import { useCallback, useEffect, useRef, useState } from 'react'

export type Command = 'next' | 'back' | 'repeat' | 'stop'
const WORDS: [Command, RegExp][] = [
  ['stop', /\b(stop|pause|quit)\b/g], ['repeat', /\b(repeat|again|what)\b/g], ['back', /\b(back|previous|undo)\b/g], ['next', /\b(next|necks|done|okay|ok|yes|go)\b/g],
]
/** The last command in what was heard. "Go back" is back, not next. */
export function commandIn(heard: string): Command | null {
  const text = heard.toLowerCase().replace(/\bgo back\b/g, 'back')
  let best: Command | null = null, at = -1
  for (const [c, re] of WORDS) for (const m of text.matchAll(re)) if (m.index > at) { at = m.index; best = c }
  return best
}

interface Heard { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }
interface Recognizer { lang: string; continuous: boolean; interimResults: boolean; start(): void; abort(): void; onresult: ((e: Heard) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null }
type Maker = new () => Recognizer
const maker = () => { const w = window as unknown as { SpeechRecognition?: Maker; webkitSpeechRecognition?: Maker }; return w.SpeechRecognition ?? w.webkitSpeechRecognition }
export const canSpeak = () => 'speechSynthesis' in window && typeof SpeechSynthesisUtterance === 'function'

export type Ear = 'off' | 'listening' | 'unavailable' | 'blocked'

/** Reads text aloud and, where the browser can, listens for a few words. */
export function useVoice(onCommand: (c: Command) => void) {
  const [on, setOn] = useState(false)
  const [ear, setEar] = useState<Ear>('off')
  const act = useRef(onCommand); act.current = onCommand
  const current = useRef<SpeechSynthesisUtterance | null>(null)
  const live = useRef(false), speaking = useRef(false), ears = useRef<Recognizer | null>(null), again = useRef(0)
  /** The result being heard, and how much of it is already dealt with: our own voice, or a word acted on. */
  const seen = useRef({ i: -1, length: 0 }), latest = useRef({ i: -1, length: 0 })

  const listen = useCallback(() => {
    const Maker = maker()
    if (!Maker) return setEar('unavailable')
    const r = new Maker()
    ears.current = r
    r.lang = 'en-US'; r.continuous = true; r.interimResults = true
    seen.current = latest.current = { i: -1, length: 0 }
    let refused = false
    r.onresult = (e) => {
      const i = e.results.length - 1, text = e.results[i]?.[0]?.transcript ?? ''
      latest.current = { i, length: text.length }
      if (speaking.current || !live.current) { seen.current = latest.current; return }
      const c = commandIn(i === seen.current.i ? text.slice(seen.current.length) : i > seen.current.i ? text : '')
      if (c) { seen.current = latest.current; act.current(c) }
    }
    r.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { refused = true; setEar('blocked') }
      else if (e.error === 'network' || e.error === 'audio-capture' || e.error === 'language-not-supported') { refused = true; setEar('unavailable') }
    }
    // Browsers stop listening after a silence, so start again for as long as it is on.
    r.onend = () => { if (live.current && !refused && ears.current === r) again.current = window.setTimeout(() => { if (live.current) listen() }, 250) }
    try { r.start(); setEar('listening') } catch { setEar('unavailable') }
  }, [])

  const say = useCallback((text: string) => {
    if (!canSpeak()) return
    speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(text)
    u.lang = 'en-US'; u.rate = 1.05
    speaking.current = true
    const done = () => { if (current.current === u) { speaking.current = false; seen.current = latest.current } }
    u.onend = u.onerror = done
    current.current = u
    // Some phones never report the end of a sentence; never stay deaf because of it.
    setTimeout(done, 1500 + text.length * 90)
    speechSynthesis.speak(u)
  }, [])

  const stop = useCallback(() => {
    live.current = false; speaking.current = false; current.current = null
    clearTimeout(again.current)
    ears.current?.abort(); ears.current = null
    if (canSpeak()) speechSynthesis.cancel()
    setOn(false); setEar('off')
  }, [])
  /** Call from a tap: phones allow the voice and the microphone only then. */
  const start = useCallback(() => { live.current = true; setOn(true); listen() }, [listen])
  useEffect(() => stop, [stop])
  return { on, ear, start, stop, say }
}
