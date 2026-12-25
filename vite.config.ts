import { createReadStream } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
export default defineConfig({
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
