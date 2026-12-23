import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { STICKERS, type Vec3 } from '../core/cube'

/**
 * Stickerless construction. Every cubie is a dark body carrying one coloured shell per outer face. A shell is one
 * face of a rounded box: it rolls over its edges and, on the outside of the cube, ends exactly on the mitre plane where
 * the next shell begins. Neighbouring shells share those points, so two colours meet cleanly on one soft radius.
 */
export type Kind = 'corner' | 'edge' | 'center'
export const KINDS: readonly Kind[] = ['corner', 'edge', 'center']

const HALF = 0.4925 // shell half-size; neighbours are 1 apart, so the gap is 0.015
const BEVEL = 0.12 // one radius everywhere: highlights run along an edge and round a corner without a kink
const PILLOW = 0.15 // slope gained per unit from the middle of a face, so highlights roll instead of switching on and off
/** In-plane radius of the corners that point at the middle of a face. */
const INNER_RADIUS: Record<Kind, number> = { corner: 0.19, edge: 0.17, center: 0.225 }

export function shellGeometry(kind: Kind, high: boolean): THREE.BufferGeometry {
  // Canonical shell faces +z. Corner shells have cube edges at +x and +y, edge shells at +y.
  const outerX = kind === 'corner', outerY = kind !== 'center'
  const arcSteps = high ? 8 : 4
  const bevelSteps = high ? 6 : 3
  const sideSteps = kind === 'center' ? (high ? 8 : 4) : 1

  // Walk the outline counter-clockwise: per point, the arc centre, arc radius and outward angle.
  const outline: { cx: number; cy: number; r: number; phi: number }[] = []
  const corners = ([[1, 1], [-1, 1], [-1, -1], [1, -1]] as const).map(([sx, sy]) => {
    const touchesEdge = (outerX && sx > 0) || (outerY && sy > 0)
    const r = touchesEdge ? BEVEL : INNER_RADIUS[kind]
    return { cx: sx * (HALF - r), cy: sy * (HALF - r), r }
  })
  corners.forEach((c, k) => {
    for (let i = 0; i <= arcSteps; i++) outline.push({ ...c, phi: ((k + i / arcSteps) * Math.PI) / 2 })
    const n = corners[(k + 1) % 4]
    const phi = ((k + 1) * Math.PI) / 2
    for (let i = 1; i < sideSteps; i++) {
      const t = i / sideSteps
      outline.push({ cx: c.cx + (n.cx - c.cx) * t, cy: c.cy + (n.cy - c.cy) * t, r: c.r + (n.r - c.r) * t, phi })
    }
  })
  const n = outline.length
  const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = []
  const ring = (f: (o: (typeof outline)[number]) => { p: number[]; n: number[]; shade: number }) => {
    for (const o of outline) {
      const v = f(o)
      pos.push(...v.p); nor.push(...v.n); col.push(v.shade, v.shade, v.shade)
    }
  }
  type Point = (typeof outline)[number]
  const onBevel = (o: Point, theta: number) => {
    const sin = Math.sin(theta), cos = Math.cos(theta), x = Math.cos(o.phi), y = Math.sin(o.phi)
    const r = o.r - BEVEL * (1 - sin)
    return { p: [o.cx + r * x, o.cy + r * y, HALF - BEVEL * (1 - cos)], n: [sin * x, sin * y, cos] }
  }
  // Roll until the mitre plane (x = z or y = z) on outer edges, or until vertical beside a neighbour.
  const stops = new Map(outline.map((o) => {
    let lo = 0, hi = Math.PI / 2
    const past = (t: number) => { const [x, y, z] = onBevel(o, t).p; return Math.max(outerX ? x : -1, outerY ? y : -1) >= z }
    if (!past(hi)) return [o, hi]
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (past(m)) hi = m; else lo = m }
    return [o, hi]
  }))
  const stop = (o: Point) => stops.get(o)!
  const crown = (p: number[]) => [p[0] * PILLOW, p[1] * PILLOW, 1]

  // Outside in: a short wall that sinks into the body beside a neighbour (nothing on a mitre), bevel, crowned face.
  ring((o) => {
    const e = onBevel(o, stop(o))
    const down = Math.max(0, Math.sin(stop(o)) - 0.8) * 0.2
    return { p: [e.p[0], e.p[1], e.p[2] - down], n: e.n, shade: down ? 0.5 : 0.7 }
  })
  for (let i = bevelSteps; i >= 0; i--) {
    const t = i / bevelSteps
    ring((o) => {
      const theta = stop(o) * t
      const e = onBevel(o, theta)
      // Let the crown fade out across the bevel, so no crease shows where the flat begins to roll.
      const c = crown(e.p)
      const n = i ? e.n.map((v, k) => v + (k < 2 ? c[k] * (1 - t) : 0)) : c
      return { p: e.p, n, shade: 1 - 0.3 * Math.max(0, theta / (Math.PI / 2) - 0.7) / 0.3 }
    })
  }
  if (kind === 'center') {
    // The centre cap: a hairline ring where the cap lifts out for tensioning.
    const circle = (rho: number, depth: number, tilt: number, shade: number) => ring((o) => {
      const e = onBevel(o, 0)
      const a = Math.atan2(e.p[1], e.p[0])
      return { p: [rho * Math.cos(a), rho * Math.sin(a), HALF - depth], n: [Math.sin(tilt) * Math.cos(a), Math.sin(tilt) * Math.sin(a), Math.cos(tilt)], shade }
    })
    circle(0.292, 0, 0.02, 1)
    circle(0.289, 0, -0.5, 0.95)
    circle(0.282, 0.008, -0.6, 0.6)
    circle(0.275, 0.008, 0.6, 0.6)
    circle(0.268, 0, 0.5, 0.95)
    circle(0.265, 0, 0.05, 1)
  } else {
    // Gather each corner's arc to one point before crossing the face, so no needle-thin triangles span it: under
    // multisampling those shade from extrapolated values and leave stray dark pixels.
    ring((o) => ({ p: [o.cx, o.cy, HALF], n: crown([o.cx, o.cy]), shade: 1 }))
  }
  const rings = pos.length / 3 / n
  const centre = pos.length / 3
  pos.push(0, 0, HALF); nor.push(0, 0, 1); col.push(1, 1, 1)
  const at = (i: number) => pos.slice(i * 3, i * 3 + 3)
  const apart = (i: number, j: number) => { const p = at(i), q = at(j); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > 1e-6 }
  const add = (a: number, b: number, c: number) => { if (apart(a, b) && apart(b, c) && apart(c, a)) idx.push(a, b, c) }
  for (let r = 0; r < rings; r++) for (let i = 0; i < n; i++) {
    const a = r * n + i, b = r * n + ((i + 1) % n)
    if (r === rings - 1) add(a, b, centre)
    else { add(a, b, b + n); add(a, b + n, a + n) }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setIndex(idx)
  g.normalizeNormals()
  return g
}

/** Dark body: flush with its neighbours inside the cube so nothing is see-through, recessed under the shells outside. */
export function bodyGeometry(kind: Kind, high: boolean): THREE.BufferGeometry {
  const recess = 0.09
  const outer = kind === 'corner' ? [1, 1, 1] : kind === 'edge' ? [1, 1, 0] : [0, 0, 1]
  const size = outer.map((o) => 1 - o * recess)
  const g = new RoundedBoxGeometry(size[0], size[1], size[2], high ? 3 : 1, 0.07)
  g.translate((-outer[0] * recess) / 2, (-outer[1] * recess) / 2, (-outer[2] * recess) / 2)
  return g
}

const BODY_HOME: Record<Kind, Vec3> = { corner: [1, 1, 1], edge: [1, 1, 0], center: [0, 0, 1] }
const SHELL_HOME: Record<Kind, Vec3> = { corner: [1, 1, 1], edge: [0, 1, 1], center: [0, 0, 1] }

/** The 24 orientations of a cube. */
const ORIENTATIONS: THREE.Matrix4[] = []
for (const p of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) for (let s = 0; s < 8; s++) {
  const cols = p.map((axis, i) => new THREE.Vector3().setComponent(axis, s & (1 << i) ? -1 : 1))
  const m = new THREE.Matrix4().makeBasis(cols[0], cols[1], cols[2])
  if (m.determinant() > 0) ORIENTATIONS.push(m)
}
const same = (a: THREE.Vector3, b: Vec3) => Math.abs(a.x - b[0]) + Math.abs(a.y - b[1]) + Math.abs(a.z - b[2]) < 1e-6
const orient = (pairs: [Vec3, Vec3][]): THREE.Matrix4 =>
  ORIENTATIONS.find((m) => pairs.every(([from, to]) => same(new THREE.Vector3(...from).applyMatrix4(m), to)))!

const kindOf = (pos: Vec3): Kind => (['center', 'edge', 'corner'] as const)[pos.filter(Boolean).length - 1]

/** Where one instance sits when the cube is at rest. */
export interface Slot { kind: Kind; pos: Vec3; rest: THREE.Matrix4 }
const place = (kind: Kind, pos: Vec3, pairs: [Vec3, Vec3][]): Slot =>
  ({ kind, pos, rest: orient(pairs).clone().setPosition(pos[0], pos[1], pos[2]) })

/** One shell per sticker, indexed like the state string. */
export const SHELL_SLOTS: readonly Slot[] = STICKERS.map((s) => {
  const kind = kindOf(s.pos)
  return place(kind, s.pos, [[SHELL_HOME[kind], s.pos], [[0, 0, 1], s.normal]])
})
export const BODY_SLOTS: readonly Slot[] = [...new Map(STICKERS.map((s) => [s.pos.map((v) => v + 0).join(), s.pos])).values()]
  .map((pos) => place(kindOf(pos), pos, [[BODY_HOME[kindOf(pos)], pos]]))
