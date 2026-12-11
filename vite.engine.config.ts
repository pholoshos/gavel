import { defineConfig } from 'vite'

/**
 * Builds `src/server/engine.ts` into one self-contained ESM file for the authoritative backend.
 *
 * The game's rules are already free of React, three and the DOM, so the networked server does not
 * need a reimplementation of them — it needs this module. Output is unminified and named by hand
 * because it is copied into the Express app as a vendored artifact, where a reviewer has to be able
 * to see what the server is deciding with.
 *
 *   npm run engine:bundle   ->  dist-engine/gavel-engine.mjs
 */
export default defineConfig({
  build: {
    ssr: 'src/server/engine.ts',
    outDir: 'dist-engine',
    emptyOutDir: true,
    minify: false,
    target: 'node22',
    // public/ is 100MB of models and MP3s the browser needs and the rules module never reads; copying
    // it here would turn a 130kB vendored artifact into a directory nobody dares `git add`.
    copyPublicDir: false,
    rollupOptions: {
      output: { format: 'es', entryFileNames: 'gavel-engine.mjs', codeSplitting: false },
    },
  },
})
