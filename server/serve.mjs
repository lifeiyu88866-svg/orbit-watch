/**
 * Serves the production build and proxies Nominatim/SatNOGS with an identifying User-Agent.
 * Chrome and Edge on Windows can open http://127.0.0.1:4173
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import {
  APP_VERSION,
  cacheControlFor,
  contentTypeFor,
  createGzipCache,
  decodePathname,
  isCompressibleType,
  safeProxyTarget,
} from './http-utils.mjs';
import { legacyTextCached } from './legacy.mjs';
import { serveMp4 } from './media.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
const port = Number(process.env.PORT || 4173);
const PROXY_TIMEOUT_MS = 15_000;
const gzipCache = createGzipCache(64);
const CSP_REPORT_ONLY = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "worker-src 'self' blob:",
  "img-src 'self' data: blob: https://tilecache.rainviewer.com https://server.arcgisonline.com https://pnoa.ign.es https://www.ign.es https://service.pdok.nl https://wmts.geo.admin.ch https://unpkg.com",
  "connect-src 'self' blob: https://celestrak.org https://services.swpc.noaa.gov https://api.open-meteo.com https://api.rainviewer.com https://tilecache.rainviewer.com https://earthquake.usgs.gov https://opensky-network.org https://ipapi.co https://ipwho.is https://nominatim.openstreetmap.org https://network.satnogs.org https://ssd-api.jpl.nasa.gov https://server.arcgisonline.com https://pnoa.ign.es https://www.ign.es https://service.pdok.nl https://wmts.geo.admin.ch https://asc-planetarynames-data.s3.us-west-2.amazonaws.com https://unpkg.com",
  "font-src 'self' data:",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
].join('; ');
const BASE_HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(self), payment=(), usb=()',
  'content-security-policy-report-only': CSP_REPORT_ONLY,
};

function send(req, res, status, body, headers, cacheKey, cacheVersion) {
  const buffer = Buffer.isBuffer(body) ? body : Buffer.from(body);
  const type = headers['content-type'] || '';
  const acceptsGzip = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  const merged = { ...BASE_HEADERS, ...headers };
  if (acceptsGzip && buffer.length > 1024 && isCompressibleType(type)) {
    let gzipped = cacheKey && cacheVersion ? gzipCache.get(cacheKey, cacheVersion) : null;
    if (!gzipped) {
      gzipped = gzipSync(buffer);
      if (cacheKey && cacheVersion) gzipCache.set(cacheKey, cacheVersion, gzipped);
    }
    res.writeHead(status, {
      ...merged,
      'content-encoding': 'gzip',
      'content-length': gzipped.length,
      vary: 'accept-encoding',
    });
    if (req.method === 'HEAD') res.end();
    else res.end(gzipped);
    return;
  }
  res.writeHead(status, { ...merged, 'content-length': buffer.length });
  if (req.method === 'HEAD') res.end();
  else res.end(buffer);
}

async function proxyJson(req, res, target, userAgent) {
  try {
    const upstream = await fetch(target, {
      headers: {
        'User-Agent': userAgent,
        Accept: 'application/json',
        ...(target.includes('nominatim.openstreetmap.org') ? { 'Accept-Language': 'zh,en' } : {}),
      },
      signal: AbortSignal.timeout(PROXY_TIMEOUT_MS),
    });
    const body = Buffer.from(await upstream.arrayBuffer());
    send(req, res, upstream.status, body, {
      'content-type': upstream.headers.get('content-type') || 'application/json',
    });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    send(
      req,
      res,
      timedOut ? 504 : 502,
      timedOut ? 'upstream timeout' : 'upstream unavailable',
      { 'content-type': 'text/plain; charset=utf-8' },
    );
  }
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { ...BASE_HEADERS, allow: 'GET, HEAD' }).end('method not allowed');
      return;
    }
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    if (url.pathname.startsWith('/api/satnogs/')) {
      const target = safeProxyTarget(url.pathname, url.search, '/api/satnogs/', 'https://network.satnogs.org');
      if (!target) {
        res.writeHead(400, BASE_HEADERS).end('invalid proxy path');
        return;
      }
      await proxyJson(req, res, target, `ORBIT-WATCH/${APP_VERSION} (educational satellite monitor)`);
      return;
    }
    if (url.pathname.startsWith('/api/legacy/')) {
      const decoded = decodePathname(url.pathname.slice('/api/legacy/'.length));
      if (decoded === null) {
        res.writeHead(400, BASE_HEADERS).end('invalid archive path');
        return;
      }
      const slug = decoded.replace(/\.txt$/, '');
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
        const status = message === 'invalid archive name' ? 400 : 502;
        res.writeHead(status, BASE_HEADERS).end(message);
      }
      return;
    }
    if (url.pathname.startsWith('/api/nominatim/')) {
      const target = safeProxyTarget(
        url.pathname,
        url.search,
        '/api/nominatim/',
        'https://nominatim.openstreetmap.org',
      );
      if (!target) {
        res.writeHead(400, BASE_HEADERS).end('invalid proxy path');
        return;
      }
      await proxyJson(req, res, target, `ORBIT-WATCH/${APP_VERSION} (educational satellite pass predictor)`);
      return;
    }
    const decoded = decodePathname(url.pathname);
    if (decoded === null) {
      res.writeHead(400, BASE_HEADERS).end('invalid path');
      return;
    }
    let rel = decoded;
    if (rel.endsWith('/')) rel += 'index.html';
    if (rel === '/') rel = '/index.html';
    const file = path.normalize(path.join(root, rel));
    if (file !== root && !file.startsWith(root + path.sep)) {
      res.writeHead(403, BASE_HEADERS).end('forbidden');
      return;
    }
    if (path.extname(file).toLowerCase() === '.mp4') {
      serveMp4(req, res, file);
      return;
    }
    fs.stat(file, (statError, info) => {
      if (statError || !info.isFile()) {
        res.writeHead(404, BASE_HEADERS).end('not found');
        return;
      }
      fs.readFile(file, (error, data) => {
        if (error) {
          res.writeHead(404, BASE_HEADERS).end('not found');
          return;
        }
        const version = `${info.size}:${info.mtimeMs}`;
        send(
          req,
          res,
          200,
          data,
          {
            'content-type': contentTypeFor(file),
            'cache-control': cacheControlFor(rel),
          },
          file,
          version,
        );
      });
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'error';
    res.writeHead(500, BASE_HEADERS).end(message);
  }
});

server.listen(port, '127.0.0.1', () => {
  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  console.log(`ORBIT WATCH http://127.0.0.1:${actualPort}`);
});
