import type { Facelets } from '../core/cube'

const FILL: Record<string, string> = { U: '#f7f7f4', R: '#d3202f', F: '#0f9d58', D: '#ffd21f', L: '#ff7a1a', B: '#1f5fd6', '.': 'var(--blank)' }

/** Top view with the sides folded out: the usual picture for last-layer cases. */
function TopView({ s }: { s: Facelets }) {
  const side = (x: number, y: number, w: number, h: number, c: string, k: string) => <rect key={k} x={x} y={y} width={w} height={h} rx={1.6} fill={FILL[c]} />
  const at = (i: number) => 10 + i * 27
  return <>
    {[0, 1, 2].flatMap((i) => [
      side(at(i) + 1, 2, 24, 6, s[47 - i], `b${i}`), side(at(i) + 1, 91, 24, 6, s[18 + i], `f${i}`),
      side(2, at(i) + 1, 6, 24, s[36 + i], `l${i}`), side(91, at(i) + 1, 6, 24, s[11 - i], `r${i}`),
    ])}
    {Array.from({ length: 9 }, (_, i) => <rect key={i} x={at(i % 3)} y={at(Math.floor(i / 3))} width={26} height={26} rx={4} fill={FILL[s[i]]} />)}
  </>
}

/** Corner view showing the top, front and right faces: used for first-two-layers cases. */
function CornerView({ s }: { s: Facelets }) {
  const O = [50, 49], X = [14.2, -7.6], Z = [-14.2, -7.6], Y = [0, 15.6]
  const quad = (o: number[], a: number[], b: number[], i: number, j: number, c: string, k: string) => {
    const g = 0.05
    const pts = [[i + g, j + g], [i + 1 - g, j + g], [i + 1 - g, j + 1 - g], [i + g, j + 1 - g]].map(([u, v]) => `${o[0] + a[0] * u + b[0] * v},${o[1] + a[1] * u + b[1] * v}`)
    return <polygon key={k} points={pts.join(' ')} fill={FILL[c]} stroke={FILL[c]} strokeWidth={1.4} strokeLinejoin="round" />
  }
  return <>{Array.from({ length: 9 }, (_, n) => {
    const r = Math.floor(n / 3), c = n % 3
    return [quad(O, X, Z, c, 2 - r, '.', `x${n}`) && quad(O, Z, X, 2 - c, 2 - r, s[n], `u${n}`), quad(O, Z, Y, 2 - c, r, s[18 + n], `f${n}`), quad(O, X, Y, c, r, s[9 + n], `r${n}`)]
  })}</>
}

export function Diagram({ state, view }: { state: Facelets; view: 'top' | 'corner' }) {
  return <svg className="diagram" viewBox="0 0 99 99" aria-hidden="true">{view === 'top' ? <TopView s={state} /> : <CornerView s={state} />}</svg>
}
