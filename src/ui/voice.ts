import { useCallback, useEffect, useRef, useState } from 'react'

export type Command = 'next' | 'back' | 'repeat' | 'stop'
const WORDS: [Command, RegExp][] = [
  ['stop', /\b(stop|pause|quit)\b/g], ['repeat', /\b(repeat|again|what)\b/g], ['back', /\b(back|previous|undo)\b/g], ['next', /\b(next|done|okay|ok|yes|yeah|go)\b/g],
]
/** What browsers write when they mishear "next". Trusted only in silence: it could be our own voice. */
const NEARLY = /\b(necks?|nex|nest|text)\b/g
/**
 * The last command in what was heard. "Go back" is back, not next; "back side" is a face of the cube.
 * `saying` is what Sune is reading out at this moment: words in it are not taken as commands.
 */
export function commandIn(heard: string, saying = ''): Command | null {
  const clean = (t: string) => t.toLowerCase().replace(/\bgo back\b/g, 'previous').replace(/\bback (side|two)\b/g, '')
  const text = saying ? clean(heard) : clean(heard).replace(NEARLY, 'next'), own = saying.toLowerCase()
  let best: Command | null = null, at = -1
  for (const [c, re] of WORDS) for (const m of text.matchAll(re)) if (m.index > at && !new RegExp(`\\b${m[0]}\\b`).test(own)) { at = m.index; best = c }
  return best
}

interface Heard { results: ArrayLike<ArrayLike<{ transcript: string }>> }
interface Recognizer { lang: string; continuous: boolean; interimResults: boolean; start(): void; abort(): void; onstart: (() => void) | null; onresult: ((e: Heard) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null }
type Maker = new () => Recognizer
const maker = () => { const w = window as unknown as { SpeechRecognition?: Maker; webkitSpeechRecognition?: Maker }; return w.SpeechRecognition ?? w.webkitSpeechRecognition }
export const canSpeak = () => 'speechSynthesis' in window && typeof SpeechSynthesisUtterance === 'function'

export type Ear = 'off' | 'starting' | 'listening' | 'unavailable' | 'blocked'

/** Phones can stop hearing without saying so. After this long with no sign of life, listen afresh. */
const SILENCE = 8000

/** The end of a sentence can still be on its way through the microphone. */
const ECHO = 600

/**
 * Listens all the time, also while speaking, so "next" can cut a sentence short. Every command gets a new
 * recogniser, so nothing said earlier can be mistaken for something new or hide it.
 */
export function createVoice(onCommand: (c: Command) => void, onEar: (e: Ear) => void, onHeard: (text: string) => void) {
  let live = false, deaf = false, ear: Recognizer | null = null, turn = 0, failures = 0, quick = 0, waiting: string | null = null, begun = false
  /** The sentence being read out, or just finished. */
  let saying = ''
  /** On some phones speaking leaves an open microphone deaf. True once this one has heard something while speaking. */
  let hearsOverVoice = false
  let timer: ReturnType<typeof setTimeout> | undefined, poll: ReturnType<typeof setInterval> | undefined, tail: ReturnType<typeof setTimeout> | undefined

  const close = () => {
    clearTimeout(timer)
    const r = ear
    ear = null
    if (r) { r.onstart = r.onresult = r.onend = r.onerror = null; try { r.abort() } catch { /* already closed */ } }
  }
  const quiet = () => { turn++; clearInterval(poll); clearTimeout(tail); saying = ''; if (canSpeak() && speechSynthesis.speaking) speechSynthesis.cancel() }
  const giveUp = (why: 'blocked' | 'unavailable') => { close(); deaf = true; onEar(why); ready() }
  /** The first sentence waits for the microphone question to be answered: speaking over it would cancel it. */
  const ready = () => { if (begun) return; begun = true; const text = waiting; waiting = null; if (text !== null) say(text) }

  const listen = () => {
    if (!live || deaf) return
    close()
    const Maker = maker()
    if (!Maker) return giveUp('unavailable')
    const r = new Maker(), since = Date.now()
    ear = r
    r.lang = 'en-US'; r.continuous = true; r.interimResults = true
    const retry = (ms: number) => { clearTimeout(timer); timer = setTimeout(listen, ms) }
    const alive = () => { if (begun) retry(SILENCE) }
    r.onstart = () => { onEar('listening'); ready(); if (ear === r) alive() }
    r.onresult = (e) => {
      failures = quick = 0; alive()
      if (saying) hearsOverVoice = true
      const text = Array.from(e.results, (x) => x[0]?.transcript ?? '').join(' ').trim(), c = commandIn(text, saying)
      if (text && !saying) onHeard(text)
      if (!c) return
      quiet()
      // Open again before acting, so the next word is not missed.
      listen()
      onHeard(c); onCommand(c)
    }
    r.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') giveUp('blocked')
      else if (e.error === 'language-not-supported') giveUp('unavailable')
      else if ((e.error === 'network' || e.error === 'audio-capture') && ++failures >= 7) giveUp('unavailable')
    }
    // Browsers close the microphone after a silence. Open it again, more slowly if it keeps closing at once.
    r.onend = () => { if (ear !== r) return; ready(); quick = Date.now() - since < 700 ? quick + 1 : 0; retry(quick ? Math.min(150 * 2 ** quick, 2000) : 60) }
    try { r.start(); alive() } catch { retry(250) }
  }

  const say = (text: string) => {
    if (!live) return
    if (!begun) { waiting = text; return }
    quiet()
    const mine = turn, since = Date.now()
    saying = text
    const over = () => {
      if (turn !== mine || !live) return
      turn++; clearInterval(poll); clearTimeout(tail)
      tail = setTimeout(() => { saying = '' }, ECHO)
      if (!hearsOverVoice) listen()
    }
    const u = new SpeechSynthesisUtterance(text)
    u.lang = 'en-US'; u.rate = 1.2
    u.onend = u.onerror = over
    held = u; void held
    speechSynthesis.speak(u)
    // Some phones never report the end of a sentence, so watch for the silence as well.
    let heard = false
    poll = setInterval(() => {
      if (speechSynthesis.speaking) heard = true
      else if (heard || Date.now() - since > 2000) over()
    }, 100)
    tail = setTimeout(over, 2000 + text.length * 90)
  }
  /** Browsers may drop a sentence nobody holds on to, along with the news that it ended. */
  let held: SpeechSynthesisUtterance | null = null

  return {
    say,
    /** Call from a tap: phones allow the voice and the microphone only then. */
    start() {
      live = true; deaf = begun = hearsOverVoice = false; failures = quick = 0; waiting = null
      if (canSpeak()) { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u) }
      onEar('starting'); listen()
    },
    stop() {
      if (!live) return
      live = false; waiting = held = null
      close(); quiet()
      onEar('off'); onHeard('')
    },
    /** Coming back to the page: the phone closed the microphone meanwhile. */
    wake() { if (live && begun && !deaf) listen() },
  }
}

/** Reads text aloud and, where the browser can, listens for a few words. */
export function useVoice(onCommand: (c: Command) => void) {
  const [ear, setEar] = useState<Ear>('off')
  const [heard, setHeard] = useState('')
  const act = useRef(onCommand); act.current = onCommand
  const [voice] = useState(() => createVoice((c) => act.current(c), setEar, setHeard))
  useEffect(() => {
    const wake = () => { if (!document.hidden) voice.wake() }
    document.addEventListener('visibilitychange', wake)
    return () => { document.removeEventListener('visibilitychange', wake); voice.stop() }
  }, [voice])
  const start = useCallback(() => voice.start(), [voice]), stop = useCallback(() => voice.stop(), [voice]), say = useCallback((t: string) => voice.say(t), [voice])
  return { on: ear !== 'off', ear, heard, start, stop, say }
}
