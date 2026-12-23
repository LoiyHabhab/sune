import { appendFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { FACES, SOLVED, applyAlg, type Face, type Facelets } from '../src/core/cube'
import { randomCube } from '../src/core/pieces'
import { LOW_CONFIDENCE, classifyCube, sampleTile, type RGB } from '../src/scan/color'
import { orientFaces, resolveScan, turnFaces } from '../src/scan/orient'
import { cheapestLegalCube } from '../src/scan/legal'
import { ROI_SCALE, ROI_SIZE, SteadyTracker, detectFace, locateFace } from '../src/scan/detect'
import { PALETTES, faceTiles, gauss, renderFace, rng, toLin, toSrgb, type FaceShot, type Tri } from '../dev/synthetic'

const WARM: Tri = [1, 0.78, 0.48], COOL: Tri = [0.8, 0.94, 1.12], EVEN: Tri = [1, 1, 1]
const quarter = (rnd: () => number) => FACES.map(() => Math.floor(rnd() * 4))
/** SCAN_REPORT=file collects the measured numbers. */
const report = (line: string) => { if (process.env.SCAN_REPORT) appendFileSync(process.env.SCAN_REPORT, line + '\n') }
const wrong = (a: string, b: string) => [...a].filter((c, i) => c !== b[i]).length

interface Conditions { palette?: string; light?: Tri; exposure?: number; perFace?: number; drift?: number; uneven?: number; noise?: number; turned?: boolean; shuffled?: boolean }

/** Six captures as tile colours. perFace: exposure spread in stops. drift: white balance changing from face to face. */
function capture(cube: Facelets, c: Conditions, rnd: () => number) {
  const pal = PALETTES[c.palette ?? 'stickers'], light = c.light ?? EVEN
  const turns = c.turned ? quarter(rnd) : [0, 0, 0, 0, 0, 0]
  // turnFaces repairs by turning clockwise, so what the camera saw is the inverse turn.
  const seen = turnFaces(cube, turns.map((t) => (4 - t) % 4))
  const faces = FACES.map((f) => {
    const e = (c.exposure ?? 0.9) * 2 ** ((rnd() - 0.5) * 2 * (c.perFace ?? 0))
    const wb = light.map((v) => v * Math.exp(gauss(rnd) * (c.drift ?? 0)))
    const gx = (rnd() - 0.5) * 2 * (c.uneven ?? 0.15), gy = (rnd() - 0.5) * 2 * (c.uneven ?? 0.15)
    return faceTiles(seen, f).map((t, i) => {
      const shade = e * (1 + gx * ((i % 3) - 1) + gy * (Math.floor(i / 3) - 1)) * Math.exp(gauss(rnd) * 0.04)
      return pal[t].map((v, k) => Math.min(255, Math.max(0, toSrgb((toLin(v) + 0.006) * shade * wb[k]) + gauss(rnd) * (c.noise ?? 2)))) as unknown as RGB
    })
  })
  const order = [...FACES.keys()]
  if (c.shuffled) for (let i = 5; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]] }
  return { faces: order.map((i) => faces[i]), turns }
}

const CASES: [string, Conditions, number][] = [
  ['neutral', {}, 1],
  ['warm lamp', { light: WARM }, 1],
  ['cool shade', { light: COOL }, 1],
  ['dim (1/8 light)', { exposure: 0.12, noise: 3 }, 0.98],
  ['exposure +-1 stop per face', { perFace: 1, exposure: 0.6 }, 0.98],
  ['stickerless, warm, exposure +-0.7', { palette: 'stickerless', light: WARM, perFace: 0.7, exposure: 0.7 }, 0.98],
  ['red and orange close', { palette: 'close' }, 0.98],
  ['red and orange close, warm, exposure +-0.5', { palette: 'close', light: WARM, perFace: 0.5, exposure: 0.7 }, 0.9],
  ['white balance drifting per face', { drift: 0.07, perFace: 0.5, exposure: 0.7 }, 0.95],
  ['faces turned at random, any order', { turned: true, shuffled: true }, 0.97],
  ['turned, warm, exposure +-0.7', { turned: true, light: WARM, perFace: 0.7, exposure: 0.7 }, 0.95],
  ['overexposed (clipping)', { exposure: 1.6, perFace: 0.5 }, 0.95],
  ['harsh: close, warm, dim, drifting, uneven, noisy', { palette: 'close', light: WARM, exposure: 0.25, perFace: 0.8, drift: 0.1, uneven: 0.25, noise: 5 }, 0.7],
]

describe('reading a whole cube', () => {
  it.each(CASES)('%s', (name, cond, floor) => {
    const N = 120, rnd = rng(name.length * 97)
    let cubes = 0, plain = 0, stickers = 0, silent = 0, unsure = 0
    for (let n = 0; n < N; n++) {
      const cube = randomCube(rnd)
      const { faces, turns } = capture(cube, cond, rnd)
      if (!cond.shuffled) {
        const raw = classifyCube(faces, { order: FACES, legal: false })
        plain += wrong(raw.facelets, turnFaces(cube, turns.map((t) => (4 - t) % 4)))
      }
      const r = resolveScan(faces, cond.shuffled ? undefined : FACES)
      const bad = wrong(r.facelets, cube)
      stickers += bad
      if (!bad) cubes++
      else if (r.legal && !r.ambiguous && !r.confidence.some((c) => c < LOW_CONFIDENCE)) silent++
      unsure += r.confidence.filter((c) => c < LOW_CONFIDENCE).length
    }
    report(`${name}: cubes ${((100 * cubes) / N).toFixed(1)}%, stickers ${(100 - (100 * stickers) / N / 54).toFixed(2)}%`
      + `${cond.shuffled ? '' : ` (colour alone ${(100 - (100 * plain) / N / 54).toFixed(2)}%)`}, silent errors ${silent}, flagged per cube ${(unsure / N).toFixed(1)}`)
    expect(cubes / N).toBeGreaterThanOrEqual(floor)
  })

  it('reads solved and nearly solved cubes', () => {
    const rnd = rng(5)
    for (const alg of ['', 'R', "R U R' U'", 'R2 L2 U2 D2 F2 B2']) {
      const cube = applyAlg(SOLVED, alg)
      expect(resolveScan(capture(cube, { light: WARM, perFace: 0.5, exposure: 0.7 }, rnd).faces, FACES).facelets).toBe(cube)
    }
  })

  it('does not invent a legal cube when the real one was reassembled wrongly', () => {
    const rnd = rng(11)
    for (let n = 0; n < 30; n++) {
      const s = [...randomCube(rnd)]
      ;[s[8], s[9], s[20]] = [s[20], s[8], s[9]] // one corner twisted in place
      const twisted = s.join('')
      const r = resolveScan(capture(twisted, {}, rnd).faces, FACES)
      expect(r.legal).toBe(false)
      expect(r.facelets).toBe(twisted)
    }
  })

  it('uses piece legality to settle a sticker that colour alone gets wrong', () => {
    const rnd = rng(21)
    const cube = randomCube(rnd)
    const { faces } = capture(cube, { palette: 'close' }, rnd)
    // Push one red and one orange sticker just past each other.
    const flat = faces.map((f) => [...f])
    const red = [...cube].findIndex((c, i) => c === 'R' && i % 9 !== 4), orange = [...cube].findIndex((c, i) => c === 'L' && i % 9 !== 4)
    const mix = (a: RGB, b: RGB, t: number) => a.map((v, k) => v * (1 - t) + b[k] * t) as unknown as RGB
    const a = flat[Math.floor(red / 9)][red % 9], b = flat[Math.floor(orange / 9)][orange % 9]
    flat[Math.floor(red / 9)][red % 9] = mix(a, b, 0.56)
    flat[Math.floor(orange / 9)][orange % 9] = mix(b, a, 0.56)
    expect(classifyCube(flat, { legal: false }).facelets).not.toBe(cube)
    const r = classifyCube(flat)
    expect(r.facelets).toBe(cube)
    expect(r.confidence[red]).toBeLessThan(LOW_CONFIDENCE)
  })

  it('finds the exact cheapest legal cube', () => {
    const rnd = rng(3)
    for (let n = 0; n < 40; n++) {
      const cube = randomCube(rnd)
      const cost = Float64Array.from({ length: 324 }, (_, i) => (FACES[i % 6] === cube[Math.floor(i / 6)] ? 0 : 1))
      const r = cheapestLegalCube(cost)
      expect(r.facelets).toBe(cube)
      expect(r.total).toBe(0)
    }
  })
})

describe('face rotation', () => {
  it('recovers turned faces quickly and reports honestly', () => {
    const rnd = rng(8), N = 300
    let unique = 0, first = 0, slowest = 0
    for (let n = 0; n < N; n++) {
      const cube = randomCube(rnd), t = quarter(rnd)
      const t0 = performance.now()
      const r = orientFaces(turnFaces(cube, t))
      if (n) slowest = Math.max(slowest, performance.now() - t0)
      expect(r.candidates.some((c) => c.facelets === cube)).toBe(true)
      expect(r.status).toBe(r.candidates.length > 1 ? 'ambiguous' : 'unique')
      if (r.status === 'unique') unique++
      if (r.candidates[0].facelets === cube) first++
    }
    report(`rotation: unique ${unique}/${N}, right first ${first}/${N}, slowest ${slowest.toFixed(1)} ms`)
    expect(unique / N).toBeGreaterThan(0.95)
    expect(slowest).toBeLessThan(100)
  })
  it('prefers the fewest corrections, and says none for an impossible cube', () => {
    expect(orientFaces(SOLVED)).toMatchObject({ status: 'unique', candidates: [{ corrections: 0 }] })
    const cube = randomCube(rng(2))
    expect(orientFaces(cube).candidates[0]).toMatchObject({ facelets: cube, corrections: 0 })
    expect(orientFaces(turnFaces(cube, [0, 1, 0, 0, 0, 0])).candidates[0]).toMatchObject({ facelets: cube, corrections: 1, rotations: [0, 3, 0, 0, 0, 0] })
    const s = [...cube]; [s[8], s[9], s[20]] = [s[20], s[8], s[9]]
    expect(orientFaces(s.join('')).status).toBe('none')
    // Superflip: corners look home on every face, so turned faces make other real cubes too. As held comes first.
    const flip = orientFaces(applyAlg(SOLVED, "U R2 F B R B2 R U2 L B2 R U' D' R2 F R' L B2 U2 F2"))
    expect(flip.status).toBe('ambiguous')
    expect(flip.candidates[0].corrections).toBe(0)
  })
})

describe('sampling a tile', () => {
  const shot = (o: Partial<FaceShot>) => renderFace({ tiles: Array(9).fill('R') as Face[], width: 120, height: 120, cx: 60, cy: 60, side: 114, ...o })
  it('ignores glare and black borders', () => {
    const clean = sampleTile(shot({}), 60, 60, 11)
    const glared = sampleTile(shot({ glare: { u: 0.54, v: 0.46, r: 0.1 } }), 60, 60, 11)
    clean.forEach((v, k) => expect(Math.abs(v - glared[k])).toBeLessThan(22))
    const overlapping = sampleTile(shot({}), 60, 48, 11)
    clean.forEach((v, k) => expect(Math.abs(v - overlapping[k])).toBeLessThan(10))
  })
})

describe('finding the face', () => {
  const guide = ROI_SIZE / ROI_SCALE
  const spin = (rnd: () => number, k: number) => (rnd() - 0.5) * 2 * k
  const random = (rnd: () => number, o: Partial<FaceShot> = {}): FaceShot => {
    const black = rnd() < 0.5
    return {
      tiles: faceTiles(randomCube(rnd), FACES[Math.floor(rnd() * 6)]), width: ROI_SIZE, height: ROI_SIZE,
      body: black ? 'black' : 'stickerless', palette: black ? PALETTES.stickers : PALETTES.stickerless,
      cx: ROI_SIZE / 2 + spin(rnd, 0.1) * guide, cy: ROI_SIZE / 2 + spin(rnd, 0.1) * guide, side: guide * (0.85 + rnd() * 0.25),
      angle: spin(rnd, 0.14), tiltX: spin(rnd, 0.22), tiltY: spin(rnd, 0.22), exposure: 0.5 + rnd() * 0.5,
      gradient: spin(rnd, 0.35), noise: 3, background: rnd() < 0.5 ? 'room' : 'plain', rnd, ...o,
    }
  }

  it('fits offset, scaled and tilted faces, and reads the right cubes from them', () => {
    const rnd = rng(77), N = 100
    let found = 0, good = 0, time = 0
    for (let n = 0; n < N; n++) {
      const s = random(rnd), img = renderFace(s)
      const t0 = performance.now()
      const r = detectFace(img)
      time += performance.now() - t0
      if (!r.found) continue
      found++
      const mid = [0, 1].map((k) => (r.quad[k] + r.quad[k + 2] + r.quad[k + 4] + r.quad[k + 6]) / 4)
      if (Math.hypot(mid[0] - s.cx, mid[1] - s.cy) < guide * 0.09) good++
    }
    report(`detect: found ${found}/${N}, on target ${good}/${N}, mean ${(time / N).toFixed(2)} ms`)
    expect(found / N).toBeGreaterThan(0.93)
    expect(good / found).toBeGreaterThan(0.97)
    expect(time / N).toBeLessThan(process.env.CI ? 30 : 12)
  })

  it('finds faces of a single colour, by their gaps alone', () => {
    const rnd = rng(9)
    let found = 0
    for (let n = 0; n < 60; n++) if (detectFace(renderFace(random(rnd, { tiles: Array(9).fill(FACES[n % 6]) as Face[] }))).found) found++
    expect(found).toBeGreaterThanOrEqual(54)
  })

  it('stays quiet when there is no cube', () => {
    const rnd = rng(13)
    let alarms = 0
    for (let n = 0; n < 120; n++) if (detectFace(renderFace(random(rnd, { side: 0.01, background: n % 4 ? 'room' : 'plain' }))).found) alarms++
    report(`detect: false alarms ${alarms}/120`)
    expect(alarms).toBeLessThanOrEqual(2)
  })

  it('goes from pictures to the right cube', () => {
    const rnd = rng(31), N = 25
    let ok = 0
    for (let n = 0; n < N; n++) {
      const cube = randomCube(rnd), light = [WARM, COOL, EVEN][n % 3], body = n % 2 ? 'black' : 'stickerless' as const
      const faces = FACES.map((f) => {
        const r = detectFace(renderFace(random(rnd, {
          tiles: faceTiles(cube, f), light, body, palette: PALETTES[n % 2 ? 'stickers' : 'stickerless'],
          glare: rnd() < 0.3 ? { u: rnd(), v: rnd(), r: 0.08 } : undefined,
        })))
        return r.colors
      })
      if (resolveScan(faces, FACES).facelets === cube) ok++
    }
    report(`pictures to cube: ${ok}/${N}`)
    expect(ok / N).toBeGreaterThanOrEqual(0.88)
  })

  it('locates a face anywhere in a photo', () => {
    const rnd = rng(41)
    let ok = 0
    for (let n = 0; n < 30; n++) {
      const side = 60 + rnd() * 60, cx = side * 0.6 + rnd() * (160 - side * 1.2), cy = side * 0.6 + rnd() * (200 - side * 1.2)
      const r = locateFace(renderFace(random(rnd, { width: 160, height: 200, cx, cy, side, tiltX: 0, tiltY: 0 })))
      if (r.found && Math.abs((r.quad[0] + r.quad[4]) / 2 - cx) < side * 0.1 && Math.abs((r.quad[1] + r.quad[5]) / 2 - cy) < side * 0.1) ok++
    }
    report(`photo: ${ok}/30`)
    expect(ok).toBeGreaterThanOrEqual(27)
  })

  it('captures only after the face is held still', () => {
    const rnd = rng(4), shot = random(rnd, { angle: 0, tiltX: 0, tiltY: 0, cx: 72, cy: 72 })
    const still = detectFace(renderFace(shot)), moved = detectFace(renderFace({ ...shot, cx: 82 }))
    expect(still.found && moved.found).toBe(true)
    const t = new SteadyTracker(600, 5)
    for (let i = 0; i < 20; i++) expect(t.push(i % 2 ? moved : still, i * 80).colors).toBeNull()
    let at = -1
    for (let i = 0; i < 20 && at < 0; i++) if (t.push(still, 2000 + i * 80).colors) at = i * 80
    expect(at).toBeGreaterThanOrEqual(560)
    expect(at).toBeLessThanOrEqual(720)
  })
})
