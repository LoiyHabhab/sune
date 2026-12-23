import { appendFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { FACES, SOLVED, applyAlg, type Face, type Facelets } from '../src/core/cube'
import { randomCube } from '../src/core/pieces'
import { LOW_CONFIDENCE, classifyCube, roughColor, sampleCentre, sampleTile, type RGB } from '../src/scan/color'
import { inNeutralLight, recogniseFace } from '../src/scan/guide'
import { orientFaces, resolveScan, turnFaces } from '../src/scan/orient'
import { cheapestLegalCube } from '../src/scan/legal'
import { ROI_SCALE, ROI_SIZE, AgreementTracker, detectFace, locateFace } from '../src/scan/detect'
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
    // A full search, off the main thread. Following a cube already found takes a few ms.
    expect(time / N).toBeLessThan(process.env.CI ? 120 : 60)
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

  it('takes a side after a few agreeing frames, even while the cube moves, and never from frames that disagree', () => {
    const rnd = rng(4), shot = random(rnd, { angle: 0, tiltX: 0, tiltY: 0, cx: 72, cy: 72 })
    const reads = [72, 75, 78, 81].map((cx) => detectFace(renderFace({ ...shot, cx })))
    expect(reads.every((r) => r.found)).toBe(true)
    const t = new AgreementTracker()
    for (let i = 0; i < 20; i++) expect(t.push(reads[0], i % 2 ? 'UUUUUUUUU' : 'UUUUUUUUR', i * 40).colors).toBeNull()
    t.reset()
    const at = reads.findIndex((r, i) => t.push(r, 'UUUUUUUUU', 2000 + i * 40).colors)
    expect(at).toBeGreaterThanOrEqual(2)
  })
})

describe('settling the cube from what was seen live', () => {
  /** Tile colours from a real scan by lamp light, white held upside down. The global reading alone took red for orange here. */
  const REAL: Record<string, RGB[]> = {F: [[244, 102, 15], [244, 108, 12], [52, 96, 149], [136, 22, 10], [59, 107, 30], [175, 154, 11], [111, 9, 2], [32, 87, 19], [187, 63, 4]], R: [[253, 110, 14], [73, 122, 190], [231, 218, 22], [193, 57, 38], [193, 67, 44], [226, 92, 11], [57, 109, 44], [169, 153, 126], [56, 111, 44]], B: [[58, 80, 117], [79, 180, 69], [230, 214, 171], [61, 84, 123], [61, 93, 130], [73, 139, 63], [200, 76, 17], [202, 78, 16], [55, 123, 48]], L: [[88, 164, 62], [214, 197, 25], [211, 197, 20], [183, 166, 16], [216, 93, 11], [60, 89, 138], [156, 48, 31], [148, 21, 12], [29, 67, 125]], U: [[224, 211, 167], [224, 210, 19], [22, 103, 165], [185, 164, 137], [178, 158, 131], [40, 72, 115], [133, 31, 18], [184, 60, 3], [133, 23, 16]], D: [[217, 207, 176], [219, 59, 28], [216, 200, 18], [161, 148, 124], [165, 146, 10], [53, 110, 39], [124, 111, 6], [133, 123, 102], [136, 130, 111]]}
  const TRUE = 'RLRBUUBDULBDRRLFUFLLBRFDRFLURDUDFDUUFDDDLBRRBBFUBBFLLF'
  it('keeps the live colours of a real scan', () => {
    const r = resolveScan(FACES.map((f) => REAL[f]), FACES)
    expect(r).toMatchObject({ facelets: TRUE, legal: true, ambiguous: false, rotations: [2, 0, 0, 0, 0, 0] })
    expect(Math.min(...r.confidence)).toBeGreaterThanOrEqual(LOW_CONFIDENCE)
  })
  it('lets every side be held any way up', () => {
    const rnd = rng(88), N = 150
    let right = 0, wrongly = 0
    for (let n = 0; n < N; n++) {
      const cube = randomCube(rnd), r = resolveScan(capture(cube, { light: [1, 0.85, 0.6], turned: true, perFace: 0.5 }, rnd).faces, FACES)
      if (r.facelets === cube) right++
      else if (r.legal && !r.ambiguous) wrongly++
    }
    report(`any way up: ${right}/${N} right, ${wrongly} silently wrong`)
    expect(right / N).toBeGreaterThan(0.97)
    expect(wrongly).toBe(0)
  })
})

describe('naming one side', () => {
  const PALETTES: Record<string, Record<string, RGB>> = {
    stickers: { U: [236, 236, 232], R: [186, 22, 38], F: [0, 152, 76], D: [248, 212, 30], L: [250, 104, 24], B: [6, 78, 178] },
    stickerless: { U: [240, 240, 240], R: [214, 34, 44], F: [40, 190, 70], D: [240, 230, 50], L: [255, 125, 30], B: [30, 110, 215] },
  }
  const pair: Record<string, string> = { R: 'L', L: 'R', U: 'D', D: 'U', F: 'F', B: 'B' }
  const lin = (v: number) => (v / 255) ** 2.2, out = (v: number) => Math.round(255 * Math.min(1, Math.max(0, v)) ** (1 / 2.2))
  it('never takes one colour for an unrelated one, whichever side was asked for', () => {
    let total = 0, unsure = 0
    const wrong: string[] = []
    for (const [set, colours] of Object.entries(PALETTES)) for (const light of [[1, 1, 1], [1, 0.93, 0.78], [1, 0.87, 0.66], [0.9, 0.97, 1], [0.95, 1, 0.92]])
      for (const exposure of [0.15, 0.35, 0.7, 1]) for (const haze of [0, 0.03, 0.06]) for (const [face, c] of Object.entries(colours)) for (const want of 'URFDLB') {
        const seen = c.map((v, k) => out((lin(v) * (1 - haze) + haze) * light[k] * exposure)) as unknown as RGB
        const r = recogniseFace(seen, want as Face, {})
        total++
        if (!r.sure) unsure++
        else if (r.face !== face && r.face !== pair[face]) wrong.push(`${set} ${face} as ${r.face} ${seen}`)
      }
    report(`naming: ${total} readings, ${unsure} unsure, ${wrong.length} wrong`)
    expect([...new Set(wrong)]).toEqual([])
    expect(unsure / total).toBeLessThan(0.06)
  })
  it('knows white in warm lamp light, as measured on a real cube, and is not misled by a bad capture', () => {
    for (const c of [[232, 224, 205], [224, 208, 183], [216, 201, 170], [150, 138, 118]] as RGB[]) for (const want of 'URFLB') {
      expect(recogniseFace(c, want as Face, {})).toMatchObject({ face: 'U', sure: true })
      expect(recogniseFace(c, want as Face, { F: Array(9).fill([222, 208, 180]) as RGB[] }).face).toBe('U')
    }
  })
  it('reads a real yellow side in lamp light, even after white was saved as green and red', () => {
    const tiles: RGB[] = [[216, 36, 30], [221, 47, 24], [254, 98, 10], [71, 125, 194], [223, 213, 21], [67, 159, 75], [169, 164, 17], [162, 157, 13], [153, 151, 13]]
    const bad = { F: [222, 208, 180], R: [222, 208, 180], U: [200, 190, 160] } as Partial<Record<Face, RGB>>
    for (const known of [{}, bad]) expect(tiles.map((c) => roughColor(c, known).face).join('')).toBe('RRLBDFDDD')
  })
  it('reads the colour of a centre around its logo', () => {
    const size = 60, data = new Uint8ClampedArray(size * size * 4)
    for (let i = 0; i < size * size; i++) {
      const x = i % size, y = Math.floor(i / size), logo = x > 18 && x < 34 && y > 20 && y < 40
      data.set([...(logo ? [70, 140, 205] : [216, 201, 170]), 255], i * 4)
    }
    expect(recogniseFace(sampleCentre({ data, width: size, height: size }, 30, 30, 16), 'F', {})).toMatchObject({ face: 'U', sure: true })
  })
  it('names every side in lamp light, whole sides of one colour and mixed ones alike', () => {
    const rnd = rng(21), wrong: Record<string, number> = {}
    let total = 0, unsure = 0
    for (const [set, colours] of Object.entries(PALETTES)) for (const light of [[1, 1, 1], [1, 0.9, 0.75], [1, 0.82, 0.55], [1, 0.72, 0.37], [0.85, 0.95, 1.15]])
      for (const exposure of [0.2, 0.6, 1]) for (const face of 'URFDLB') for (const solid of [true, false]) for (let n = 0; n < 4; n++) {
        const tiles = Array.from({ length: 9 }, (_, i) => (solid || i === 4 ? face : 'URFDLB'[Math.floor(rnd() * 6)]))
        const seen = tiles.map((t) => colours[t].map((v, k) => out((lin(v) * 0.98 + 0.02) * light[k] * exposure * (0.85 + rnd() * 0.3)))) as unknown as RGB[]
        const lit = inNeutralLight({}, seen), r = recogniseFace(lit.view[4], (['F', 'D', 'L', 'U'] as Face[])[n], {})
        total++
        if (!r.sure) unsure++
        else if (r.face !== face) { const k = `${set} ${face} as ${r.face} in ${light}${solid ? ' solid' : ''}`; wrong[k] = (wrong[k] ?? 0) + 1 }
      }
    report(`lamp: ${total} sides, ${unsure} unsure, wrong ${JSON.stringify(wrong)}`)
    // White must never be yellow or orange, nor the other way round. Red and orange may wait for the final reading.
    expect(Object.keys(wrong).filter((k) => !/ (R as L|L as R) /.test(k))).toEqual([])
    expect(unsure / total).toBeLessThan(0.03)
  })
})
