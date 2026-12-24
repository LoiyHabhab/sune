import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

/** Writes sw.js with the exact files of this build, so the installed app opens offline. */
function offline(): Plugin {
  return {
    name: 'offline',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const built = Object.keys(bundle).filter((f) => f !== 'index.html' && !(f.endsWith('.woff2') && !/latin-(ext-)?wght/.test(f)))
        const pub = readdirSync('public').filter((f) => f !== 'share.png') // Only link previews need it.
        const files = ['./', ...built, ...pub]
        const hash = createHash('sha256').update(files.join())
        const html = bundle['index.html']
        if (html?.type === 'asset') hash.update(html.source)
        for (const f of pub) hash.update(readFileSync(`public/${f}`))
        const source = readFileSync('src/sw.js', 'utf8').replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(files))
        this.emitFile({ type: 'asset', fileName: 'sw.js', source })
      },
    },
  }
}

// Relative base so the build works at any path (loiyhabhab.com/sune/, a root domain, or a local file server).
export default defineConfig({
  base: './',
  plugins: [react(), offline()],
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 1100 },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 60_000 },
})
