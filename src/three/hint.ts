import * as THREE from 'three'
import { moveSpec, type Move, type MoveSpec } from '../core/cube'

/**
 * The turn arrow: a ribbon lofted along a path that hugs the turning layer. It sits on the parts of the layer
 * that face the viewer, so back, bottom and left layers read as clearly as the front. The tail lies on one face, the
 * shaft rolls over the edge, and the head always lies flat past the bend. One head is a quarter turn, two are a half. White with a dark keyline, so it reads on every sticker colour.
 */
const LIFT = 1.5 + 0.12
const ROUND = 0.36
const SIDE = 2 * (LIFT - ROUND)
const ARC = (ROUND * Math.PI) / 2
const QUARTER_PATH = SIDE + ARC
const KEYLINE = 0.05
const STEPS = 170
/** Cross-section, as [across (-1..1), inset, height]. */
const SECTION = [[-1, 0, -0.02], [-1, 0, 0.012], [-1, 0.022, 0.034], [1, -0.022, 0.034], [1, 0, 0.012], [1, 0, -0.02]] as const

const clampSlant = (v: number) => Math.min(1.45, Math.max(1, v))

interface Frame { p: THREE.Vector3; up: THREE.Vector3; across: THREE.Vector3 }

export class HintArrow {
  readonly group = new THREE.Group()
  private spec: MoveSpec | null = null
  private fill = ribbon(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, side: THREE.DoubleSide, transparent: true }))
  private line = ribbon(new THREE.MeshBasicMaterial({ color: 0x101114, toneMapped: false, side: THREE.DoubleSide, transparent: true }))
  private key = ''

  constructor() {
    this.group.add(this.line, this.fill)
    this.line.renderOrder = 1
    this.fill.renderOrder = 2
    this.group.visible = false
  }

  set(move: Move | null) {
    this.spec = move ? moveSpec(move) : null
    this.key = ''
  }

  /** `view` points from the cube to the camera, in cube space. `grow` 0..1 draws the arrow in. */
  update(view: THREE.Vector3, up: THREE.Vector3, grow: number) {
    this.group.visible = !!this.spec && grow > 0
    if (!this.spec || grow <= 0) return
    const { axis, layers, quarters } = this.spec
    const k = { x: 0, y: 1, z: 2 }[axis]
    const comp = (v: THREE.Vector3, i: number) => v.getComponent((k + i) % 3)
    const facing = Math.abs(comp(view, 0)) > 0.93
    const aim = facing ? up : view
    // Where s = 0 falls: on the edge between the two faces in view, or mid-face when only one really shows.
    const [e1, e2] = [comp(aim, 1), comp(aim, 2)]
    const flat = !facing && Math.min(Math.abs(e1), Math.abs(e2)) < 0.22 * Math.max(Math.abs(e1), Math.abs(e2))
    const raw = Math.atan2(e2, e1)
    const angle = facing ? raw : flat ? Math.round(raw / (Math.PI / 2)) * (Math.PI / 2) : (Math.floor(raw / (Math.PI / 2)) + 0.5) * (Math.PI / 2)
    const key = `${angle.toFixed(3)}|${facing}|${comp(view, 0) > 0}|${grow.toFixed(3)}|${facing || flat ? 0 : (e1 / e2).toFixed(1)}|${comp(view, 0).toFixed(1)}`
    if (key === this.key) return
    this.key = key

    const dir = Math.sign(quarters), half = Math.abs(quarters) === 2
    const level = layers.reduce((a, b) => a + b, 0) / layers.length
    const vec = (a: number, b: number, c: number) => new THREE.Vector3().setComponent(k, a).setComponent((k + 1) % 3, b).setComponent((k + 2) % 3, c)
    const towards = Math.sign(comp(view, 0)) || 1
    const onFace = facing && layers.some((l) => l === towards)
    const radius = onFace ? 1.02 : 2.32

    const frame = (s: number): Frame => {
      if (facing) {
        const a = angle + s / radius
        const c = Math.cos(a), d = Math.sin(a)
        return { p: vec(onFace ? towards * LIFT : level, c * radius, d * radius), up: vec(towards, 0, 0), across: vec(0, c, d) }
      }
      // Rounded square. s = 0 is the middle of the +e1 side, increasing with positive rotation about the axis.
      const at = (angle / (Math.PI / 2)) * QUARTER_PATH + s
      const side = Math.round(at / QUARTER_PATH)
      const local = at - side * QUARTER_PATH
      let x = LIFT, y = local, n = 0
      const over = Math.abs(local) - SIDE / 2
      if (over > 0) {
        n = (over / ROUND) * Math.sign(local)
        x = LIFT - ROUND + ROUND * Math.cos(n)
        y = Math.sign(local) * (SIDE / 2) + ROUND * Math.sin(n)
      }
      const q = (side * Math.PI) / 2
      const turn = (a: number, b: number) => [a * Math.cos(q) - b * Math.sin(q), a * Math.sin(q) + b * Math.cos(q)] as const
      const [px, py] = turn(x, y), [nx, ny] = turn(Math.cos(n), Math.sin(n))
      return { p: vec(level, px, py), up: vec(0, nx, ny), across: vec(1, 0, 0) }
    }

    const shaft = 0.12 + 0.075 * (layers.length - 1), head = shaft + 0.18
    // The face the head lies on may be seen at a slant: lengthen it to match, so the head keeps its shape on screen.
    const ahead = angle + (dir * Math.PI) / 4
    const slant = facing || flat ? 1 : clampSlant(0.68 / Math.max(0.1, e1 * Math.cos(ahead) + e2 * Math.sin(ahead)))
    const headLength = (0.44 + 0.06 * (layers.length - 1)) * slant
    const heads = half ? [0, headLength + 2 * KEYLINE] : [0] // how far each point sits behind the tip
    const headRun = heads[heads.length - 1] + headLength
    let length = half ? 3.6 : 2.5, tip = Math.max(half ? 1.5 : 1.15, ARC / 2 + 0.24 + KEYLINE + 0.05 * layers.length + headRun)
    if (facing) { length = (half ? 3.6 : 1.75) * Math.min(radius, 1.35); tip = length / 2 }
    else if (flat) { length = 2.4; tip = 1.2 }
    const slide = (1 - grow) * 0.3
    tip -= slide
    const tail = tip - length
    const neck = tip - headRun // where the shaft ends, under the rear head
    const BARB = 0.03
    const triangle = (d: number) => {
      // d: distance behind the point. Rounded point, slightly rounded barbs.
      if (d < 0 || d > headLength + BARB) return 0
      const w = head * Math.min(1, d / headLength) + 0.03 * Math.sqrt(Math.min(1, d / 0.05)) * Math.max(0, 1 - d / headLength)
      return d > headLength ? head * (1 - (d - headLength) / BARB) : w
    }
    const width = (s: number) => {
      if (s < tail || s > tip) return 0
      const fromTail = s - tail
      let w = s > neck + 0.1 ? 0 : fromTail < shaft ? Math.sqrt(shaft * shaft - (shaft - fromTail) ** 2) : shaft
      for (const h of heads) w = Math.max(w, triangle(tip - h - s))
      return w
    }
    // Sample exactly where the outline turns a corner, or the barbs come out ragged.
    const joints = heads.flatMap((h) => [tip - h, tip - h - 0.02, tip - h - 0.05, tip - h - headLength, tip - h - headLength - BARB])
    const round = [0, 0.05, 0.13, 0.29, 0.5, 0.75].map((f) => tail + shaft * f)
    loft(this.fill, frame, width, samples(tail, tip, [...joints, ...round]), dir, 0)
    // Keyline: the same outline grown by a constant distance.
    const grown = (s: number) => {
      let w = 0
      for (let i = -12; i <= 12; i++) {
        const o = Math.sin((i / 24) * Math.PI) * KEYLINE, at = width(s + o)
        if (at > 0) w = Math.max(w, at + Math.sqrt(Math.max(0, KEYLINE * KEYLINE - o * o)))
      }
      return w
    }
    loft(this.line, frame, grown, samples(tail - KEYLINE, tip + KEYLINE,
      [...joints.flatMap((j) => [j - KEYLINE, j - KEYLINE * 0.7, j, j + KEYLINE * 0.7, j + KEYLINE]), ...round.map((r) => r - KEYLINE)]), dir, -0.03)
  }

  setOpacity(o: number) {
    this.fill.material.opacity = this.line.material.opacity = o
  }

  dispose() {
    for (const m of [this.fill, this.line]) { m.geometry.dispose(); m.material.dispose() }
  }
}

function ribbon(material: THREE.MeshBasicMaterial) {
  const g = new THREE.BufferGeometry()
  const n = SECTION.length
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((STEPS + 1) * n * 3), 3).setUsage(THREE.DynamicDrawUsage))
  const idx: number[] = []
  for (let i = 0; i < STEPS; i++) for (let j = 0; j < n - 1; j++) {
    const a = i * n + j
    idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1)
  }
  g.setIndex(idx)
  const m = new THREE.Mesh(g, material)
  m.frustumCulled = false
  return m
}

/** STEPS + 1 ordered positions: the given corners, and an even spread between them. */
function samples(from: number, to: number, corners: number[]): number[] {
  const inside = corners.filter((c) => c > from && c < to)
  const n = STEPS - inside.length
  return [...inside, ...Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n)].sort((a, b) => a - b)
}

function loft(mesh: THREE.Mesh, frame: (s: number) => Frame, width: (s: number) => number, at: number[], dir: number, drop: number) {
  const attr = mesh.geometry.getAttribute('position') as THREE.BufferAttribute
  const v = new THREE.Vector3()
  let k = 0
  for (const s of at) {
    const f = frame(s * dir)
    const w = width(s)
    for (const [side, inset, h] of SECTION) {
      const edge = side < 0 ? Math.min(0, -w + inset) : Math.max(0, w + inset)
      v.copy(f.p).addScaledVector(f.across, edge).addScaledVector(f.up, h + drop)
      attr.setXYZ(k++, v.x, v.y, v.z)
    }
  }
  attr.needsUpdate = true
}
