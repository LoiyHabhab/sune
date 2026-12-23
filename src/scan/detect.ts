/**
 * Is a cube face in front of the camera, and where exactly? Scores a 3x3 grid by two things a cube
 * face has and most scenes lack together: nine flat tiles, and edges along every grid line.
 */
import { sampleCentre, sampleTile, toLab, type Pixels, type RGB } from './color'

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
  return { found: accept(m) && brightness > 28, quad: q, colors, size: sideOf(q) / guide, brightness, ...m }
}

/** One camera frame. `img` is centred on the guide, whose side is `guide` pixels. Pass the last quad to track it. */
export function detectFace(img: Pixels, guide = img.width / ROI_SCALE, last?: Quad): FaceReading {
  const scene = new Scene(img)
  if (last) {
    const r = read(img, scene, scene.refine(last), guide)
    if (r.found) return r
  }
  const cx = img.width / 2, cy = img.height / 2
  let best = squareQuad(cx, cy, guide), top = scene.score(best)
  for (const angle of [0, 0.09, -0.09, 0.18, -0.18]) for (let size = 0.7; size < 1.2; size += 0.07) {
    const side = guide * size
    const reach = Math.min(guide * 0.17, (img.width - side) / 2 + 3)
    for (let dy = -reach; dy <= reach; dy += 5) for (let dx = -reach; dx <= reach; dx += 5) {
      const q = squareQuad(cx + dx, cy + dy, side, angle), s = scene.score(q)
      if (s > top) { top = s; best = q }
    }
  }
  return read(img, scene, scene.refine(best), guide)
}

/** Find the face anywhere in a still photo. Slower and wider than detectFace. */
export function locateFace(img: Pixels): FaceReading {
  const scene = new Scene(img), small = Math.min(img.width, img.height)
  const tops: { q: number[]; s: number }[] = []
  for (let side = small * 0.28; side <= small; side *= 1.07) {
    let top = { q: squareQuad(img.width / 2, img.height / 2, side), s: -1 }
    const step = Math.max(2, side * 0.04)
    for (const angle of [0, 0.12, -0.12]) {
      for (let cy = side / 2; cy <= img.height - side / 2 + 1; cy += step) for (let cx = side / 2; cx <= img.width - side / 2 + 1; cx += step) {
        const q = squareQuad(cx, cy, side, angle), s = scene.score(q)
        if (s > top.s) top = { q, s }
      }
    }
    tops.push(top)
  }
  tops.sort((a, b) => b.s - a.s)
  const reads = tops.slice(0, 4).map((t) => read(img, scene, scene.refine(t.q), small))
  return reads.find((r) => r.found) ?? reads[0]
}

const near = (a: RGB, b: RGB) => {
  const p = toLab(a), q = toLab(b)
  return Math.hypot(0.6 * (p[0] - q[0]), p[1] - q[1], p[2] - q[2]) < 0.055
}

/** Turns a stream of readings into "held still long enough", and averages the frames it saw. */
export class SteadyTracker {
  private frames: FaceReading[] = []
  private since = 0
  private misses = 0
  constructor(private readonly holdMs = 650, private readonly minFrames = 5) {}

  reset(): void { this.frames = []; this.misses = 0 }

  /** Progress 0..1; colours are per-channel medians over the steady frames once progress reaches 1. */
  push(r: FaceReading, now: number): { progress: number; colors: RGB[] | null } {
    if (!r.found) {
      if (++this.misses > 2) this.reset()
      return { progress: this.progress(now), colors: null }
    }
    this.misses = 0
    const last = this.frames[this.frames.length - 1]
    if (last) {
      const slack = sideOf(last.quad) * 0.05
      const moved = r.quad.some((v, i) => Math.abs(v - last.quad[i]) > slack)
      const same = r.colors.filter((c, i) => near(c, last.colors[i])).length >= 8
      if (moved || !same) this.reset()
    }
    if (!this.frames.length) this.since = now
    this.frames.push(r)
    if (this.frames.length > 12) this.frames.shift()
    const progress = this.progress(now)
    if (progress < 1) return { progress, colors: null }
    const mid = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1]
    const colors = r.colors.map((_, t) => [0, 1, 2].map((k) => mid(this.frames.map((f) => f.colors[t][k]))) as unknown as RGB)
    return { progress: 1, colors }
  }

  private progress(now: number): number {
    if (!this.frames.length) return 0
    return Math.min(1, (now - this.since) / this.holdMs, this.frames.length / this.minFrames)
  }
}
