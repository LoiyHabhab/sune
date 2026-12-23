const PATHS = {
  play: 'M8 5.5v13l10.5-6.5z', pause: 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z', next: 'M9 5l7 7-7 7', prev: 'M15 5l-7 7 7 7', start: 'M7 5v14M18 5l-7 7 7 7',
  again: 'M5 12a7 7 0 1 0 2.2-5.1M5 4.5V8h3.5', undo: 'M8 5L4 9l4 4M4 9h10a5 5 0 0 1 0 10h-4', back: 'M19 12H5M11 6l-6 6 6 6',
} as const
export function Icon({ name }: { name: keyof typeof PATHS }) {
  const solid = name === 'play' || name === 'pause'
  return <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill={solid ? 'currentColor' : 'none'} stroke={solid ? 'none' : 'currentColor'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={PATHS[name]} /></svg>
}
