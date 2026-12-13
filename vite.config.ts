import { defineConfig, type Plugin } from 'vite';
import { legacyTextCached } from './server/legacy.mjs';

function legacyArchivePlugin(): Plugin {
  return {
    name: 'legacy-tle',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url || '').split('?')[0];
        if (!path.startsWith('/api/legacy/')) {
          next();
          return;
        }
        const slug = decodeURIComponent(path.slice('/api/legacy/'.length)).replace(/\.txt$/, '');
        void legacyTextCached(slug)
          .then(({ text, cached }) => {
            res.statusCode = 200;
            res.setHeader('content-type', 'text/plain; charset=utf-8');
            res.setHeader('x-orbit-cache', cached ? 'hit' : 'miss');
            res.end(text);
          })
          .catch((error: unknown) => {
            res.statusCode = 502;
            res.end(error instanceof Error ? error.message : 'legacy fetch failed');
          });
      });
    },
  };
}

export default defineConfig({
  plugins: [legacyArchivePlugin()],
  build: {
    target: 'esnext',
    rollupOptions: {
      output: {
        // Keep the big stable libraries in their own chunks so app updates
        // do not invalidate them in the browser cache.
        manualChunks(id) {
          if (id.includes('node_modules/three')) return 'three';
          if (id.includes('node_modules/satellite.js')) return 'satellite';
          return undefined;
        },
      },
    },
  },
  optimizeDeps: { esbuildOptions: { target: 'esnext' } },
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api/satnogs': {
        target: 'https://network.satnogs.org',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/satnogs/, ''),
        headers: {
          'User-Agent': 'ORBIT-WATCH/2.0 (educational satellite monitor)',
          Accept: 'application/json',
        },
      },
      '/api/nominatim': {
        target: 'https://nominatim.openstreetmap.org',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/nominatim/, ''),
        headers: {
          'User-Agent': 'ORBIT-WATCH/1.0 (educational satellite pass predictor)',
          Accept: 'application/json',
          'Accept-Language': 'zh,en',
        },
      },
    },
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
  },
});
