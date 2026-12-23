import * as THREE from 'three'
import {
  SOLVED, STICKERS, applyMove, moveFromSpec, movePerm, moveSpec,
  type Axis, type Face, type Facelets, type Move, type MoveSpec,
} from '../core/cube'
import { BODY_SLOTS, KINDS, SHELL_SLOTS, bodyGeometry, shellGeometry, type Slot } from './geometry'
import { HintArrow } from './hint'
import { buildEnvironment, groundShadow, keyLight } from './studio'

export interface CubeViewOptions {
  /** Drag a sticker to turn its layer, drag the background to orbit. When false, a high-quality view still orbits; a low one is inert. */
  interactive?: boolean
  /** After a user drag lands. `state` is already updated. */
  onMove?: (move: Move) => void
  /** 'low' = small case thumbnails and mini views. */
  quality?: 'high' | 'low'
  /** Defaults to the system setting. */
  reducedMotion?: boolean
}

const COLORS: Record<string, THREE.Color> = Object.fromEntries(
  Object.entries({ U: '#ececea', R: '#c60e26', F: '#009a48', D: '#ffd600', L: '#f65a00', B: '#0a47c4', '.': '#777a80' })
    .map(([k, v]) => [k, new THREE.Color(v)]),
)
const MUTED = new THREE.Color('#5d6066')
const AXES: Record<Axis, { index: 0 | 1 | 2; vector: THREE.Vector3 }> = {
  x: { index: 0, vector: new THREE.Vector3(1, 0, 0) },
  y: { index: 1, vector: new THREE.Vector3(0, 1, 0) },
  z: { index: 2, vector: new THREE.Vector3(0, 0, 1) },
}
const QUARTER = Math.PI / 2
const deg = (d: number) => (d * Math.PI) / 180
const VIEWS: Record<'default' | 'top' | Face, { yaw: number; pitch: number }> = {
  default: { yaw: deg(-39), pitch: deg(29) },
  top: { yaw: deg(-28), pitch: deg(56) },
  F: { yaw: 0, pitch: 0 },
  R: { yaw: deg(-90), pitch: 0 },
  B: { yaw: deg(180), pitch: 0 },
  L: { yaw: deg(90), pitch: 0 },
  U: { yaw: 0, pitch: deg(90) },
  D: { yaw: 0, pitch: deg(-90) },
}
const PITCH_LIMIT = deg(78)
const FOV = 26
const FIT_RADIUS = 2.62
const MAX_PIXELS = 2.4e6
/** Decay rate (1/ms) of the critically damped spring that seats a layer. */
const SEAT = 0.034

interface Turn {
  spec: MoveSpec
  move: Move
  /** Hermite segment: from `a0` at time `t0` with velocity `v0`, to `a1` at `t1` with velocity `v1`. Radians, ms. */
  t0: number; t1: number; a0: number; a1: number; v0: number; v1: number
  chained: boolean
  resolve: () => void
}
interface Drag { spec: MoveSpec; angle: number }
/** Spring residue: offset from a rest position, decaying to zero. */
interface Spring { spec: MoveSpec; t0: number; x: number; v: number; target: number }
interface Tween { t0: number; ms: number; yaw0: number; pitch0: number; yaw1: number; pitch1: number }
type Gesture =
  | { kind: 'press'; id: number; x: number; y: number; time: number; point: THREE.Vector3; normal: THREE.Vector3 }
  | { kind: 'turn'; id: number; x: number; y: number; dirX: number; dirY: number; perPixel: number; velocity: number; time: number }
  | { kind: 'orbit'; id: number; x: number; y: number; time: number }
  | { kind: 'pinch'; distance: number; zoom: number }

const springAt = (s: Spring, now: number) => {
  const t = Math.max(0, now - s.t0)
  return (s.x + (s.v + SEAT * s.x) * t) * Math.exp(-SEAT * t)
}
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2)
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** The stock clearcoat takes far more light from the layer below at grazing angles than it gives back, which draws a grey line round every silhouette. */
function softenRim(m: THREE.Material) {
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(/(vec3 Fcc = [^;]+;)/, `$1
      Fcc = min(Fcc, vec3(.12));
      outgoingLight *= 1. - .3 * pow(1. - dotNVcc, 4.); // a soft shade across the far bevel, so white still ends against a white page`)
  }
}

/** Concentric turning tracks on the hidden faces, seen only while a layer is open. Drawn in the shader, no geometry. */
function machineTracks(m: THREE.MeshStandardMaterial) {
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCube; varying vec3 vCubeNormal;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vCube = (instanceMatrix * vec4(position, 1.)).xyz; vCubeNormal = mat3(instanceMatrix) * normal;
        #else
          vCube = position; vCubeNormal = vec3(0.);
        #endif`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vCube; varying vec3 vCubeNormal;
        float track(float r, float at, float w) { float a = fwidth(r); return 1. - smoothstep(w, w + a * 1.5, abs(r - at)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 an = abs(vCubeNormal);
        float r = an.x > .99 ? length(vCube.yz) : an.y > .99 ? length(vCube.xz) : an.z > .99 ? length(vCube.xy) : 0.;
        diffuseColor.rgb *= 1. + 1.1 * smoothstep(1.52, 1.53, r) * (1. - smoothstep(1.77, 1.78, r)) - .75 * (track(r, 1.52, .012) + track(r, 1.78, .012));`)
  }
}

export class CubeView {
  private facelets: Facelets = SOLVED
  private readonly high: boolean
  private readonly reduced: boolean
  private readonly onMove?: (move: Move) => void
  private interactive: boolean

  private readonly canvas = document.createElement('canvas')
  private renderer: THREE.WebGLRenderer | null = null
  private environment: THREE.WebGLRenderTarget | null = null
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 1, 60)
  /** Orbit. The camera is fixed and this turns, so lighting stays put relative to the viewer. */
  private readonly stage = new THREE.Group()
  private readonly cube = new THREE.Group()
  private readonly ground = groundShadow()
  private readonly hint = new HintArrow()
  private readonly key: THREE.DirectionalLight
  private readonly shells: { mesh: THREE.InstancedMesh; stickers: number[] }[] = []
  private readonly bodies: { mesh: THREE.InstancedMesh; slots: Slot[] }[] = []
  private readonly disposables: { dispose(): void }[] = []

  /** Animation clock in ms. Advances only while frames run, so a hidden tab pauses rather than jumps. */
  private clock = 0
  private lastFrame = 0
  private raf = 0
  private dirty = true
  private onScreen = true
  private lost = false
  private disposed = false

  private queue: { move: Move; ms: number; resolve: () => void }[] = []
  private turn: Turn | null = null
  private landed = { at: -1e9, chained: false }
  private drag: Drag | null = null
  /** A released drag on its way to `target`; becomes a move when it arrives. */
  private release: Spring | null = null
  private seat: Spring | null = null

  private yaw = VIEWS.default.yaw
  private pitch = VIEWS.default.pitch
  private zoom = 1
  private spin = { yaw: 0, pitch: 0 }
  private tween: Tween | null = null
  private party = -1

  private mute = new Float32Array(54)
  private muteTarget = new Float32Array(54)
  private hintMove: Move | null = null
  private hintShown = 0
  private hintFrom = 0

  private gesture: Gesture | null = null
  private readonly pointers = new Map<number, { x: number; y: number }>()
  private readonly abort = new AbortController()
  private readonly resize: ResizeObserver
  private readonly sight: IntersectionObserver

  constructor(private readonly host: HTMLElement, opts: CubeViewOptions = {}) {
    this.high = opts.quality !== 'low'
    this.interactive = opts.interactive ?? false
    this.onMove = opts.onMove
    this.reduced = opts.reducedMotion ?? matchMedia('(prefers-reduced-motion: reduce)').matches

    this.canvas.style.cssText = 'display:block;width:100%;height:100%;outline:none;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent'
    this.canvas.setAttribute('role', 'img')
    this.canvas.setAttribute('aria-label', '3D cube')
    host.appendChild(this.canvas)

    this.key = keyLight(this.high)
    this.build()
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, powerPreference: this.high ? 'high-performance' : 'default' })
      // Khronos neutral keeps base colours true; filmic curves pull red towards orange and yellow towards white.
      this.renderer.toneMapping = THREE.NeutralToneMapping
      this.renderer.shadowMap.enabled = this.high
      this.renderer.shadowMap.type = THREE.PCFShadowMap
      this.renderer.shadowMap.autoUpdate = false
      this.light()
    } catch {
      // No WebGL: the state and queue keep working so the page around the cube does too.
      this.renderer = null
      this.canvas.setAttribute('aria-label', '3D cube (this browser cannot show it: WebGL is unavailable)')
    }
    this.listen()
    this.resize = new ResizeObserver(() => { if (this.fit()) this.render() })
    this.resize.observe(host)
    this.sight = new IntersectionObserver((entries) => {
      this.onScreen = entries[entries.length - 1].isIntersecting
      if (this.onScreen && this.dirty) this.wake()
    })
    this.sight.observe(host)
    this.fit()
    this.setInteractive(this.interactive)
    this.paint()
    this.pose()
    this.wake()
  }

  // ---------------------------------------------------------------- public API

  get state(): Facelets { return this.facelets }

  setState(s: Facelets): void {
    if (!/^[URFDLB.]{54}$/.test(s)) throw new Error('A cube state is 54 of U R F D L B or "."')
    const waiting = [...(this.turn ? [this.turn] : []), ...this.queue]
    this.turn = this.drag = this.release = this.seat = null
    this.queue = []
    if (this.gesture?.kind === 'turn') this.gesture = null
    this.facelets = s
    this.paint()
    this.pose()
    this.wake()
    waiting.forEach((t) => t.resolve())
  }

  async play(move: Move, ms?: number): Promise<void> {
    const half = Math.abs(moveSpec(move).quarters) === 2 // throws on an unknown token
    if (this.disposed) return
    let time = ms ?? (half ? 420 : 300)
    if (this.reduced) time = Math.min(time, 160)
    return new Promise((resolve) => {
      this.queue.push({ move, ms: Math.max(0, time), resolve })
      if (this.turn) this.carryThrough(this.turn)
      else this.next()
      this.wake()
    })
  }

  finishNow(): void {
    if (this.drag) this.letGo(0)
    if (this.gesture?.kind === 'turn') this.gesture = null
    this.landRelease()
    const done: (() => void)[] = []
    if (this.turn) {
      done.push(this.turn.resolve)
      this.advance(this.turn.move)
      this.turn = null
    }
    // A queued turn may be waiting on a drag that onMove listeners have just replaced; take whatever is there now.
    for (const q of this.queue.splice(0)) { done.push(q.resolve); this.advance(q.move) }
    this.seat = null
    this.landed.chained = false
    this.paint()
    this.pose()
    this.wake()
    done.forEach((f) => f())
  }

  setInteractive(on: boolean): void {
    this.interactive = on
    if (!on && this.drag) { this.letGo(0); this.gesture = null }
    const inert = !on && !this.high
    this.canvas.style.pointerEvents = inert ? 'none' : ''
    // Without layer dragging, let a vertical swipe scroll the page past the cube.
    this.canvas.style.touchAction = on ? 'none' : 'pan-y'
    this.canvas.style.cursor = inert ? '' : 'grab'
  }

  setFocus(stickers: number[] | null): void {
    const key = (i: number) => STICKERS[i].pos.join()
    const kept = stickers && new Set(stickers.map(key))
    for (let i = 0; i < 54; i++) this.muteTarget[i] = kept && !kept.has(key(i)) ? 1 : 0
    if (this.reduced) this.mute.set(this.muteTarget)
    this.paint()
    this.wake()
  }

  showHint(move: Move | null): void {
    if (move === this.hintMove) return
    this.hint.set(move) // throws on an unknown token before anything changes
    this.hintMove = move
    this.hintShown = 0
    this.hintFrom = this.clock
    this.wake()
  }

  setView(preset: 'default' | 'top' | Face, ms = 650): void {
    const v = VIEWS[preset]
    this.gesture = this.gesture?.kind === 'orbit' ? null : this.gesture
    this.spin = { yaw: 0, pitch: 0 }
    // Shortest way round.
    const yaw1 = v.yaw + Math.round((this.yaw - v.yaw) / (2 * Math.PI)) * 2 * Math.PI
    this.tween = { t0: this.clock, ms: this.reduced ? 0 : ms, yaw0: this.yaw, pitch0: this.pitch, yaw1, pitch1: v.pitch }
    if (!this.tween.ms) this.endTween()
    this.wake()
  }

  celebrate(): void {
    this.party = this.clock
    this.wake()
  }

  snapshot(size: number): string {
    const r = this.renderer
    if (!r || this.lost || this.disposed) return ''
    this.endTween()
    this.mute.set(this.muteTarget)
    this.paint()
    this.pose()
    if (this.hintMove) { this.hintShown = 1; this.hintFrom = -1e9 }
    this.drawHint()

    // Render at twice the size and shrink, framed tightly around the cube.
    const px = Math.min(2048, Math.max(1, Math.round(size)) * 2)
    r.setPixelRatio(1)
    r.setSize(px, px, false)
    const groundWas = this.ground.visible
    this.ground.visible = false
    this.frame(1, 1)
    const reach = this.hintMove ? 1.8 : 1.5
    let x0 = 1, x1 = -1, y0 = 1, y1 = -1
    const v = new THREE.Vector3()
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? reach : -reach, i & 2 ? reach : -reach, i & 4 ? reach : -reach)
      this.toClip(v)
      x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y)
    }
    const k = 1.94 / Math.max(x1 - x0, y1 - y0)
    this.camera.projectionMatrix.premultiply(new THREE.Matrix4().set(
      k, 0, 0, (-k * (x0 + x1)) / 2, 0, k, 0, (-k * (y0 + y1)) / 2, 0, 0, 1, 0, 0, 0, 0, 1))
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert()
    r.render(this.scene, this.camera)

    const out = document.createElement('canvas')
    out.width = out.height = Math.round(px / 2)
    const g = out.getContext('2d')!
    g.imageSmoothingQuality = 'high'
    g.drawImage(this.canvas, 0, 0, out.width, out.height)
    this.ground.visible = groundWas
    if (this.fit()) this.render()
    return out.toDataURL('image/png')
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    cancelAnimationFrame(this.raf)
    this.abort.abort()
    this.resize.disconnect()
    this.sight.disconnect()
    const waiting = [...(this.turn ? [this.turn] : []), ...this.queue]
    this.turn = null
    this.queue = []
    this.disposables.forEach((d) => d.dispose())
    this.shells.forEach((s) => s.mesh.dispose())
    this.bodies.forEach((b) => b.mesh.dispose())
    this.hint.dispose()
    this.environment?.dispose()
    this.renderer?.dispose()
    this.renderer?.forceContextLoss()
    this.canvas.remove()
    waiting.forEach((t) => t.resolve())
  }

  // ---------------------------------------------------------------- scene

  private build() {
    const own = <T extends { dispose(): void }>(d: T) => { this.disposables.push(d); return d }
    const shellMaterial = own(this.high
      ? new THREE.MeshPhysicalMaterial({ roughness: 0.48, clearcoat: 0.6, clearcoatRoughness: 0.27, vertexColors: true })
      : new THREE.MeshStandardMaterial({ roughness: 0.42, vertexColors: true }))
    // Biased away from the viewer: its edge-on slivers otherwise win stray depth samples and pepper the shells with black.
    const bodyMaterial = own(new THREE.MeshStandardMaterial({ color: '#17181b', roughness: 0.5, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 8 }))
    if (this.high) { machineTracks(bodyMaterial); softenRim(shellMaterial) }
    const instanced = (g: THREE.BufferGeometry, m: THREE.Material, n: number) => {
      const mesh = new THREE.InstancedMesh(own(g), m, n)
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.frustumCulled = false
      mesh.castShadow = mesh.receiveShadow = this.high
      this.cube.add(mesh)
      return mesh
    }
    for (const kind of KINDS) {
      const stickers = SHELL_SLOTS.flatMap((s, i) => (s.kind === kind ? [i] : []))
      const mesh = instanced(shellGeometry(kind, this.high), shellMaterial, stickers.length)
      stickers.forEach((_, i) => mesh.setColorAt(i, MUTED)) // allocates instanceColor before the shader compiles
      this.shells.push({ mesh, stickers })
      const slots = BODY_SLOTS.filter((s) => s.kind === kind)
      this.bodies.push({ mesh: instanced(bodyGeometry(kind, this.high), bodyMaterial, slots.length), slots })
    }
    const core = new THREE.Mesh(own(new THREE.SphereGeometry(1.15, 24, 16)), bodyMaterial)
    this.cube.add(core)
    this.stage.add(this.cube, this.ground, this.hint.group)
    own(this.ground.geometry)
    own(this.ground.material)
    if (this.key.shadow) own(this.key.shadow)
    this.scene.add(this.stage, this.key)
  }

  private light() {
    this.environment?.dispose()
    this.environment = buildEnvironment(this.renderer!)
    this.scene.environment = this.environment.texture
    this.scene.environmentIntensity = 0.74
  }

  private paint() {
    const c = new THREE.Color()
    for (const { mesh, stickers } of this.shells) {
      stickers.forEach((s, i) => {
        c.copy(COLORS[this.facelets[s]])
        const m = this.mute[s]
        // Muted pieces keep a trace of their own colour, so they stay legible.
        if (m) c.lerp(MUTED, m * 0.8)
        mesh.setColorAt(i, c)
      })
      mesh.instanceColor!.needsUpdate = true
    }
  }

  /** Every transform is rebuilt from the rest pose plus the angles in flight, so error cannot build up. */
  private pose() {
    const moving = this.moving()
    const rot = new THREE.Matrix4(), m = new THREE.Matrix4()
    if (moving) rot.makeRotationAxis(AXES[moving.spec.axis].vector, moving.angle)
    const spread = 1 + this.bloom()
    const put = (mesh: THREE.InstancedMesh, i: number, { pos, rest }: Slot) => {
      m.copy(rest)
      if (spread !== 1) m.setPosition(pos[0] * spread, pos[1] * spread, pos[2] * spread)
      if (moving && moving.spec.layers.includes(pos[AXES[moving.spec.axis].index])) m.premultiply(rot)
      mesh.setMatrixAt(i, m)
    }
    for (const { mesh, stickers } of this.shells) {
      stickers.forEach((s, i) => put(mesh, i, SHELL_SLOTS[s]))
      mesh.instanceMatrix.needsUpdate = true
    }
    for (const { mesh, slots } of this.bodies) {
      slots.forEach((s, i) => put(mesh, i, s))
      mesh.instanceMatrix.needsUpdate = true
    }
    this.dirty = true
  }

  private moving(): { spec: MoveSpec; angle: number } | null {
    if (this.drag) return this.drag
    if (this.turn) return { spec: this.turn.spec, angle: this.angleOf(this.turn) }
    if (this.release) return { spec: this.release.spec, angle: this.release.target * QUARTER + springAt(this.release, this.clock) }
    if (this.seat) return { spec: this.seat.spec, angle: springAt(this.seat, this.clock) }
    return null
  }

  // ---------------------------------------------------------------- sizing and drawing

  /** Match the drawing buffer to the host. True if there is something to draw into. */
  private fit(): boolean {
    const w = this.host.clientWidth, h = this.host.clientHeight
    if (!this.renderer || this.disposed || !w || !h) return false
    // Ordinary screens get 2x supersampling: MSAA alone leaves steps on near-horizontal edges and none on highlights.
    const dpr = devicePixelRatio || 1
    const ratio = Math.min(dpr < 1.5 ? dpr * 2 : dpr, 2, Math.sqrt(MAX_PIXELS / (w * h)))
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(w, h, false)
    this.frame(w / h, this.zoom)
    this.dirty = true
    return true
  }

  private frame(aspect: number, zoom: number) {
    const half = Math.atan(Math.tan(deg(FOV / 2)) * Math.min(1, aspect))
    this.camera.aspect = aspect
    this.camera.zoom = zoom
    this.camera.position.set(0, 0, FIT_RADIUS / Math.sin(half))
    this.camera.updateProjectionMatrix()
    this.camera.updateMatrixWorld()
    this.orient()
  }

  private orient() {
    let yaw = this.yaw, lift = 0
    if (this.party >= 0 && !this.reduced) {
      const t = clamp((this.clock - this.party) / PARTY_MS, 0, 1)
      yaw += ease(t) * 2 * Math.PI
      lift = Math.sin(Math.PI * Math.min(1, t * 1.15)) ** 2 * 0.16
    }
    this.stage.rotation.set(this.pitch, yaw, 0)
    this.cube.position.y = lift
    this.ground.material.uniforms.spread.value = 1 + lift
    this.stage.updateMatrixWorld()
  }

  private bloom(): number {
    if (this.party < 0 || this.reduced) return 0
    const t = clamp((this.clock - this.party) / PARTY_MS, 0, 1)
    return 0.1 * Math.sin(Math.PI * t) ** 2
  }

  private drawHint() {
    const inverse = this.stage.quaternion.clone().invert()
    const t = this.hintShown
    this.hint.update(
      new THREE.Vector3(0, 0, 1).applyQuaternion(inverse),
      new THREE.Vector3(0.35, 1, 0).normalize().applyQuaternion(inverse),
      this.reduced ? Math.ceil(t) : 1 - (1 - t) ** 3)
    this.hint.setOpacity(Math.min(1, t * 2.5))
  }

  private render() {
    if (!this.renderer || this.lost || this.disposed) return
    this.orient()
    this.drawHint()
    // Layers only shade each other while one is out of line, so the shadow pass runs only then, and fades in with it.
    const angle = this.moving()?.angle ?? 0
    const open = Math.min(1, Math.abs(Math.sin(2 * angle)) * 2.5)
    this.key.shadow.intensity = open * SHADOW
    this.renderer.shadowMap.needsUpdate = this.high && open > 0
    this.renderer.toneMappingExposure = this.party >= 0
      ? 0.96 + 0.1 * Math.sin(Math.PI * clamp((this.clock - this.party) / PARTY_MS, 0, 1)) ** 2 : 0.96
    this.renderer.render(this.scene, this.camera)
    this.dirty = false
  }

  // ---------------------------------------------------------------- frame loop, runs only while something moves

  private wake() {
    this.dirty = true
    if (!this.raf && !this.disposed) {
      this.lastFrame = 0
      this.raf = requestAnimationFrame(this.tick)
    }
  }

  private readonly tick = (now: number) => {
    this.raf = 0
    const dt = this.lastFrame ? clamp(now - this.lastFrame, 0, 100) : 1000 / 60
    this.lastFrame = now
    this.clock += dt
    const busy = this.step(dt)
    if (this.disposed) return
    if (this.dirty && this.onScreen && this.host.clientWidth) this.render()
    // step() can run a listener that already asked for a frame.
    if (busy && !this.raf) this.raf = requestAnimationFrame(this.tick)
  }

  private step(dt: number): boolean {
    let busy = false
    const wasMoving = !!this.moving()
    if (this.release && this.clock > this.release.t0 && Math.abs(springAt(this.release, this.clock)) < deg(1.5)) {
      this.landRelease()
      if (this.disposed) return false
    }
    while (this.turn && this.clock >= this.turn.t1) this.land(this.turn)
    if (this.seat && this.clock - this.seat.t0 > 260) this.seat = null
    if (!this.turn) this.next()
    if (wasMoving || this.moving()) this.pose()
    busy ||= !!(this.turn || this.release || this.seat)

    if (this.tween) {
      const { t0, ms, yaw0, yaw1, pitch0, pitch1 } = this.tween
      const t = (this.clock - t0) / ms
      if (t >= 1) this.endTween()
      else {
        this.yaw = yaw0 + (yaw1 - yaw0) * ease(t)
        this.pitch = pitch0 + (pitch1 - pitch0) * ease(t)
      }
      this.dirty = busy = true
    } else if (this.gesture?.kind !== 'orbit' && (this.spin.yaw || this.spin.pitch)) {
      // Exact integral of an exponential decay, so the glide is the same at any frame rate.
      const k = 0.0055, decay = Math.exp(-k * dt)
      this.yaw += (this.spin.yaw * (1 - decay)) / k
      this.pitch = this.limitPitch(this.pitch + (this.spin.pitch * (1 - decay)) / k)
      this.spin.yaw *= decay
      this.spin.pitch *= decay
      if (Math.hypot(this.spin.yaw, this.spin.pitch) < 2e-5) this.spin = { yaw: 0, pitch: 0 }
      this.dirty = busy = true
    }

    if (this.party >= 0) {
      if (this.clock - this.party >= PARTY_MS) this.party = -1
      this.pose()
      busy = true
    }

    let fading = false
    for (let i = 0; i < 54; i++) {
      const gap = this.muteTarget[i] - this.mute[i]
      if (!gap) continue
      this.mute[i] = Math.abs(gap) < 0.01 ? this.muteTarget[i] : this.mute[i] + gap * (1 - Math.exp(-dt * 0.014))
      fading = true
    }
    if (fading) { this.paint(); this.dirty = busy = true }

    if (this.hintMove) {
      // The arrow describes a turn that has not happened yet: gone while a layer moves, back shortly after it stops.
      if (this.drag || this.turn || this.release) {
        this.hintFrom = this.clock + 140
        if (this.hintShown) { this.hintShown = 0; this.dirty = true }
      } else if (this.hintShown < 1) {
        this.hintShown = clamp((this.clock - this.hintFrom) / 420, 0, 1)
        this.dirty = busy = true
      }
    }
    return busy
  }

  private endTween() {
    if (!this.tween) return
    this.yaw = this.tween.yaw1
    this.pitch = this.tween.pitch1
    this.tween = null
  }

  // ---------------------------------------------------------------- turns

  /** The state string is the truth; everything visible is derived from it. */
  private advance(move: Move) {
    this.facelets = applyMove(this.facelets, move)
    const p = movePerm(move)
    this.mute = this.mute.map((_, i, a) => a[p[i]])
    this.muteTarget = this.muteTarget.map((_, i, a) => a[p[i]])
  }

  private next() {
    if (this.turn || this.drag || this.release || !this.queue.length) return
    const { move, ms, resolve } = this.queue.shift()!
    const spec = moveSpec(move)
    // Within a frame of the last landing this is one run of turns: start where that one ended, at speed.
    const chained = this.clock - this.landed.at < 40
    const t0 = chained ? this.landed.at : this.clock
    const a1 = spec.quarters * QUARTER
    const mean = a1 / Math.max(ms, 1)
    this.seat = null
    this.turn = { spec, move, resolve, t0, t1: t0 + ms, a0: 0, a1, v0: mean * (chained ? 0.85 : 0.55), v1: 0, chained }
    this.turn.v1 = mean * this.landingSpeed()
  }

  private landingSpeed(): number { return this.reduced ? 0 : this.queue.length ? 0.85 : 0.2 }

  /** Another turn was queued mid-turn: blend into arriving at speed instead of stopping. */
  private carryThrough(turn: Turn) {
    const left = turn.t1 - this.clock
    if (left < 30 || this.reduced) return
    const a = this.angleOf(turn), h = 0.5
    const v = (this.angleOf(turn, this.clock + h) - this.angleOf(turn, this.clock - h)) / (2 * h)
    if (this.clock > turn.t0 + h) Object.assign(turn, { t0: this.clock, a0: a, v0: v })
    turn.v1 = ((turn.spec.quarters * QUARTER - turn.a0) / (turn.t1 - turn.t0)) * 0.85
  }

  private angleOf(t: Turn, at = this.clock): number {
    const span = t.t1 - t.t0
    if (span <= 0 || at >= t.t1) return t.a1
    const u = Math.max(0, (at - t.t0) / span), u2 = u * u, u3 = u2 * u
    return t.a0 * (2 * u3 - 3 * u2 + 1) + t.v0 * span * (u3 - 2 * u2 + u) + t.a1 * (3 * u2 - 2 * u3) + t.v1 * span * (u3 - u2)
  }

  private land(turn: Turn) {
    this.turn = null
    this.advance(turn.move)
    this.landed = { at: turn.t1, chained: turn.chained }
    if (!this.reduced && !this.queue.length) this.seat = { spec: turn.spec, t0: turn.t1, x: 0, v: turn.v1, target: 0 }
    this.paint()
    this.pose()
    turn.resolve()
    this.next()
  }

  /** The finger left a layer: head for the nearest quarter, allowing for how fast it was going (radians/ms). */
  private letGo(velocity: number) {
    const d = this.drag
    if (!d) return
    this.drag = null
    const target = Math.round(d.angle / QUARTER + clamp((velocity * 150) / QUARTER, -0.95, 0.95))
    const v = clamp(velocity, -0.02, 0.02)
    this.release = { spec: d.spec, t0: this.clock, x: d.angle - target * QUARTER, v, target }
    if (this.reduced) this.landRelease()
    this.wake()
  }

  private landRelease() {
    const r = this.release
    if (!r) return
    this.release = null
    // Hand what is left of the motion to the seating spring. Position and speed both carry over.
    const x = springAt(r, this.clock), h = 0.5
    const v = (springAt(r, this.clock + h) - x) / h
    this.seat = this.reduced ? null : { spec: r.spec, t0: this.clock, x, v, target: 0 }
    const move = moveFromSpec(r.spec.axis, r.spec.layers, r.target)
    if (move) this.advance(move)
    this.paint()
    this.pose()
    if (move) this.onMove?.(move)
  }

  // ---------------------------------------------------------------- pointer

  private listen() {
    const on = <K extends keyof HTMLElementEventMap>(type: K, f: (e: HTMLElementEventMap[K]) => void) =>
      this.canvas.addEventListener(type, f, { signal: this.abort.signal })
    on('pointerdown', (e) => this.down(e))
    on('pointermove', (e) => this.move(e))
    on('pointerup', (e) => this.up(e, false))
    on('pointercancel', (e) => this.up(e, true))
    on('lostpointercapture', (e) => this.up(e, true))
    on('contextmenu', (e) => { if (this.gesture) e.preventDefault() })
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true }, { signal: this.abort.signal })
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false
      this.light() // render-target contents do not survive
      this.fit()
      this.wake()
    }, { signal: this.abort.signal })
    document.addEventListener('visibilitychange', () => { this.lastFrame = 0; if (!document.hidden) this.wake() }, { signal: this.abort.signal })
  }

  private down(e: PointerEvent) {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    try { this.canvas.setPointerCapture(e.pointerId) } catch { /* pointer already gone */ }
    if (this.gesture?.kind === 'turn' || this.gesture?.kind === 'pinch') return // extra fingers never disturb a turn
    if (this.pointers.size === 2) {
      this.gesture = { kind: 'pinch', distance: this.pinchDistance(), zoom: this.zoom }
      return
    }
    this.spin = { yaw: 0, pitch: 0 }
    this.tween = null
    if (this.party >= 0) { this.party = -1; this.pose(); this.wake() }
    this.canvas.style.cursor = 'grabbing'
    if (this.interactive && !this.turn && !this.queue.length) {
      this.landRelease() // a quick second turn commits the first at once
      const hit = this.disposed || this.turn || this.queue.length ? null : this.pick(e)
      if (hit) {
        this.gesture = { kind: 'press', id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp, ...hit }
        return
      }
    }
    this.gesture = { kind: 'orbit', id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp }
  }

  private move(e: PointerEvent) {
    if (!this.pointers.has(e.pointerId)) return
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const g = this.gesture
    if (!g) return
    if (g.kind === 'pinch') {
      if (this.pointers.size < 2) return
      this.zoom = clamp((g.zoom * this.pinchDistance()) / g.distance, 0.75, 1.3)
      this.camera.zoom = this.zoom
      this.camera.updateProjectionMatrix()
      this.wake()
      return
    }
    if (g.id !== e.pointerId) return
    if (g.kind === 'press') {
      const dx = e.clientX - g.x, dy = e.clientY - g.y
      if (Math.hypot(dx, dy) < (e.pointerType === 'mouse' ? 4 : 7)) return
      if (this.turn || this.queue.length) { this.gesture = { kind: 'orbit', id: g.id, x: e.clientX, y: e.clientY, time: e.timeStamp }; return }
      this.gesture = this.lockAxis(g, dx, dy, e)
      this.wake()
      return
    }
    if (g.kind === 'turn') {
      if (!this.drag) return
      const step = ((e.clientX - g.x) * g.dirX + (e.clientY - g.y) * g.dirY) * g.perPixel
      const dt = Math.max(1, e.timeStamp - g.time)
      const blend = 1 - Math.exp(-dt / 24)
      g.velocity += (step / dt - g.velocity) * blend
      g.x = e.clientX; g.y = e.clientY; g.time = e.timeStamp
      this.drag.angle += step
      this.pose()
      this.wake()
      return
    }
    // Orbit: dragging right across the canvas is about half a revolution.
    const k = Math.PI / Math.max(240, Math.min(this.host.clientWidth, this.host.clientHeight))
    const dYaw = (e.clientX - g.x) * k, dPitch = (e.clientY - g.y) * k
    const dt = Math.max(1, e.timeStamp - g.time), blend = 1 - Math.exp(-dt / 40)
    this.spin.yaw += (dYaw / dt - this.spin.yaw) * blend
    this.spin.pitch += (dPitch / dt - this.spin.pitch) * blend
    this.yaw += dYaw
    this.pitch = this.limitPitch(this.pitch + dPitch)
    g.x = e.clientX; g.y = e.clientY; g.time = e.timeStamp
    this.wake()
  }

  private up(e: PointerEvent, cancelled: boolean) {
    if (!this.pointers.delete(e.pointerId)) return
    const g = this.gesture
    if (!this.pointers.size) this.canvas.style.cursor = 'grab'
    if (!g) return
    if (g.kind === 'pinch') {
      // The finger still down carries on orbiting.
      const rest = [...this.pointers][0]
      this.gesture = rest ? { kind: 'orbit', id: rest[0], ...rest[1], time: e.timeStamp } : null
      return
    }
    if (g.id !== e.pointerId) return
    this.gesture = null
    const paused = e.timeStamp - ('time' in g ? g.time : 0) > 70
    if (g.kind === 'turn') this.letGo(paused || cancelled ? 0 : g.velocity)
    if (g.kind === 'orbit' && (paused || cancelled || this.reduced)) this.spin = { yaw: 0, pitch: 0 }
    this.wake()
  }

  private pinchDistance(): number {
    const [a, b] = [...this.pointers.values()]
    return Math.max(20, Math.hypot(a.x - b.x, a.y - b.y))
  }

  private limitPitch(p: number): number {
    // Square-on presets sit outside the drag limit; let a drag leave them without a jump.
    const limit = Math.max(PITCH_LIMIT, Math.min(Math.abs(this.pitch), QUARTER))
    return clamp(p, -limit, limit)
  }

  /** Cube-space point to clip space, in place. */
  private toClip(v: THREE.Vector3): THREE.Vector3 {
    return v.applyMatrix4(this.cube.matrixWorld).project(this.camera)
  }

  /** Where a pointer meets the cube. At rest it is a plain box, so this needs no mesh raycast. */
  private pick(e: PointerEvent): { point: THREE.Vector3; normal: THREE.Vector3 } | null {
    this.orient()
    const r = this.canvas.getBoundingClientRect()
    const ray = new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), this.camera)
    ray.ray.applyMatrix4(this.cube.matrixWorld.clone().invert())
    const half = new THREE.Vector3(1.49, 1.49, 1.49)
    const point = ray.ray.intersectBox(new THREE.Box3(half.clone().negate(), half), new THREE.Vector3())
    if (!point) return null
    const a = point.toArray().map(Math.abs)
    const k = a.indexOf(Math.max(...a))
    return { point, normal: new THREE.Vector3().setComponent(k, Math.sign(point.getComponent(k))) }
  }

  /** Of the two ways this sticker can turn, take the one whose motion on screen best matches the finger. */
  private lockAxis(g: Extract<Gesture, { kind: 'press' }>, dx: number, dy: number, e: PointerEvent): Gesture {
    this.orient()
    const r = this.canvas.getBoundingClientRect()
    const screen = (v: THREE.Vector3) => { this.toClip(v); return [(v.x * r.width) / 2, (-v.y * r.height) / 2] as const }
    const [x0, y0] = screen(g.point.clone())
    const options = (['x', 'y', 'z'] as const).filter((a) => !g.normal.getComponent(AXES[a].index)).map((axis) => {
      // Direction the surface moves for a positive turn, and how many pixels one unit of it covers.
      const tangent = new THREE.Vector3().crossVectors(AXES[axis].vector, g.normal)
      const [x1, y1] = screen(g.point.clone().addScaledVector(tangent, 0.05))
      const px = Math.hypot(x1 - x0, y1 - y0) / 0.05
      const dirX = (x1 - x0) / (px * 0.05 || 1), dirY = (y1 - y0) / (px * 0.05 || 1)
      return { axis, px, dirX, dirY, match: Math.abs(dirX * dx + dirY * dy) }
    })
    const best = options[0].match >= options[1].match ? options[0] : options[1]
    const layer = clamp(Math.round(g.point.getComponent(AXES[best.axis].index)), -1, 1)
    this.seat = null
    this.drag = { spec: { axis: best.axis, layers: [layer], quarters: 0 }, angle: 0 }
    // The surface is 1.5 from the axis, so angle = distance / 1.5 keeps the sticker under the finger.
    // On a steeply foreshortened face cap the gain, or a few pixels would fling the layer round.
    const unit = Math.max(best.px, Math.max(options[0].px, options[1].px) * 0.4)
    const perPixel = 1 / (1.5 * unit)
    // Start from the speed the finger already has, so the shortest flicks count.
    const velocity = ((best.dirX * dx + best.dirY * dy) * perPixel) / Math.max(8, e.timeStamp - g.time)
    return { kind: 'turn', id: g.id, x: e.clientX, y: e.clientY, dirX: best.dirX, dirY: best.dirY, perPixel, velocity, time: e.timeStamp }
  }

  /** For tests and tuning. */
  get stats() {
    const i = this.renderer?.info
    return { calls: i?.render.calls ?? 0, triangles: i?.render.triangles ?? 0, geometries: i?.memory.geometries ?? 0, textures: i?.memory.textures ?? 0 }
  }
}

const PARTY_MS = 1500
const SHADOW = 0.7
