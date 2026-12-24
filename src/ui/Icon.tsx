const PATHS = {
  play: 'M8 5.5v13l10.5-6.5z', pause: 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z', next: 'M9 5l7 7-7 7', prev: 'M15 5l-7 7 7 7', start: 'M7 5v14M18 5l-7 7 7 7',
  again: 'M5 12a7 7 0 1 0 2.2-5.1M5 4.5V8h3.5', undo: 'M8 5L4 9l4 4M4 9h10a5 5 0 0 1 0 10h-4', centre: 'M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4M12 11.9v.2',
  sound: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11', mute: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5',
  speak: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11', mic: 'M12 4a2.5 2.5 0 0 1 2.5 2.5v5a2.5 2.5 0 0 1-5 0v-5A2.5 2.5 0 0 1 12 4zM6 11.5a6 6 0 0 0 12 0M12 17.5V21',
  back: 'M19 12H5M11 6l-6 6 6 6',
} as const
export function Icon({ name }: { name: keyof typeof PATHS }) {
  const solid = name === 'play' || name === 'pause'
  return <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill={solid ? 'currentColor' : 'none'} stroke={solid ? 'none' : 'currentColor'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={PATHS[name]} /></svg>
}
