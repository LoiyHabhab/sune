import { useState } from 'react'
import { averageOf, formatMs, timeOf, type SolveRecord } from './store'

const W = 320, H = 132, TOP = 8, BOTTOM = 8, SHOWN = 50
const day = (at: number) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
const nice = (ms: number) => { const s = Math.round(ms / 1000); return s < 60 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

/** Every solve as a dot and the average of five as a line, so one bad solve does not hide the trend. */
export function Progress({ solves }: { solves: SolveRecord[] }) {
  const [at, setAt] = useState<number | null>(null)
  const all = solves.filter((s) => Number.isFinite(timeOf(s))), from = Math.max(0, all.length - SHOWN), shown = all.slice(from)
  if (all.length < 3) return all.length ? <p className="note">{all.length === 1 ? 'Two more solves' : 'One more solve'} and your progress chart appears here.</p> : null
  const t = shown.map(timeOf), avg = shown.map((_, i) => averageOf(all.slice(0, from + i + 1), 5))
  const low = Math.min(...t), high = Math.max(...t), pad = Math.max((high - low) * 0.08, 500)
  const x = (i: number) => 6 + (i * (W - 12)) / (shown.length - 1), y = (ms: number) => TOP + ((high + pad - ms) / (high - low + 2 * pad)) * (H - TOP - BOTTOM)
  const line = avg.flatMap((a, i) => (a === null ? [] : [`${x(i)},${y(a)}`]))
  const first = averageOf(all.slice(0, 5), 5)!, last = averageOf(all, 5)!
  const gain = all.length >= 10 ? first - last : 0
  const move = (e: React.PointerEvent<SVGSVGElement>) => { const b = e.currentTarget.getBoundingClientRect(); setAt(Math.max(0, Math.min(shown.length - 1, Math.round((((e.clientX - b.left) / b.width) * W - 6) / ((W - 12) / (shown.length - 1)))))) }
  const best = t.indexOf(low), pick = at !== null && at < shown.length ? at : null
  return (
    <figure className="progress">
      <figcaption><b>Your progress</b><span aria-live="polite">{pick !== null ? `${day(shown[pick].at)}: ${formatMs(t[pick])}${avg[pick] !== null ? `, average ${formatMs(avg[pick]!)}` : ''}`
        : gain > 500 ? `Your average is ${nice(gain)} faster than when you started` : `Last ${shown.length} solves. Lower is faster.`}</span></figcaption>
      <div className="plot">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Chart of your last ${shown.length} solves. Best ${formatMs(low)}, slowest ${formatMs(high)}.`} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)}>
          {[high, (high + low) / 2, low].map((v) => <line key={v} className="grid" x1="0" x2={W} y1={y(v)} y2={y(v)} />)}
          {pick !== null && <line className="cross" x1={x(pick)} x2={x(pick)} y1="0" y2={H} />}
          {t.map((v, i) => <circle key={i} className={i === best ? 'best' : ''} cx={x(i)} cy={y(v)} r={i === pick || i === best ? 4.5 : shown.length > 30 ? 2.4 : 3.2} />)}
          {line.length > 1 && <polyline points={line.join(' ')} />}
        </svg>
        <span style={{ top: `${(y(high) / H) * 100}%` }}>{nice(high)}</span><span style={{ top: `${(y(low) / H) * 100}%` }}>{nice(low)}</span>
      </div>
      <ul className="key"><li><i className="dot" />Each solve</li>{line.length > 1 && <li><i className="line" />Average of 5</li>}<li><i className="dot best" />Best</li></ul>
    </figure>
  )
}
