import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/** Where the API runs in development: `npm run dev` starts both. */
const api = `http://127.0.0.1:${process.env.API_PORT || 8787}`;

export default defineConfig({
  plugins: [react()],
  server: {
    port: Number(process.env.WEB_PORT || 5173),
    strictPort: true,
    proxy: {
      '/api': {
        target: api,
        ws: true,
        // While the API restarts, answer the way it would, so the page waits and asks again.
        configure: (proxy) =>
          void proxy.on('error', (_err, _req, res) => {
            if (!('writeHead' in res) || res.headersSent) return void res.end();
            res.writeHead(503, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { code: 'unavailable', message: 'The server is starting. Try again in a moment.', retryable: true } }));
          }),
      },
    },
    watch: { ignored: ['**/.nerv-data/**', '**/server/**', '**/server-dist/**', '**/docs/**'] },
  },
  worker: { format: 'es' },
  build: {
    target: ['es2022', 'chrome100', 'safari15.4', 'firefox115'],
    sourcemap: false,
    // Fonts, the speech detector and the audio thread's code are files of their own.
    assetsInlineLimit: 1024,
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks: (id) => (/node_modules[\\/](react|react-dom|react-router|cookie|set-cookie-parser|scheduler)[\\/]/.test(id) ? 'react' : undefined),
      },
    },
  },
});
