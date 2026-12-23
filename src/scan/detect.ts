/**
 * Is a cube face in front of the camera, and where exactly? Scores a 3x3 grid by two things a cube
 * face has and most scenes lack together: nine flat tiles, and edges along every grid line.
 */
import { sampleCentre, sampleTile, type Pixels, type RGB } from './color'

/** Corners in image pixels: top left, top right, bottom right, bottom left, as x,y pairs. */
export type Quad = readonly number[]

export interface FaceReading {
  found: boolean
  quad: Quad
  /** Nine tile colours, row by row as the camera sees them. */
  colors: RGB[]
  /** Side length relative to the guide square. */
  size: number
  /** Mean brightness of the guide area, 0..255. */
  brightness: number
  /** Every tile flat and nearly every grid line seen: good enough to trust at once. */
  clean: boolean
  /** Tiles that are flat, and grid lines (inner of 12, outer of 12) that show an edge. */
  flat: number
  inner: number
  outer: number
}

/** The camera region handed to detectFace is this much larger than the guide, to leave room to search. */
export const ROI_SCALE = 1.36
export const ROI_SIZE = 144

export function squareQuad(cx: number, cy: number, side: number, angle = 0): number[] {
  const c = (Math.cos(angle) * side) / 2, s = (Math.sin(angle) * side) / 2
  return [cx - c + s, cy - s - c, cx + c + s, cy + s - c, cx + c - s, cy + s + c, cx - c - s, cy - s + c]
}
const point = (q: Quad, u: number, v: number): [number, number] => {
  const a = (1 - u) * (1 - v), b = u * (1 - v), c = u * v, d = (1 - u) * v
  return [a * q[0] + b * q[2] + c * q[4] + d * q[6], a * q[1] + b * q[3] + c * q[5] + d * q[7]]
}
const sideOf = (q: Quad) =>
  (Math.hypot(q[2] - q[0], q[3] - q[1]) + Math.hypot(q[4] - q[2], q[5] - q[3]) + Math.hypot(q[6] - q[4], q[7] - q[5]) + Math.hypot(q[0] - q[6], q[1] - q[7])) / 4

// Bilinear weights of every probe, so scoring a quad is only table lookups.
const weights = (uv: [number, number][]) => Float32Array.from(uv.flatMap(([u, v]) => [(1 - u) * (1 - v), u * (1 - v), u * v, (1 - u) * v]))
const TILE_PROBES = weights([0, 1, 2].flatMap((r) => [0, 1, 2].flatMap((c) =>
  [[0.5, 0.5], [0.26, 0.26], [0.74, 0.26], [0.26, 0.74], [0.74, 0.74]].map(([x, y]) => [(c + x) / 3, (r + y) / 3] as [number, number]))))
const line = (k: number, seg: number): [number, number][] => [0.25, 0.5, 0.75].map((t) => [k / 3, (seg + t) / 3])
const flip = (p: [number, number][]) => p.map(([u, v]) => [v, u] as [number, number])
const segments = (ks: number[]) => ks.flatMap((k) => [0, 1, 2].flatMap((s) => [...line(k, s), ...flip(line(k, s))]))
const LINE_PROBES = weights([...segments([1, 2]), ...segments([0, 3])])

class Scene {
  /** Local contrast, and the same spread by two pixels so a line is found slightly off its place. */
  private readonly edge: Uint8Array
  private readonly wide: Uint8Array
  /** Edges blurred by a 7x7 box: peaks along the middle of a gap, so it says which way to nudge a fit. */
  private readonly ridge: Float32Array
  constructor(private readonly img: Pixels) {
    const { data, width: w, height: h } = img
    const edge = (this.edge = new Uint8Array(w * h))
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
      const i = (y * w + x) * 4, up = 8 * w
      let m = 0
      for (let k = 0; k < 3; k++) {
        const a = Math.abs(data[i + 8 + k] - data[i - 8 + k]), b = Math.abs(data[i + up + k] - data[i - up + k])
        if (a > m) m = a
        if (b > m) m = b
      }
      edge[y * w + x] = m
    }
    const rows = new Uint8Array(w * h), wide = (this.wide = new Uint8Array(w * h))
    for (let y = 0; y < h; y++) for (let x = 2; x < w - 2; x++) {
      const i = y * w + x
      rows[i] = Math.max(edge[i - 2], edge[i - 1], edge[i], edge[i + 1], edge[i + 2])
    }
    for (let i = 2 * w; i < (h - 2) * w; i++) wide[i] = Math.max(rows[i - 2 * w], rows[i - w], rows[i], rows[i + w], rows[i + 2 * w])
    const ridge = (this.ridge = new Float32Array(w * h)), run = new Float32Array(w * h)
    for (let y = 0; y < h; y++) for (let x = 3, sum = 0; x < w; x++) {
      const i = y * w + x
      sum += Math.min(60, edge[i]) - (x > 6 ? Math.min(60, edge[i - 7]) : 0)
      if (x >= 6) run[i - 3] = sum
    }
    for (let x = 0; x < w; x++) for (let y = 0, sum = 0; y < h; y++) {
      sum += run[y * w + x] - (y > 6 ? run[(y - 7) * w + x] : 0)
      if (y >= 6) ridge[(y - 3) * w + x] = sum / 49
    }
  }

  private at(q: Quad, t: Float32Array, i: number): number {
    const a = t[i], b = t[i + 1], c = t[i + 2], d = t[i + 3], { width: w, height: h } = this.img
    const x = (a * q[0] + b * q[2] + c * q[4] + d * q[6] + 0.5) | 0, y = (a * q[1] + b * q[3] + c * q[5] + d * q[7] + 0.5) | 0
    return x < 0 || y < 0 || x >= w || y >= h ? -1 : y * w + x
  }

  /** Spread of the five probes in a tile, 0..255; 255 when off the picture. */
  private spread(q: Quad, tile: number): number {
    const { data } = this.img
    let r0 = 255, r1 = 0, g0 = 255, g1 = 0, b0 = 255, b1 = 0
    for (let p = 0; p < 5; p++) {
      const at = this.at(q, TILE_PROBES, (tile * 5 + p) * 4) * 4
      if (at < 0) return 255
      const r = data[at], g = data[at + 1], b = data[at + 2]
      if (r < r0) r0 = r; if (r > r1) r1 = r
      if (g < g0) g0 = g; if (g > g1) g1 = g
      if (b < b0) b0 = b; if (b > b1) b1 = b
    }
    return Math.max(r1 - r0, g1 - g0, b1 - b0)
  }

  /** `sharp` climbs the ridge map: for polishing a fit, too fussy for finding one. */
  score(q: Quad, sharp = false): number {
    let rough = 0
    for (let t = 0; t < 9; t++) {
      rough += Math.min(1, this.spread(q, t) / 70)
      if (rough > 4.5) return -1
    }
    let lines = 0
    for (let p = 0; p < 72; p++) {
      const at = this.at(q, LINE_PROBES, p * 4)
      if (at >= 0) lines += sharp ? 1.3 * this.ridge[at] : Math.min(60, this.wide[at]) + 0.3 * Math.min(60, this.edge[at])
    }
    return lines / (72 * 78) - rough / 9
  }

  measure(q: Quad): { flat: number; inner: number; outer: number } {
    let flat = 0
    const calm: number[] = []
    for (let t = 0; t < 9; t++) {
      if (this.spread(q, t) < 48) flat++
      const at = this.at(q, TILE_PROBES, t * 20)
      calm.push(at < 0 ? 255 : this.wide[at])
    }
    const need = Math.max(11, 1.8 * calm.sort((a, b) => a - b)[4])
    const count = (from: number) => {
      let n = 0
      for (let s = 0; s < 12; s++) {
        let hit = 0
        for (let p = 0; p < 3; p++) { const at = this.at(q, LINE_PROBES, (from + s * 3 + p) * 4); if (at >= 0 && this.wide[at] >= need) hit++ }
        if (hit >= 2) n++
      }
      return n
    }
    return { flat, inner: count(0), outer: count(36) }
  }

  /** Hill climb: whole-grid moves first, then each corner alone, which picks up tilt. */
  refine(start: Quad): number[] {
    let best = [...start], sharp = false, top = this.score(best)
    const attempt = (dx: (i: number) => number, dy: (i: number) => number) => {
      const q = best.map((v, i) => v + (i % 2 ? dy(i >> 1) : dx(i >> 1)))
      const s = this.score(q, sharp)
      if (s > top + 0.0005) { best = q; top = s }
    }
    const SX = [-1, 1, 1, -1], SY = [-1, -1, 1, 1]
    const whole = (d: number) => {
      for (const s of [d, -d]) {
        attempt(() => s, () => 0); attempt(() => 0, () => s)
        attempt((i) => s * SX[i], (i) => s * SY[i]); attempt((i) => -s * SY[i], (i) => s * SX[i])
      }
    }
    for (const d of [3, 3, 1.5, 1.5]) whole(d)
    sharp = true; top = this.score(best, true)
    for (const d of [2, 1, 1]) whole(d)
    const limit = sideOf(best) * 0.12, base = [...best]
    for (const d of [2, 1.5, 1]) for (let c = 0; c < 4; c++) for (const [x, y] of [[d, 0], [-d, 0], [0, d], [0, -d]]) {
      if (Math.abs(best[c * 2] + x - base[c * 2]) > limit || Math.abs(best[c * 2 + 1] + y - base[c * 2 + 1]) > limit) continue
      attempt((i) => (i === c ? x : 0), (i) => (i === c ? y : 0))
    }
    return best
  }
}

const accept = (m: { flat: number; inner: number; outer: number }) => m.flat >= 8 && m.inner >= 11 && m.outer >= 9

export function sampleQuad(img: Pixels, q: Quad): RGB[] {
  const half = (sideOf(q) / 3) * 0.27
  return Array.from({ length: 9 }, (_, i) => {
    const [x, y] = point(q, ((i % 3) + 0.5) / 3, (Math.floor(i / 3) + 0.5) / 3)
    return i === 4 ? sampleCentre(img, x, y, half * 1.25) : sampleTile(img, x, y, half)
  })
}

function read(img: Pixels, scene: Scene, q: Quad, guide: number): FaceReading {
  const m = scene.measure(q)
  const colors = sampleQuad(img, q)
  let sum = 0
  for (const c of colors) sum += Math.max(...c)
  const brightness = sum / 9
  const size = sideOf(q) / guide, clean = m.flat === 9 && m.inner + m.outer >= 23
  // Small squares turn up by chance in a cluttered room, so a small cube has to fit without a flaw.
  const fits = size < 0.5 ? m.flat === 9 && m.inner + m.outer === 24 : size < 0.8 ? clean : accept(m)
  return { found: fits && brightness > 28, quad: q, colors, size, brightness, clean, ...m }
}

/** Best square per size, over the whole picture, best first. `step` and `grow` trade speed for care. */
function sweep(img: Pixels, scene: Scene, from: number, to: number, grow: number, step: number, angles: readonly number[]) {
  const tops: { q: number[]; s: number }[] = []
  for (let side = from; side <= to; side *= grow) {
    let top = { q: squareQuad(img.width / 2, img.height / 2, side), s: -1 }
    const d = Math.max(2, side * step), pad = side * 0.46
    for (const angle of angles) for (let cy = pad; cy <= img.height - pad + 1; cy += d) for (let cx = pad; cx <= img.width - pad + 1; cx += d) {
      const q = squareQuad(cx, cy, side, angle), s = scene.score(q)
      if (s > top.s) top = { q, s }
    }
    tops.push(top)
  }
  return tops.sort((a, b) => b.s - a.s)
}

/** One camera frame, searched all over. `guide` is the side of the on-screen frame in pixels. Pass the last quad to track it. */
export function detectFace(img: Pixels, guide = img.width / ROI_SCALE, last?: Quad): FaceReading {
  const scene = new Scene(img)
  if (last) {
    const r = read(img, scene, scene.refine(last), guide)
    if (r.found) return r
  }
  let best: FaceReading | undefined
  const lines = (r: FaceReading) => (r.found ? 100 : 0) + r.flat + r.inner + r.outer
  for (const t of sweep(img, scene, guide * 0.4, Math.min(img.width, img.height), 1.1, 0.075, [0, 0.13, -0.13]).slice(0, 7)) {
    const r = read(img, scene, scene.refine(t.q), guide)
    if (!best || lines(r) > lines(best)) best = r
    if (best.clean && best.found) break
  }
  // Lined up but one row or column off looks almost right: see whether a neighbouring place is better.
  for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const q = best!.quad, dx = [(q[2] - q[0]) / 3, (q[3] - q[1]) / 3], dy = [(q[6] - q[0]) / 3, (q[7] - q[1]) / 3]
    const r = read(img, scene, scene.refine(q.map((c, i) => c + u * dx[i % 2] + v * dy[i % 2])), guide)
    const gain = lines(r) - lines(best!)
    if (gain > 0 || (gain === 0 && scene.score(r.quad) > scene.score(best!.quad))) best = r
  }
  return best!
}

/** Find the face anywhere in a still photo. Slower and wider than detectFace. */
export function locateFace(img: Pixels): FaceReading {
  const scene = new Scene(img), small = Math.min(img.width, img.height)
  const tops = sweep(img, scene, small * 0.28, small, 1.07, 0.04, [0, 0.12, -0.12])
  const reads = tops.slice(0, 4).map((t) => read(img, scene, scene.refine(t.q), small))
  return reads.find((r) => r.found) ?? reads[0]
}

/**
 * Takes a side as soon as a few frames in a row read the same nine colours. The cube may keep moving:
 * agreement is about colours, not position. A less clean fit has to agree for longer.
 */
export class AgreementTracker {
  private frames: { colors: RGB[]; labels: string; clean: boolean }[] = []
  private since = 0
  private misses = 0

  reset(): void { this.frames = []; this.misses = 0 }

  /** `labels` are the nine colours by name. `care` multiplies the frames needed. Colours are medians over the frames that agreed. */
  push(r: FaceReading, labels: string, now: number, care = 1): { progress: number; colors: RGB[] | null } {
    if (!r.found) {
      if (++this.misses > 3) this.reset()
      return { progress: 0, colors: null }
    }
    this.misses = 0
    const last = this.frames[this.frames.length - 1]
    if (last && last.labels !== labels) this.frames = []
    if (!this.frames.length) this.since = now
    this.frames.push({ colors: r.colors, labels, clean: r.clean })
    const need = (this.frames.filter((f) => f.clean).length >= 3 ? 3 : 7) * care
    const progress = Math.min(1, this.frames.length / need, (now - this.since) / (110 * care))
    if (progress < 1) return { progress, colors: null }
    const mid = (v: number[]) => v.sort((x, y) => x - y)[v.length >> 1]
    const colors = r.colors.map((_, t) => [0, 1, 2].map((k) => mid(this.frames.map((f) => f.colors[t][k]))) as unknown as RGB)
    this.reset()
    return { progress: 1, colors }
  }
}
