/** Test pictures of cube faces: perspective tilt, uneven light, colour cast, glare, blur and noise. Dev and tests only. */
import { FACES, type Face, type Facelets } from '../src/core/cube'

export type Tri = [number, number, number]
export const PALETTES: Record<string, Record<Face, Tri>> = {
  stickers: { U: [238, 238, 234], R: [183, 18, 52], F: [0, 155, 72], D: [255, 213, 0], L: [255, 88, 0], B: [0, 70, 173] },
  stickerless: { U: [232, 234, 236], R: [210, 32, 48], F: [58, 190, 84], D: [244, 226, 60], L: [252, 128, 36], B: [28, 100, 206] },
  /** Red and orange unusually alike, as on worn or budget cubes. */
  close: { U: [230, 228, 220], R: [204, 34, 40], F: [20, 150, 80], D: [236, 206, 40], L: [226, 76, 34], B: [24, 74, 160] },
}
export const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
export const gauss = (rnd: () => number) => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd())
export const toLin = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
export const toSrgb = (v: number) => { const c = Math.min(1, Math.max(0, v)); return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055) }

export const faceTiles = (s: Facelets, face: Face) => [...s.slice(FACES.indexOf(face) * 9, FACES.indexOf(face) * 9 + 9)] as Face[]

export interface FaceShot {
  tiles: Face[]
  palette?: Record<Face, Tri>
  /** Black plastic with stickers, or colour to the edge with a thin groove. */
  body?: 'black' | 'stickerless'
  width: number
  height: number
  /** Centre and side in pixels, in-plane angle and tilt in radians. */
  cx: number; cy: number; side: number
  angle?: number; tiltX?: number; tiltY?: number
  exposure?: number
  light?: Tri
  noise?: number
  gradient?: number
  /** Glare spot centre in face units 0..1 and radius. */
  glare?: { u: number; v: number; r: number }
  background?: 'plain' | 'room'
  rnd?: () => number
}

export function renderFace(o: FaceShot): { data: Uint8ClampedArray; width: number; height: number } {
  const { width: w, height: h, tiles, palette = PALETTES.stickers, body = 'black', angle = 0, tiltX = 0, tiltY = 0 } = o
  const rnd = o.rnd ?? rng(1), light = o.light ?? [1, 1, 1], exposure = o.exposure ?? 1, noise = o.noise ?? 2, gradient = o.gradient ?? 0
  const data = new Uint8ClampedArray(w * h * 4)
  const lin = Object.fromEntries(FACES.map((f) => [f, palette[f].map(toLin)])) as Record<Face, number[]>
  const ca = Math.cos(angle), sa = Math.sin(angle), tx = Math.tan(tiltY), ty = Math.tan(tiltX), D = 3
  const half = 1 / 3 / 2, sticker = body === 'black' ? 0.86 : 0.965, round = body === 'black' ? 0.18 : 0.1
  const blocks = Array.from({ length: 40 }, () => [rnd() * w, rnd() * h, (0.05 + rnd() * 0.3) * w, (0.05 + rnd() * 0.3) * h, rnd() * 0.5, rnd() * 0.45, rnd() * 0.4])
  const SS = 2
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const sum = [0, 0, 0]
    for (let s = 0; s < SS * SS; s++) {
      const px = x + ((s % SS) + 0.5) / SS - o.cx, py = y + (Math.floor(s / SS) + 0.5) / SS - o.cy
      // Invert a pinhole view of a tilted plane: depth is 1 + (tx*X + ty*Y)/D in face units.
      const a = (px * ca + py * sa) / o.side, b = (-px * sa + py * ca) / o.side
      const k = 1 / (1 - (tx * a + ty * b) / D), u = a * k * Math.hypot(1, tx) + 0.5, v = b * k * Math.hypot(1, ty) + 0.5
      let c: number[]
      if (u < -0.012 || v < -0.012 || u > 1.012 || v > 1.012) {
        if (o.background === 'room') {
          const X = px + o.cx, Y = py + o.cy
          c = [0.34, 0.31, 0.27]
          for (const q of blocks) if (X > q[0] && X < q[0] + q[2] && Y > q[1] && Y < q[1] + q[3]) c = [q[4], q[5], q[6]]
        } else c = [0.36, 0.34, 0.31]
      } else {
        const i = Math.min(2, Math.max(0, Math.floor(u * 3))), j = Math.min(2, Math.max(0, Math.floor(v * 3)))
        const dx = Math.abs(u - (i + 0.5) / 3) / half, dy = Math.abs(v - (j + 0.5) / 3) / half
        const qx = Math.max(0, dx - (sticker - round)), qy = Math.max(0, dy - (sticker - round))
        const base = lin[tiles[j * 3 + i]]
        c = Math.hypot(qx, qy) <= round ? base : body === 'black' ? [0.012, 0.012, 0.013] : base.map((m) => m * 0.3)
        const shade = 1 + gradient * (u - 0.5 + 0.6 * (v - 0.5))
        const g = o.glare ? Math.max(0, 1 - Math.hypot(u - o.glare.u, v - o.glare.v) / o.glare.r) : 0
        c = c.map((m) => m * shade + Math.min(1, 3 * g) * 0.9)
      }
      for (let m = 0; m < 3; m++) sum[m] += c[m] * light[m] * exposure
    }
    const p = (y * w + x) * 4
    for (let m = 0; m < 3; m++) data[p + m] = toSrgb(sum[m] / (SS * SS)) + gauss(rnd) * noise
    data[p + 3] = 255
  }
  return { data, width: w, height: h }
}
