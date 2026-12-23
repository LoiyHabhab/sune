# Sune: architecture

Static web app (Vite, React, TypeScript, three.js). No backend; camera frames never leave the device.
Play a cube, scan a real one, get a 3D guided solution (beginner / CFOP / shortest), train the cases.

| Path | Owns |
| --- | --- |
| `src/core` | Cube engine: 54-sticker state, moves, validity. Pure. No imports from elsewhere |
| `src/data` | Algorithms, method guides, roadmap. Types in `types.ts`. Every algorithm is machine-checked in tests |
| `src/solver` | Beginner, CFOP and two-phase solvers, run in a worker |
| `src/three` | `CubeView`: the 3D cube. Imperative class, no React |
| `src/scan` | Colour reading, clustering, face-orientation repair, camera component |
| `src/ui` | React screens |

State is a 54-character facelet string in Kociemba order (`URFDLB`), white up / green front:
U=white R=red F=green D=yellow L=orange B=blue. `.` means unknown or greyed-out sticker.

## CubeView contract (`src/three/CubeView.ts`)

```ts
interface CubeViewOptions {
  interactive?: boolean            // drag a sticker to turn its layer, drag the background to orbit
  onMove?: (move: Move) => void    // after a user drag commits; state is already updated
  quality?: 'high' | 'low'         // low = small case thumbnails/mini views
  reducedMotion?: boolean
}
class CubeView {
  constructor(host: HTMLElement, opts?: CubeViewOptions)
  get state(): Facelets
  setState(s: Facelets): void                 // instant; cancels and settles any turn. '.' = grey sticker
  play(move: Move, ms?: number): Promise<void> // queued; resolves when the turn lands. Any token incl. M, r, x
  finishNow(): void                           // snap the current turn and queue to their end
  setInteractive(on: boolean): void
  setFocus(stickers: number[] | null): void   // emphasise the CUBIES at these sticker positions, mute others; they stay emphasised as they move until changed
  showHint(move: Move | null): void           // elegant curved 3D arrow showing the turn about to happen
  setView(preset: 'default' | 'top' | Face, ms?: number): void  // smooth camera; face presets show it square on
  celebrate(): void                           // tasteful solved flourish
  snapshot(size: number): string              // PNG data URL, transparent, for case thumbnails
  dispose(): void
}
```
