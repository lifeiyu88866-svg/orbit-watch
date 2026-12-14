/**
 * Serves the production build and proxies Nominatim with an identifying User-Agent.
 * Chrome and Edge on Windows can open http://127.0.0.1:4173
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { legacyTextCached } from './legacy.mjs';
import { serveMp4 } from './media.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
const port = Number(process.env.PORT || 4173);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};
const compressible = new Set(['.html', '.js', '.css', '.json', '.svg', '.txt']);

function send(req, res, status, body, headers) {
  const buffer = Buffer.isBuffer(body) ? body : Buffer.from(body);
  const type = headers['content-type'] || '';
  const ext = Object.keys(types).find((key) => types[key] === type) || '';
  const acceptsGzip = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  if (acceptsGzip && buffer.length > 1024 && compressible.has(ext)) {
    const gzipped = gzipSync(buffer);
    res.writeHead(status, {
      ...headers,
      'content-encoding': 'gzip',
      'content-length': gzipped.length,
      vary: 'accept-encoding',
    });
    res.end(gzipped);
    return;
  }
  res.writeHead(status, { ...headers, 'content-length': buffer.length });
  res.end(buffer);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    if (url.pathname.startsWith('/api/satnogs/')) {
      const target = 'https://network.satnogs.org' + url.pathname.replace(/^\/api\/satnogs/, '') + url.search;
      const upstream = await fetch(target, {
        headers: {
          'User-Agent': 'ORBIT-WATCH/3.9 (educational satellite monitor)',
          Accept: 'application/json',
        },
      });
      const body = Buffer.from(await upstream.arrayBuffer());
      send(req, res, upstream.status, body, {
        'content-type': upstream.headers.get('content-type') || 'application/json',
      });
      return;
    }
    if (url.pathname.startsWith('/api/legacy/')) {
      const slug = decodeURIComponent(url.pathname.slice('/api/legacy/'.length)).replace(/\.txt$/, '');
      try {
        const { text, cached } = await legacyTextCached(slug);
        send(req, res, 200, text, {
          'content-type': 'text/plain; charset=utf-8',
          // Legacy archives are static; let the browser keep them for a day.
          'cache-control': 'private, max-age=86400',
          'x-orbit-cache': cached ? 'hit' : 'miss',
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'legacy fetch failed';
        res.writeHead(502).end(message);
      }
      return;
    }
    if (url.pathname.startsWith('/api/nominatim/')) {
      const target =
        'https://nominatim.openstreetmap.org' +
        url.pathname.replace(/^\/api\/nominatim/, '') +
        url.search;
      const upstream = await fetch(target, {
        headers: {
          'User-Agent': 'ORBIT-WATCH/3.9 (educational satellite pass predictor)',
          Accept: 'application/json',
          'Accept-Language': 'zh,en',
        },
      });
      const body = Buffer.from(await upstream.arrayBuffer());
      send(req, res, upstream.status, body, {
        'content-type': upstream.headers.get('content-type') || 'application/json',
      });
      return;
    }
    let rel = decodeURIComponent(url.pathname);
    if (rel.endsWith('/')) rel += 'index.html';
    if (rel === '/') rel = '/index.html';
    const file = path.normalize(path.join(root, rel));
    if (file !== root && !file.startsWith(root + path.sep)) {
      res.writeHead(403).end('forbidden');
      return;
    }
    if (path.extname(file) === '.mp4') {
      serveMp4(req, res, file);
      return;
    }
    fs.readFile(file, (error, data) => {
      if (error) {
        res.writeHead(404).end('not found');
        return;
      }
      // Vite asset filenames carry a content hash; data/textures change rarely.
      const cacheControl = rel.startsWith('/assets/')
        ? 'public, max-age=31536000, immutable'
        : rel.startsWith('/data/') || rel.startsWith('/textures/')
          ? 'public, max-age=3600'
          : 'no-cache';
      send(req, res, 200, data, {
        'content-type': types[path.extname(file)] || 'application/octet-stream',
        'cache-control': cacheControl,
      });
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'error';
    res.writeHead(500).end(message);
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`ORBIT WATCH http://127.0.0.1:${server.address().port}`);
});
