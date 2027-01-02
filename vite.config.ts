import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { APP_VERSION, decodePathname } from './server/http-utils.mjs';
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
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          res.statusCode = 405;
          res.setHeader('allow', 'GET, HEAD');
          res.end('method not allowed');
          return;
        }
        const decoded = decodePathname(path.slice('/api/legacy/'.length));
        if (decoded === null) {
          res.statusCode = 400;
          res.end('invalid archive path');
          return;
        }
        const slug = decoded.replace(/\.txt$/, '');
        void legacyTextCached(slug)
          .then(({ text, cached }) => {
            res.statusCode = 200;
            res.setHeader('content-type', 'text/plain; charset=utf-8');
            res.setHeader('x-content-type-options', 'nosniff');
            res.setHeader('x-orbit-cache', cached ? 'hit' : 'miss');
            res.end(req.method === 'HEAD' ? undefined : text);
          })
          .catch((error: unknown) => {
            const message = error instanceof Error ? error.message : 'legacy fetch failed';
            res.statusCode = message === 'invalid archive name' ? 400 : 502;
            res.end(message);
          });
      });
    },
  };
}

function offlineShell(): Plugin {
  return {
    name: 'orbit-watch-offline',
    enforce: 'post',
    generateBundle(_, bundle) {
      const nonCoreLocale = /[/\\](?:i18n-locales|solar-view-locales|tonight-locales|charts-locales|legacy-locales|surface-imagery-locales)[/\\](?:ja|ko|ru|es|pt|fr)\.ts$/;
      // Defer conditional 3D assets (high-quality SMAA pass + 3D model atlas loader/decoder/viewer)
      // to src/sw.js immutableInBuild runtime caching. Trade-off: opening the 3D model library for
      // the very first time while offline requires network once; subsequent offline visits hit cache.
      const optional3dAsset = /^assets\/(?:SMAAPass|GLTFLoader|meshopt_decoder\.module|model-viewer|cosmic-view|cosmic-scale|outer-solar-3d|cosmic-3d)-.*\.js$/;
      const assets = Object.entries(bundle)
        .filter(([p, item]) =>
          /^assets\/.*\.(js|css)$/.test(p)
          && !optional3dAsset.test(p)
          && !(item.type === 'chunk' && nonCoreLocale.test(item.facadeModuleId ?? '')))
        .map(([p]) => '/' + p)
        .sort();
      const html = bundle['index.html'];
      if (html?.type !== 'asset' || !assets.length) this.error('Missing offline entry');
      const worker = readFileSync(new URL('./src/sw.js', import.meta.url), 'utf8');
      const version = createHash('sha256').update(html.source).update(JSON.stringify(assets)).update(worker).digest('hex');
      this.emitFile({ type: 'asset', fileName: 'sw.js',
        source: `const CACHE = 'orbit-watch-shell-${version}', ASSETS = ${JSON.stringify(assets)};\n${worker}` });
    },
  };
}

export default defineConfig({
  plugins: [legacyArchivePlugin(), offlineShell()],
  build: {
    target: 'esnext',
    rollupOptions: {
      output: {
        // Keep the big stable libraries in their own chunks so app updates
        // do not invalidate them in the browser cache.
        manualChunks(id) {
          if (id.endsWith('/src/orbit/cosmic-scale.ts')) return 'cosmic-scale';
          if (
            id.includes('node_modules/three/examples/jsm/loaders/') ||
            id.includes('node_modules/three/examples/jsm/libs/meshopt_decoder') ||
            id.includes('node_modules/three/examples/jsm/environments/') ||
            id.includes('node_modules/three/examples/jsm/postprocessing/SMAAPass') ||
            id.includes('node_modules/three/examples/jsm/shaders/SMAAShader')
          ) {
            return undefined;
          }
          if (id.includes('node_modules/three')) return 'three';
          if (id.includes('node_modules/satellite.js')) return 'satellite';
          if (id.includes('node_modules/astronomy-engine')) return 'astronomy';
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
          'User-Agent': `ORBIT-WATCH/${APP_VERSION} (educational satellite monitor)`,
          Accept: 'application/json',
        },
      },
      '/api/nominatim': {
        target: 'https://nominatim.openstreetmap.org',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/nominatim/, ''),
        headers: {
          'User-Agent': `ORBIT-WATCH/${APP_VERSION} (educational satellite pass predictor)`,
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
