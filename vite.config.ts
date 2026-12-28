import { createReadStream } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
export default defineConfig({
  // Sarvam credentials belong to the server. The browser and unit tests
  // need no local environment files.
  envDir: false,
  build: {
    rollupOptions: {
      output: {
        // Cache native scripts and offline note recognition separately from
        // the player. All languages remain available on a mid-session switch.
        manualChunks(id) {
          if (id.endsWith('/server/noteEvidence.ts') || id.includes('/src/engine/scripts/') ||
              id.endsWith('/src/engine/coachLanguage.ts') ||
              id.endsWith('/src/engine/recapLanguage.ts') || id.endsWith('/src/engine/commands.ts') ||
              id.endsWith('/public/audio/cues/manifest.json'))
            return 'guidance'
        },
      },
    },
  },
  plugins: [
    react(),
    tailwind(),
    {
      name: 'local-vad-runtime',
      configureServer(server) {
        // ONNX dynamically imports its companion module. Serve it unchanged even
        // when Vite appends ?import to the public asset URL in dev.
        const path = '/models/vad/ort-wasm-simd-threaded.mjs'
        server.middlewares.use((req, res, next) => {
          if (req.url?.split('?')[0] !== path) return next()
          res.setHeader('Content-Type', 'text/javascript')
          createReadStream('public' + path).pipe(res)
        })
      },
    },
  ],
})
