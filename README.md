# Sune

Learn to speed-solve a 3x3 cube. Scan the cube in your hands, then follow a 3D solution one turn at a time.

- **Solve**: scan with a camera, photos or by hand, then pick a method: easy layer by layer, CFOP with a 2-look last layer, full CFOP, or a computer solution of about 20 turns
- **Play**: turn the cube by dragging or by keyboard, with random-state scrambles and a clock
- **Hands-free**: say "next" and Sune shows the following turn, and reads it aloud if you like. It listens on your device, so no sound is stored or sent
- **Challenges**: quick solves, patterns, single steps of a solve and times to beat, with stars for few turns and speed
- **Learn**: 19 short lessons from the very first turn to speed solving, acted out by the cube, with hints while you try. Also the letters, all 41 F2L, 57 OLL and 21 PLL cases, flash-card practice and other methods
- **Backup**: save your times and stars to a file and restore them on another device
- **Timer**: a progress chart, your own mix or a guided scramble, penalties and averages for your real cube

It installs as an app from the browser ("Get the app" on the first screen) and works offline after that.

Everything runs in the browser. There is no server, and camera images and sound never leave the device. Times and progress are kept in local storage.

## Run it

```bash
npm install
npm run dev      # local server
npm test         # engine, solvers, algorithm data, scanning
npm run build    # static site in dist/
```

A camera needs HTTPS or localhost. Pushes to `main` are tested and deployed to GitHub Pages.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how it fits together.
