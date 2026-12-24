import { useCallback, useEffect, useRef, useState } from 'react'

export type Command = 'next' | 'back' | 'repeat' | 'stop'
/** Words for each command, with what browsers write when they mishear them. */
const EXACT: Record<string, Command> = { stop: 'stop', pause: 'stop', quit: 'stop', repeat: 'repeat', again: 'repeat', what: 'repeat', back: 'back', previous: 'back', undo: 'back', next: 'next', done: 'next', okay: 'next', ok: 'next', yes: 'next', yeah: 'next' }
/** Trusted only in silence: while speaking it could be our own voice. */
const NEARLY: Record<string, Command> = { neck: 'next', necks: 'next', nex: 'next', nest: 'next', text: 'next', repeats: 'repeat', repeated: 'repeat', replay: 'repeat', pete: 'repeat', rewind: 'repeat' }
export interface Word { command: Command; word: string; sure: boolean }
/** Every command in a piece of speech, in order. "Okay next" is one step, and "back side" is a face of the cube. */
export function commandsIn(heard: string): Word[] {
  const text = heard.toLowerCase().replace(/\bre[- ](pete|peat|play)\b/g, 'repeat').replace(/\bback (side|two)\b/g, '').replace(/\b(okay|ok|yes|yeah|done)[ ,.]+(?=(next|back|go back|repeat|stop|again)\b)/g, '').replace(/\b(repeat|say)( that| it)? again\b/g, 'repeat')
  return (text.match(/[a-z]+/g) ?? []).flatMap((word): Word[] => (Object.hasOwn(EXACT, word) ? [{ command: EXACT[word], word, sure: true }] : Object.hasOwn(NEARLY, word) ? [{ command: NEARLY[word], word, sure: false }] : []))
}

export interface Result { text: string; final: boolean; confidence: number }
/** A repeated text this long after the last one was said again, not sent again. */
const SAID_AGAIN = 900
/**
 * Hands out each spoken command once while one microphone session goes on. Desktop browsers update a phrase in
 * place; Chrome on Android sends every draft as a new entry, marked final with no confidence.
 */
export function createCounter() {
  const first: number[] = []
  let handled: number[] = []
  return (results: Result[], now: number): Word[] => {
    const phrases: string[] = []
    let open = false
    results.forEach((r, i) => {
      first[i] ??= now
      const before = phrases.at(-1) ?? '', draft = open && r.text.toLowerCase().startsWith(before.toLowerCase()) && (r.text.length > before.length || first[i] - first[i - 1] < SAID_AGAIN)
      if (draft) phrases[phrases.length - 1] = r.text
      else phrases.push(r.text)
      open = !(r.final && r.confidence > 0)
    })
    handled = handled.slice(0, phrases.length)
    return phrases.flatMap((text, i) => {
      const words = commandsIn(text), from = handled[i] ?? 0
      handled[i] = Math.max(from, words.length)
      return words.slice(from)
    })
  }
}

interface Heard { results: ArrayLike<ArrayLike<{ transcript: string; confidence?: number }> & { isFinal?: boolean }> }
interface Recognizer { lang: string; continuous: boolean; interimResults: boolean; start(): void; abort(): void; onstart: (() => void) | null; onresult: ((e: Heard) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null }
type Maker = new () => Recognizer
const maker = () => { const w = window as unknown as { SpeechRecognition?: Maker; webkitSpeechRecognition?: Maker }; return w.SpeechRecognition ?? w.webkitSpeechRecognition }
export const canListen = () => !!maker()
export const canSpeak = () => 'speechSynthesis' in window && typeof SpeechSynthesisUtterance === 'function'

export type Ear = 'off' | 'starting' | 'listening' | 'unavailable' | 'blocked'

/** Phones can stop hearing without saying so. After this long with no sign of life, listen afresh. */
const SILENCE = 8000

/** The end of a sentence can still be on its way through the microphone. */
const ECHO = 600
/** Our own words can be written down later still. For this long, they are not taken as commands. */
const LATE = 1500
const wordsOf = (t: string): string[] => t.toLowerCase().match(/[a-z]+/g) ?? []

/**
 * Listens all the time, also while speaking, so "next" can cut a sentence short. The microphone stays open from one
 * command to the next: opening it takes a moment on a phone, and a quick second "next" would be lost in it.
 */
export function createVoice(onCommand: (c: Command) => void, onEar: (e: Ear) => void, onHeard: (text: string) => void, deafAfterSpeech = false) {
  let live = false, deaf = false, ear: Recognizer | null = null, turn = 0, failures = 0, quick = 0, waiting: string | null = null, begun = false
  /** The sentence being read out, or just finished. */
  let saying = '', said: string[] = [], saidUntil = 0
  let timer: ReturnType<typeof setTimeout> | undefined, poll: ReturnType<typeof setInterval> | undefined, tail: ReturnType<typeof setTimeout> | undefined

  const close = () => {
    clearTimeout(timer)
    const r = ear
    ear = null
    if (r) { r.onstart = r.onresult = r.onend = r.onerror = null; try { r.abort() } catch { /* already closed */ } }
  }
  const quiet = () => { turn++; clearInterval(poll); clearTimeout(tail); saying = ''; const was = canSpeak() && speechSynthesis.speaking; if (was) speechSynthesis.cancel(); return was }
  const giveUp = (why: 'blocked' | 'unavailable') => { close(); deaf = true; onEar(why); ready() }
  /** The first sentence waits for the microphone question to be answered: speaking over it would cancel it. */
  const ready = () => { if (begun) return; begun = true; const text = waiting; waiting = null; if (text !== null) say(text) }

  const listen = () => {
    if (!live || deaf) return
    close()
    const Maker = maker()
    if (!Maker) return giveUp('unavailable')
    const r = new Maker(), since = Date.now(), fresh = createCounter()
    ear = r
    r.lang = 'en-US'; r.continuous = true; r.interimResults = true
    const retry = (ms: number) => { clearTimeout(timer); timer = setTimeout(listen, ms) }
    const alive = () => { if (begun) retry(SILENCE) }
    r.onstart = () => { onEar('listening'); ready(); if (ear === r) alive() }
    r.onresult = (e) => {
      failures = quick = 0; alive()
      const results = Array.from(e.results, (x) => ({ text: (x[0]?.transcript ?? '').trim(), final: !!x.isFinal, confidence: x[0]?.confidence ?? 0 }))
      const own = saying || Date.now() < saidUntil ? said : []
      const words = fresh(results, Date.now()).filter((w) => !own.includes(w.word) && (w.sure || !saying))
      const text = results.at(-1)?.text ?? '', theirs = wordsOf(text).filter((w) => !said.includes(w))
      // Never report our own voice as something the person said.
      if (!words.length) { if (!saying && theirs.length > wordsOf(text).length / 2) onHeard(text); return }
      quiet()
      onHeard(words.at(-1)!.command)
      for (const w of words) if (live) onCommand(w.command)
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
    const cut = quiet()
    const mine = turn, since = Date.now()
    saying = text; said = wordsOf(text)
    const over = () => {
      if (turn !== mine || !live) return
      turn++; clearInterval(poll); clearTimeout(tail)
      saidUntil = Date.now() + LATE
      tail = setTimeout(() => { saying = '' }, ECHO)
      if (deafAfterSpeech) listen()
    }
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
      else if (Date.now() - since > 700 * tries && tries === 1) { speechSynthesis.cancel(); setTimeout(speak, 60); tries = 1.5 }
      else if (Date.now() - since > 2500) over()
    }, 100)
    tail = setTimeout(over, 3000 + text.length * 90)
  }
  /** Browsers may drop a sentence nobody holds on to, along with the news that it ended. */
  let held: SpeechSynthesisUtterance | null = null

  return {
    say,
    hushNow() { waiting = null; quiet() },
    /** Call from a tap: phones allow the voice and the microphone only then. */
    start(aloud = true) {
      live = true; deaf = begun = false; failures = quick = 0; waiting = null
      said = []
      if (aloud && canSpeak()) { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u) }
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
  const [voice] = useState(() => createVoice((c) => act.current(c), setEar, setHeard, /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent)))
  useEffect(() => {
    const wake = () => { if (!document.hidden) voice.wake() }
    document.addEventListener('visibilitychange', wake)
    return () => { document.removeEventListener('visibilitychange', wake); voice.stop() }
  }, [voice])
  const start = useCallback((aloud: boolean) => voice.start(aloud), [voice]), stop = useCallback(() => voice.stop(), [voice]), say = useCallback((t: string) => voice.say(t), [voice]), hush = useCallback(() => voice.hushNow(), [voice])
  return { on: ear !== 'off', ear, heard, start, stop, say, hush }
}
