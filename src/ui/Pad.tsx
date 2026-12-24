import { useEffect, useState } from 'react'
import type { Move } from '../core/cube'
import { Icon } from './Icon'

const FACES: Move[] = ['U', 'D', 'L', 'R', 'F', 'B']

/** Buttons and keys that turn the cube on screen. */
export function Pad({ turn, undo, reset, canUndo, disabled = false, resetLabel = 'Reset' }: { turn: (m: Move) => void; undo: () => void; reset: () => void; canUndo: boolean; disabled?: boolean; resetLabel?: string }) {
  const [prime, setPrime] = useState(false)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || (e.target as HTMLElement).closest('input,textarea,select')) return
      const k = e.key.toLowerCase()
      if (/^[urfdlbmesxyz]$/.test(k)) turn((/[urfdlbmes]/.test(k) ? k.toUpperCase() : k) + (e.shiftKey ? "'" : ''))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [turn])
  return (
    <div className="pad" role="group" aria-label="Turn a face">
      {FACES.map((f) => <button key={f} onClick={() => turn(f + (prime ? "'" : ''))} disabled={disabled}>{f}{prime ? "'" : ''}</button>)}
      <button className="mod" aria-pressed={prime} onClick={() => setPrime(!prime)}>Reverse</button>
      <button className="mod" onClick={undo} disabled={!canUndo || disabled}><Icon name="undo" />Undo</button>
      <button className="mod" onClick={reset} disabled={disabled}>{resetLabel}</button>
    </div>
  )
}

export const PlayTabs = ({ on }: { on: 'free' | 'challenges' }) => (
  <nav className="tabs" aria-label="Play">
    <a href="#play" aria-current={on === 'free' ? 'page' : undefined}>Free play</a>
    <a href="#play/challenges" aria-current={on === 'challenges' ? 'page' : undefined}>Challenges</a>
  </nav>
)
