import { useCallback, useEffect, useRef, useState } from 'react'
import { canListen, openEar, type EarEvents, type OpenEar } from '../listen/mic'
import type { Spoken } from '../listen/spot'

export type Command = Spoken
export { canListen }
export const canSpeak = () => 'speechSynthesis' in window && typeof SpeechSynthesisUtterance === 'function'
export type Ear = 'off' | 'starting' | 'listening' | 'unavailable' | 'blocked'

/** The end of our own sentence is still in the room for a moment. */
const ECHO = 700
const wordsOf = (t: string): string[] => t.toLowerCase().match(/[a-z]+/g) ?? []

/** Listens all the time, also while speaking, so "next" can cut a sentence short. */
export function createVoice(onCommand: (c: Command) => void, onEar: (e: Ear) => void, onLevel: (loud: number) => void, hearing: (on: EarEvents, cancelOwnVoice: boolean) => OpenEar = openEar) {
  let live = false, ear: OpenEar | null = null, begun = false, waiting: string | null = null, turn = 0
  /** The words we are saying ourselves, and until when they may still be heard. */
  let own: string[] = [], ownUntil = 0
  let poll: ReturnType<typeof setInterval> | undefined, tail: ReturnType<typeof setTimeout> | undefined
  /** Browsers may drop a sentence nobody holds on to, along with the news that it ended. */
  let held: SpeechSynthesisUtterance | null = null

  const quiet = () => { turn++; clearInterval(poll); clearTimeout(tail); const was = canSpeak() && speechSynthesis.speaking; if (was) speechSynthesis.cancel(); if (ownUntil === Infinity) ownUntil = Date.now() + ECHO; return was }
  /** The first sentence waits for the microphone question to be answered: speaking over it would cancel it. */
  const ready = () => { if (begun) return; begun = true; const text = waiting; waiting = null; if (text !== null) say(text) }

  const say = (text: string) => {
    if (!live || !canSpeak()) return
    if (!begun) { waiting = text; return }
    const cut = quiet(), mine = turn, since = Date.now()
    own = wordsOf(text); ownUntil = Infinity
    const over = () => { if (turn === mine) quiet() }
    let started = false, tries = 0
    const speak = () => {
      if (turn !== mine || !live) return
      tries++
      const u = new SpeechSynthesisUtterance(text)
      u.lang = 'en-US'; u.rate = 1.2
      u.onstart = () => { started = true }
      u.onend = over
      u.onerror = () => { if (started || tries > 1) over() }
      held = u; void held
      speechSynthesis.speak(u)
    }
    // Android drops a sentence that comes right after another was cut off, so leave a breath and check that it began.
    if (cut) setTimeout(speak, 60)
    else speak()
    // Some phones never report the end of a sentence, so watch for the silence as well.
    poll = setInterval(() => {
      if (speechSynthesis.speaking) started = true
      else if (started) over()
      else if (Date.now() - since > 700 && tries === 1) { speechSynthesis.cancel(); setTimeout(speak, 60); tries = 1.5 }
      else if (Date.now() - since > 2500) over()
    }, 100)
    tail = setTimeout(over, 3000 + text.length * 90)
  }

  return {
    say,
    hushNow() { waiting = null; quiet() },
    /** Call from a tap: phones allow the voice and the microphone only then. */
    start(aloud = true) {
      ear?.close()
      live = true; begun = false; waiting = null; own = []; ownUntil = 0
      if (aloud && canSpeak()) { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u) }
      onEar('starting')
      if (!canListen() && hearing === openEar) { onEar('unavailable'); return ready() }
      ear = hearing({
        open() { onEar('listening'); ready() },
        word(w) { if (!live || (Date.now() < ownUntil && own.includes(w))) return; quiet(); onCommand(w) },
        level: onLevel,
        fail(why) { ear?.close(); ear = null; onEar(why); ready() },
      }, aloud)
    },
    stop() {
      if (!live) return
      live = false; waiting = held = null
      ear?.close(); ear = null
      quiet(); onEar('off')
    },
    wake() { ear?.refresh() },
  }
}

/** Reads text aloud and listens for a few words. */
export function useVoice(onCommand: (c: Command) => void) {
  const [ear, setEar] = useState<Ear>('off')
  const [heard, setHeard] = useState<{ word: Command; n: number } | null>(null)
  /** Swells with the sound coming in, so anyone can see that the microphone hears them. */
  const dot = useRef<HTMLElement>(null)
  const act = useRef(onCommand); act.current = onCommand
  const [voice] = useState(() => createVoice((c) => { setHeard((h) => ({ word: c, n: (h?.n ?? 0) + 1 })); act.current(c) }, (e) => { setEar(e); if (e === 'starting') setHeard(null) }, (v) => dot.current?.style.setProperty('--loud', String(Math.min(1, Math.max(0, 1 + Math.log10(v + 1e-5) / 2.2)).toFixed(2)))))
  useEffect(() => {
    if (!heard) return
    const t = setTimeout(() => setHeard(null), 1600)
    return () => clearTimeout(t)
  }, [heard])
  useEffect(() => {
    const wake = () => { if (!document.hidden) voice.wake() }
    document.addEventListener('visibilitychange', wake)
    return () => { document.removeEventListener('visibilitychange', wake); voice.stop() }
  }, [voice])
  const start = useCallback((aloud: boolean) => voice.start(aloud), [voice]), stop = useCallback(() => voice.stop(), [voice]), say = useCallback((t: string) => voice.say(t), [voice]), hush = useCallback(() => voice.hushNow(), [voice])
  return { on: ear !== 'off', ear, heard, dot, start, stop, say, hush }
}
