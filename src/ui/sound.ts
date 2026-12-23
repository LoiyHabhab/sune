let ctx: AudioContext | null = null
let noise: AudioBuffer | null = null

/** Browsers only allow audio after a tap or key press, so the context is made on first use. */
function audio(): AudioContext | null {
  if (muted()) return null
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
    if (!noise) {
      noise = ctx.createBuffer(1, ctx.sampleRate * 0.06, ctx.sampleRate)
      const d = noise.getChannelData(0)
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3
    }
    return ctx
  } catch { return null }
}
export const muted = () => { try { return localStorage.getItem('sune.sound') === 'false' } catch { return false } }

/** The short plastic click of a layer landing. Pitch varies a little so fast turns do not sound like a machine. */
export function click(strength = 1) {
  const c = audio()
  if (!c || !navigator.userActivation?.hasBeenActive) return
  const src = c.createBufferSource(), band = c.createBiquadFilter(), gain = c.createGain()
  src.buffer = noise
  band.type = 'bandpass'; band.frequency.value = 1500 + Math.random() * 700; band.Q.value = 1.1
  gain.gain.value = 0.28 * strength
  src.connect(band).connect(gain).connect(c.destination)
  src.start()
}

/** Three rising notes for a finished cube, five for a personal best. */
export function cheer(best = false) {
  const c = audio()
  if (!c) return
  const notes = best ? [523, 659, 784, 1047, 1319] : [523, 659, 784]
  notes.forEach((f, i) => {
    const t = c.currentTime + 0.05 + i * 0.09, o = c.createOscillator(), g = c.createGain()
    o.type = 'triangle'; o.frequency.value = f
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.12, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.5)
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.55)
  })
}
