/** Colour reading: pixels to tile colours, tile colours to the six cube colours. */
import { FACES, type Face, type Facelets } from '../core/cube'
import { checkCube } from '../core/pieces'
import { cheapestLegalCube } from './legal'

/** sRGB, 0..255 per channel. */
export type RGB = readonly [number, number, number]
export type Lab = readonly [number, number, number]
/** The part of ImageData used here, so tests need no DOM. */
export interface Pixels { data: Uint8ClampedArray | Uint8Array; width: number; height: number }

export const COLOR_INFO: Record<Face, { name: string; letter: string }> = {
  U: { name: 'white', letter: 'W' }, R: { name: 'red', letter: 'R' }, F: { name: 'green', letter: 'G' },
  D: { name: 'yellow', letter: 'Y' }, L: { name: 'orange', letter: 'O' }, B: { name: 'blue', letter: 'B' },
}

/** Typical sticker colours in neutral light. Only a starting point: the cube's own centres take over. */
const REFERENCE: Record<Face, RGB> = {
  U: [236, 236, 232], R: [186, 22, 38], F: [0, 152, 76], D: [248, 212, 30], L: [250, 104, 24], B: [6, 78, 178],
}
/** Below this, ask the person to look at the sticker. */
export const LOW_CONFIDENCE = 0.4

const LINEAR = Float64Array.from({ length: 256 }, (_, i) => {
  const c = i / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
})
const toLinear = (v: number) => {
  const c = Math.min(255, Math.max(0, v)), i = Math.floor(c)
  return i >= 255 ? 1 : LINEAR[i] + (LINEAR[i + 1] - LINEAR[i]) * (c - i)
}
const linear = (c: RGB): number[] => [toLinear(c[0]), toLinear(c[1]), toLinear(c[2])]

function linearToLab(r: number, g: number, b: number): Lab {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7825717662 * m - 0.808675766 * s,
  ]
}
/** sRGB to OKLab. */
export const toLab = (c: RGB): Lab => linearToLab(toLinear(c[0]), toLinear(c[1]), toLinear(c[2]))

/** OKLab scales as the cube root of light, so a/L and b/L do not change with exposure. */
function hueOf(c: RGB): [number, number] {
  const [L, a, b] = toLab(c)
  return [a / Math.max(L, 0.08), b / Math.max(L, 0.08)]
}
/** Colour difference that ignores brightness. About 0.02 is noise; red to orange is about 0.1 or more. */
export function hueDistance(a: RGB, b: RGB): number {
  const p = hueOf(a), q = hueOf(b)
  return Math.hypot(p[0] - q[0], p[1] - q[1])
}

// ---------------------------------------------------------------- sampling

const median = (v: number[]) => { v.sort((a, b) => a - b); return v[v.length >> 1] }

/**
 * Colour of a tile from the pixels in a square around (cx, cy). Drops black borders and white glare
 * when enough honest pixels remain, trims both brightness tails, then takes a median per channel.
 */
export function sampleTile(img: Pixels, cx: number, cy: number, half: number): RGB {
  const { data, width, height } = img
  const x0 = Math.max(0, Math.round(cx - half)), x1 = Math.min(width - 1, Math.round(cx + half))
  const y0 = Math.max(0, Math.round(cy - half)), y1 = Math.min(height - 1, Math.round(cy + half))
  const step = Math.max(1, Math.floor((x1 - x0) / 14))
  let px: number[][] = []
  for (let y = y0; y <= y1; y += step) for (let x = x0; x <= x1; x += step) {
    const i = (y * width + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2]
    px.push([r, g, b, r * 0.3 + g * 0.59 + b * 0.11])
  }
  if (!px.length) return [0, 0, 0]
  const keep = px.length * 0.2
  const saturation = (p: number[]) => { const hi = Math.max(p[0], p[1], p[2]); return hi ? 1 - Math.min(p[0], p[1], p[2]) / hi : 0 }
  // Glare is pale and bright on a tile that is otherwise strongly coloured. On a white tile nothing qualifies.
  const coloured = px.filter((p) => saturation(p) > 0.45 && Math.max(p[0], p[1], p[2]) > 45)
  if (coloured.length >= keep) {
    const level = median(coloured.map(saturation))
    px = coloured.filter((p) => saturation(p) > level * 0.75)
  } else {
    const bright = median(px.map((p) => p[3]))
    const solid = px.filter((p) => p[3] > bright * 0.55)
    if (solid.length >= keep) px = solid
  }
  px.sort((a, b) => a[3] - b[3])
  const mid = px.slice(Math.floor(px.length * 0.15), Math.max(1, Math.ceil(px.length * 0.8)))
  return [0, 1, 2].map((k) => median(mid.map((p) => p[k]))) as unknown as RGB
}

/** Colour of a centre, which may carry a logo: the shade most of the tile agrees on, not a mix of it and the print. */
export function sampleCentre(img: Pixels, cx: number, cy: number, half: number): RGB {
  const { data, width, height } = img, px: { c: RGB; lab: Lab }[] = []
  const step = Math.max(1, half / 7)
  for (let y = cy - half; y <= cy + half; y += step) for (let x = cx - half; x <= cx + half; x += step) {
    const xi = Math.round(x), yi = Math.round(y)
    if (xi < 0 || yi < 0 || xi >= width || yi >= height) continue
    const i = (yi * width + xi) * 4, c: RGB = [data[i], data[i + 1], data[i + 2]]
    if (Math.max(...c) > 28) px.push({ c, lab: toLab(c) })
  }
  let best: typeof px = []
  for (let i = 0; i < px.length; i += 3) {
    const p = px[i].lab
    const alike = px.filter(({ lab: q }) => Math.hypot(0.5 * (p[0] - q[0]), p[1] - q[1], p[2] - q[2]) < 0.045)
    if (alike.length > best.length) best = alike
  }
  if (best.length < 12) return sampleTile(img, cx, cy, half)
  return [0, 1, 2].map((k) => median(best.map((p) => p.c[k]))) as unknown as RGB
}

// ---------------------------------------------------------------- live reading

/**
 * Where each colour sits by hue angle (degrees, OKLab) and how strong it must be to be that colour.
 * Angles hold up in dim or hazy light, where the distance to a typical colour does not.
 */
const HUES: Partial<Record<Face, { angle: number; chroma: number }>> = {
  R: { angle: 22, chroma: 0.17 }, L: { angle: 46, chroma: 0.15 }, D: { angle: 96, chroma: 0.13 }, F: { angle: 152, chroma: 0.1 }, B: { angle: 257, chroma: 0.11 },
}
const turnBetween = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180)
const angleOf = (h: readonly [number, number]) => (Math.atan2(h[1], h[0]) * 180) / Math.PI

/**
 * Names one colour on its own merits. `known` holds centres already captured: they shift a colour's
 * angle a little, but never far from where that colour can be, so one bad capture cannot spread.
 */
function fits(c: RGB, known: Partial<Record<Face, RGB>>): number[] {
  const h = hueOf(c), chroma = Math.hypot(h[0], h[1]), angle = angleOf(h)
  return FACES.map((f) => {
    const hue = HUES[f]
    // White under indoor light leans yellow, so its middle sits slightly that way.
    if (!hue) {
      const w = known.U && hueOf(known.U), at = w && Math.hypot(w[0], w[1]) < 0.12 ? w : [0.002, 0.025]
      return Math.hypot(h[0] - at[0], h[1] - at[1]) / 0.055
    }
    const k = known[f] && hueOf(known[f]!), mine = k && Math.hypot(k[0], k[1]) > hue.chroma * 0.8 ? angleOf(k) : hue.angle
    const target = turnBetween(mine, hue.angle) < 18 ? mine : hue.angle
    return Math.hypot(turnBetween(angle, target) / 13, Math.max(0, hue.chroma - chroma) / 0.035)
  })
}
export function roughColor(c: RGB, known: Partial<Record<Face, RGB>> = {}): { face: Face; confidence: number } {
  const d = fits(c, known), order = [0, 1, 2, 3, 4, 5].sort((a, b) => d[a] - d[b])
  return { face: FACES[order[0]], confidence: Math.max(0, 1 - d[order[0]] / (d[order[1]] + 1e-9)) }
}

/** Room light from cool to candle, per channel in linear terms, with how unusual each is. Warmer light has less blue, and a little less green. */
const LIGHTS = [1.6, 1.25, 1, 0.8, 0.64, 0.51, 0.41, 0.33, 0.26, 0.21].map((b) => ({ gain: [1, b ** 0.34, b], odd: 0.25 * Math.log(b) ** 2 }))
const toSrgb8 = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)
/** The same colour as it would look in neutral light. */
const relight = (c: RGB, gain: readonly number[]): RGB => {
  const v = linear(c).map((x, k) => x / gain[k]), top = Math.max(1, ...v)
  return v.map((x) => toSrgb8(x / top)) as unknown as RGB
}
/**
 * Finds the light in which these tiles look most like cube colours, and returns a function that takes
 * it away. Lamp light turns white yellowish, but it cannot remove as much blue as yellow plastic does.
 */
export function neutralise(tiles: readonly RGB[]): (c: RGB) => RGB {
  let best = LIGHTS[2].gain, least = Infinity
  for (const { gain, odd } of LIGHTS) {
    let sum = 0
    for (const c of tiles) sum += Math.min(3, ...fits(relight(c, gain), {}))
    const cost = sum / Math.max(1, tiles.length) + odd
    if (cost < least) { least = cost; best = gain }
  }
  return (c) => relight(c, best)
}

// ---------------------------------------------------------------- the whole cube

const PERMUTATIONS: number[][] = (function all(rest: number[]): number[][] {
  return rest.length ? rest.flatMap((v) => all(rest.filter((w) => w !== v)).map((t) => [v, ...t])) : [[]]
})([0, 1, 2, 3, 4, 5])

/** Name six centres at once: the naming that one light colour plus one exposure per face explains best. */
function nameCentres(centres: number[][], prior?: readonly Face[]): { names: number[]; light: number[]; exposure: number[] } {
  const top = Math.max(...centres.flat(), 1e-4)
  const log = (v: number) => Math.log(v + 0.03)
  const seen = centres.map((c) => c.map((v) => log(v / top)))
  const ref = FACES.map((f) => linear(REFERENCE[f]).map(log))
  let best = { cost: Infinity, names: [0, 1, 2, 3, 4, 5] }
  for (const names of PERMUTATIONS) {
    const r = names.map((n, i) => seen[i].map((v, k) => v - ref[n][k]))
    const row = r.map((v) => (v[0] + v[1] + v[2]) / 3)
    const col = [0, 1, 2].map((k) => r.reduce((s, v) => s + v[k], 0) / 6)
    const all = (col[0] + col[1] + col[2]) / 3
    let cost = 0
    for (let i = 0; i < 6; i++) {
      cost += 0.6 * (row[i] - all) ** 2
      for (let k = 0; k < 3; k++) cost += (r[i][k] - row[i] - col[k] + all) ** 2
    }
    for (let k = 0; k < 3; k++) cost += 0.8 * (col[k] - all) ** 2
    if (prior) names.forEach((n, i) => { if (FACES[n] !== prior[i]) cost += 0.1 })
    if (cost < best.cost) best = { cost, names }
  }
  // Light colour in plain linear terms, from the bright channels only: dark ones say little.
  const refLin = FACES.map((f) => linear(REFERENCE[f]))
  const ratio = (i: number, k: number) => (centres[i][k] + 0.002) / (refLin[best.names[i]][k] + 0.002)
  const light = [1, 1, 1], exposure = centres.map(() => 1)
  for (let round = 0; round < 6; round++) {
    for (let i = 0; i < 6; i++) {
      let a = 0, b = 0
      for (let k = 0; k < 3; k++) { const w = refLin[best.names[i]][k]; a += w * Math.log(ratio(i, k) / light[k]); b += w }
      exposure[i] = Math.exp(a / b)
    }
    for (let k = 0; k < 3; k++) {
      let a = 0, b = 0
      for (let i = 0; i < 6; i++) { const w = refLin[best.names[i]][k] ** 2; a += w * Math.log(ratio(i, k) / exposure[i]); b += w }
      light[k] = Math.exp(a / b)
    }
  }
  return { names: best.names, light, exposure }
}

/** Min-cost assignment (Hungarian) on an n by n matrix. Returns the column of each row. */
function assign(cost: (row: number, col: number) => number, n: number): number[] {
  const u = new Float64Array(n + 1), v = new Float64Array(n + 1), match = new Int32Array(n + 1), way = new Int32Array(n + 1)
  for (let i = 1; i <= n; i++) {
    match[0] = i
    let j0 = 0
    const min = new Float64Array(n + 1).fill(Infinity), used = new Uint8Array(n + 1)
    do {
      used[j0] = 1
      const i0 = match[j0]
      let delta = Infinity, j1 = 0
      for (let j = 1; j <= n; j++) {
        if (used[j]) continue
        const c = cost(i0 - 1, j - 1) - u[i0] - v[j]
        if (c < min[j]) { min[j] = c; way[j] = j0 }
        if (min[j] < delta) { delta = min[j]; j1 = j }
      }
      for (let j = 0; j <= n; j++) if (used[j]) { u[match[j]] += delta; v[j] -= delta } else min[j] -= delta
      j0 = j1
    } while (match[j0])
    do { const j1 = way[j0]; match[j0] = match[j1]; j0 = j1 } while (j0)
  }
  const out = new Array<number>(n)
  for (let j = 1; j <= n; j++) out[match[j] - 1] = j - 1
  return out
}

export interface CubeReading {
  /** Best reading, faces placed by centre colour, stickers in the order they were captured. */
  facelets: Facelets
  /** 0..1 per sticker. Below LOW_CONFIDENCE deserves a second look. */
  confidence: number[]
  /** source[i] is the captured face that became face i of `facelets`. */
  source: number[]
  /** cost[sticker * 6 + colour], in squared spreads. Lets later steps weigh one misreading against another. */
  cost: Float64Array
}

/** Each sticker's cost beyond the reading's own choice, summed. */
export function readingCost(cost: Float64Array, facelets: Facelets): number {
  let t = 0
  for (let i = 0; i < 54; i++) t += cost[i * 6 + FACES.indexOf(facelets[i] as Face)]
  return t
}

/** A legal cube may replace the plain reading only if it costs little and touches few stickers. */
export const closeEnough = (extra: number, changed: number): boolean => changed <= 6 && extra < 14 + 3 * changed

/**
 * Read all 54 samples together. Light colour and one exposure per face are estimated from the centres,
 * then stickers are shared out (exactly nine each, optimal overall) while colour means and exposures
 * are refined. `order` says which face each capture was meant to be; colours overrule it.
 */
export function classifyCube(faces: readonly (readonly RGB[])[], opts: { order?: readonly Face[]; legal?: boolean } = {}): CubeReading {
  const raw = faces.map((f) => f.map(linear))
  const { names, light, exposure } = nameCentres(raw.map((f) => f[4]), opts.order)
  const source = FACES.map((_, i) => names.indexOf(i))
  const px = source.flatMap((s) => raw[s].map((c) => c.map((v, k) => v / light[k])))
  const free = Array.from({ length: 54 }, (_, i) => i).filter((i) => i % 9 !== 4)
  const typical = FACES.map((f) => { const l = linear(REFERENCE[f]); return linearToLab(l[0], l[1], l[2]) })
  const LIGHTNESS = 0.45

  const run = (start: number[]) => {
    const gain = [...start]
    let label: number[] = [], total = Infinity
    let lab: Lab[] = [], mean: number[][] = []
    const dist = (i: number, c: number) => {
      const p = lab[i], m = mean[c]
      return (LIGHTNESS * (p[0] - m[0])) ** 2 + (p[1] - m[1]) ** 2 + (p[2] - m[2]) ** 2
    }
    const develop = () => { lab = px.map((p, i) => { const g = gain[Math.floor(i / 9)]; return linearToLab(p[0] / g, p[1] / g, p[2] / g) }) }
    develop()
    mean = typical.map((t, c) => t.map((v, k) => 0.75 * lab[c * 9 + 4][k] + 0.25 * v))
    for (let round = 0; round < 12; round++) {
      const table = free.map((i) => FACES.map((_, c) => dist(i, c)))
      const cols = assign((r, c) => table[r][Math.floor(c / 8)], 48)
      const next = Array.from({ length: 54 }, (_, i) => Math.floor(i / 9))
      free.forEach((i, r) => { next[i] = Math.floor(cols[r] / 8) })
      const settled = next.join() === label.join()
      label = next
      // Means, trimmed: the two least typical members of each colour have no say.
      mean = mean.map((m, c) => {
        const mine = label.flatMap((l, i) => (l === c ? [i] : [])).sort((a, b) => dist(a, c) - dist(b, c)).slice(0, 7)
        return m.map((_, k) => mine.reduce((s, i) => s + lab[i][k], 0) / mine.length)
      })
      // Exposure per face: how much brighter its stickers are than their colours' means.
      for (let f = 0; f < 6; f++) {
        const off = Array.from({ length: 9 }, (_, t) => 3 * Math.log(Math.max(lab[f * 9 + t][0], 0.02) / mean[label[f * 9 + t]][0])).sort((a, b) => a - b)
        gain[f] *= Math.exp(0.8 * ((off[3] + off[4] + off[5]) / 3))
      }
      develop()
      total = 0
      for (let i = 0; i < 54; i++) total += dist(i, label[i])
      if (settled) break
    }
    return { label, total, table: Array.from({ length: 54 }, (_, i) => FACES.map((_, c) => dist(i, c))) }
  }
  const even = source.map(() => 1)
  const byCentre = source.map((s) => exposure[s])
  const half = byCentre.map((e) => Math.sqrt(e))
  const best = [byCentre, half, even].map(run).reduce((a, b) => (b.total < a.total ? b : a))

  const spread = Math.max(0.02 ** 2, best.total / 54)
  const cost = new Float64Array(324)
  best.table.forEach((row, i) => row.forEach((d, c) => { cost[i * 6 + c] = d / (2 * spread) }))
  let facelets = best.label.map((c) => FACES[c]).join('')
  const confidence = best.table.map((row, i) => {
    const own = Math.sqrt(row[best.label[i]]), other = Math.sqrt(Math.min(...row.filter((_, c) => c !== best.label[i])))
    return Math.max(0, Math.min(1, 1 - own / (other + 1e-9)))
  })
  if (opts.legal !== false && !checkCube(facelets).ok) {
    const fixed = cheapestLegalCube(cost).facelets
    const changed = [...fixed].flatMap((c, i) => (c === facelets[i] ? [] : [i]))
    if (closeEnough(readingCost(cost, fixed) - readingCost(cost, facelets), changed.length)) {
      facelets = fixed
      for (const i of changed) confidence[i] = Math.min(confidence[i], 0.2)
    }
  }
  return { facelets, confidence, source, cost }
}
