import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { apiPlugin } from './dev/apiPlugin';

// https://vitejs.dev/config/
//
// `npm run dev` serves the SPA *and* the `/api/*` handlers (Vercel-style
// functions in `api/`) on one origin via `dev/apiPlugin.ts`. Server-side
// variables from `.env` (no VITE_ prefix) are exposed to those handlers through
// `process.env` only — they are never compiled into the browser bundle.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  for (const [key, value] of Object.entries(env)) {
    if (process.env[key] === undefined) process.env[key] = value;
  }

  return {
    plugins: [react(), apiPlugin()],
    optimizeDeps: {
      exclude: ['lucide-react', '@huggingface/transformers'],
    },
    server: {
      port: Number(process.env.PORT_WEB || 5173),
      watch: { ignored: ['**/.nerv-data/**', '**/.shots/**', '**/public/vad/**', '**/public/mediapipe/**', '**/public/models/**'] },
    },
    worker: { format: 'es' },
  };
});
