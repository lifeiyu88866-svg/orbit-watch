import { deflateRawSync } from 'node:zlib';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { describe, expect, it } from 'vitest';
import {
  APP_VERSION,
  buildSecurityHeaders,
  cacheControlFor,
  contentTypeFor,
  createGzipCache,
  CSP_POLICY,
  decodePathname,
  isAllowedExternalUrl,
  isAppOriginUrl,
  isCompressibleType,
  isTruthyEnvFlag,
  safeProxyTarget,
  waitForServerListening,
} from '../server/http-utils.mjs';
import { unzipText } from '../server/legacy.mjs';
import { serveMp4 } from '../server/media.mjs';

function makeZip(payload: Buffer, method: 0 | 8 = 0, name = 'test.txt') {
  const nameBuf = Buffer.from(name, 'utf8');
  const data = method === 8 ? deflateRawSync(payload) : payload;
  const header = Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50, 0);
  header.writeUInt16LE(0, 6);
  header.writeUInt16LE(method, 8);
  header.writeUInt32LE(data.length, 18);
  header.writeUInt32LE(payload.length, 22);
  header.writeUInt16LE(nameBuf.length, 26);
  header.writeUInt16LE(0, 28);
  return Buffer.concat([header, nameBuf, data]);
}

describe('server HTTP and security helpers', () => {
  it('exposes the package version consistently', () => {
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+/);
  });

  it('maps asset MIME types and compressibility accurately', () => {
    expect(contentTypeFor('/models/iss.glb')).toBe('model/gltf-binary');
    expect(contentTypeFor('/manifest.webmanifest')).toBe('application/manifest+json; charset=utf-8');
    expect(contentTypeFor('/assets/app.JS')).toBe('text/javascript; charset=utf-8');
    expect(contentTypeFor('/unknown.bin')).toBe('application/octet-stream');
    expect(isCompressibleType(contentTypeFor('/assets/app.js'))).toBe(true);
    expect(isCompressibleType(contentTypeFor('/models/iss.glb'))).toBe(true);
    expect(isCompressibleType(contentTypeFor('/textures/earth.webp'))).toBe(false);
  });

  it('caches immutable bundles and static models/textures/data', () => {
    expect(cacheControlFor('/assets/index-123.js')).toBe('public, max-age=31536000, immutable');
    expect(cacheControlFor('/models/iss.glb')).toBe('public, max-age=3600');
    expect(cacheControlFor('/textures/earth-day.jpg')).toBe('public, max-age=3600');
    expect(cacheControlFor('/data/cities.json')).toBe('public, max-age=3600');
    expect(cacheControlFor('/index.html')).toBe('no-cache');
    expect(cacheControlFor('/sw.js')).toBe('no-cache');
    expect(cacheControlFor('/assets-other/file.js')).toBe('no-cache');
  });

  it('prevents proxy path confusion and origin escapes', () => {
    expect(
      safeProxyTarget('/api/satnogs/api/stations/', '?status=2', '/api/satnogs/', 'https://network.satnogs.org'),
    ).toBe('https://network.satnogs.org/api/stations/?status=2');
    expect(
      safeProxyTarget('/api/satnogs//evil.example/x', '', '/api/satnogs/', 'https://network.satnogs.org'),
    ).toBeNull();
    expect(
      safeProxyTarget('/api/satnogs/\\evil.example', '', '/api/satnogs/', 'https://network.satnogs.org'),
    ).toBeNull();
    expect(
      safeProxyTarget('/other/path', '', '/api/satnogs/', 'https://network.satnogs.org'),
    ).toBeNull();
    expect(
      safeProxyTarget('/api/satnogs/api/stations/', '', '/api/satnogs/', 'http://network.satnogs.org'),
    ).toBeNull();
    expect(
      safeProxyTarget('/api/satnogs/api/stations/', '?x=1', '/api/satnogs/', 'not a url'),
    ).toBeNull();
    expect(
      safeProxyTarget('/api/satnogs/%5cevil.example', '', '/api/satnogs/', 'https://network.satnogs.org'),
    ).toBeNull();
    expect(
      safeProxyTarget('/api/satnogs/%2fevil.example', '', '/api/satnogs/', 'https://network.satnogs.org'),
    ).toBeNull();
    expect(
      safeProxyTarget('/api/satnogs/api%00/stations/', '', '/api/satnogs/', 'https://network.satnogs.org'),
    ).toBeNull();
    expect(
      safeProxyTarget('/api/satnogs/api/stations/', '?a=1\r\nX-Injected: 1', '/api/satnogs/', 'https://network.satnogs.org'),
    ).toBeNull();
  });

  it('handles malformed percent-encoding gracefully', () => {
    expect(decodePathname('/assets/ok%20file.js')).toBe('/assets/ok file.js');
    expect(decodePathname('/%E0%A4%A')).toBeNull();
  });

  it('allows only http and https external URLs in Electron', () => {
    expect(isAllowedExternalUrl('https://celestrak.org/')).toBe(true);
    expect(isAllowedExternalUrl('http://127.0.0.1:4173/')).toBe(true);
    expect(isAllowedExternalUrl('file:///etc/passwd')).toBe(false);
    expect(isAllowedExternalUrl('javascript:alert(1)')).toBe(false);
    expect(isAllowedExternalUrl('data:text/html,<h1>x</h1>')).toBe(false);
    expect(isAllowedExternalUrl('http://127.0.0.1:41739@evil.example/')).toBe(false);
    expect(isAllowedExternalUrl('https://ex\tample.com/')).toBe(false);
    expect(isAllowedExternalUrl('https://example.com/\r\n')).toBe(false);
    expect(isAllowedExternalUrl('https://example.com/\0')).toBe(false);
    expect(isAllowedExternalUrl('not a url')).toBe(false);
  });

  it('matches only exact app origin URLs without userinfo or spoofing', () => {
    const origin = 'http://127.0.0.1:41739';
    expect(isAppOriginUrl('http://127.0.0.1:41739/', origin)).toBe(true);
    expect(isAppOriginUrl('http://127.0.0.1:41739/index.html?lang=zh#sky', origin)).toBe(true);
    expect(isAppOriginUrl('http://127.0.0.1:41739', origin)).toBe(true);
    expect(isAppOriginUrl('http://127.0.0.1:41739@evil.example/', origin)).toBe(false);
    expect(isAppOriginUrl('http://user:pass@127.0.0.1:41739/', origin)).toBe(false);
    expect(isAppOriginUrl('http://127.0.0.1:41740/', origin)).toBe(false);
    expect(isAppOriginUrl('http://127.0.0.1/', origin)).toBe(false);
    expect(isAppOriginUrl('https://127.0.0.1:41739/', origin)).toBe(false);
    expect(isAppOriginUrl('http://127.0.0.1.evil.example:41739/', origin)).toBe(false);
    expect(isAppOriginUrl('http://localhost:41739/', origin)).toBe(false);
    expect(isAppOriginUrl('javascript:alert(1)', origin)).toBe(false);
    expect(isAppOriginUrl('file:///etc/passwd', origin)).toBe(false);
    expect(isAppOriginUrl('data:text/html,<h1>x</h1>', origin)).toBe(false);
    expect(isAppOriginUrl('not a url', origin)).toBe(false);
    expect(isAppOriginUrl('http://127.0.0.1:41739/\r\n', origin)).toBe(false);
    expect(isAppOriginUrl('http://127.0.0.1:41739/\tindex.html', origin)).toBe(false);
    expect(isAppOriginUrl('http://127.0.0.1:41739/\0', origin)).toBe(false);
    expect(isAppOriginUrl('http://127.0.0.1:41739/', 'file:///app')).toBe(false);
  });

  it('evicts oldest entries and invalidates version changes in gzip cache', () => {
    const cache = createGzipCache(2);
    cache.set('a', 'v1', Buffer.from('a1'));
    cache.set('b', 'v1', Buffer.from('b1'));
    expect(cache.get('a', 'v1')?.toString()).toBe('a1');
    cache.set('c', 'v1', Buffer.from('c1'));
    expect(cache.size()).toBe(2);
    expect(cache.get('b', 'v1')).toBeNull();
    expect(cache.get('a', 'v2')).toBeNull();
  });

  it('enforces byte limits and skips oversized entries in gzip cache', () => {
    const cache = createGzipCache(10, 6);
    cache.set('a', 'v1', Buffer.from('1234'));
    cache.set('big', 'v1', Buffer.from('1234567'));
    expect(cache.get('a', 'v1')?.toString()).toBe('1234');
    expect(cache.get('big', 'v1')).toBeNull();
    cache.set('b', 'v1', Buffer.from('5678'));
    expect(cache.size()).toBe(1);
    expect(cache.get('a', 'v1')).toBeNull();
    expect(cache.get('b', 'v1')?.toString()).toBe('5678');
  });

  it('switches CSP between Report-Only (default) and enforced mode via CSP_ENFORCE', () => {
    expect(isTruthyEnvFlag(undefined)).toBe(false);
    expect(isTruthyEnvFlag('0')).toBe(false);
    expect(isTruthyEnvFlag('false')).toBe(false);
    expect(isTruthyEnvFlag('off')).toBe(false);
    expect(isTruthyEnvFlag(' OFF ')).toBe(false);
    expect(isTruthyEnvFlag('no')).toBe(false);
    expect(isTruthyEnvFlag('')).toBe(false);
    expect(isTruthyEnvFlag('1')).toBe(true);
    expect(isTruthyEnvFlag('TRUE')).toBe(true);
    expect(isTruthyEnvFlag('on')).toBe(true);

    const reportOnly = buildSecurityHeaders({});
    expect(reportOnly['content-security-policy-report-only']).toBe(CSP_POLICY);
    expect(reportOnly['content-security-policy']).toBeUndefined();

    for (const flag of ['0', 'false', 'off', 'OFF', 'no', '']) {
      const rolledBack = buildSecurityHeaders({ CSP_ENFORCE: flag });
      expect(rolledBack['content-security-policy-report-only']).toBe(CSP_POLICY);
      expect(rolledBack['content-security-policy']).toBeUndefined();
    }

    const enforced = buildSecurityHeaders({ CSP_ENFORCE: '1' });
    expect(enforced['content-security-policy']).toBe(CSP_POLICY);
    expect(enforced['content-security-policy-report-only']).toBeUndefined();
  });

  it('removes non-runtime CSP origins while preserving required live sources', () => {
    expect(CSP_POLICY).not.toContain('pnoa.ign.es');
    expect(CSP_POLICY).not.toContain('ssd-api.jpl.nasa.gov');
    expect(CSP_POLICY).toContain("'wasm-unsafe-eval'");
    expect(CSP_POLICY).toContain('https://www.ign.es');
    expect(CSP_POLICY).toContain('https://service.pdok.nl');
    expect(CSP_POLICY).toContain('https://wmts.geo.admin.ch');
    expect(CSP_POLICY).toContain('https://tilecache.rainviewer.com');
    expect(CSP_POLICY).toContain('https://network.satnogs.org');
    expect(CSP_POLICY).toContain('https://asc-planetarynames-data.s3.us-west-2.amazonaws.com');
    expect(CSP_POLICY).toContain('https://unpkg.com');
  });

  it('waits cleanly for server listening, immediate readiness, and startup errors', async () => {
    await expect(waitForServerListening(null)).resolves.toBeUndefined();
    const ready = Object.assign(new EventEmitter(), { listening: true });
    await expect(waitForServerListening(ready)).resolves.toBeUndefined();
    expect(ready.listenerCount('listening')).toBe(0);
    expect(ready.listenerCount('error')).toBe(0);

    const pending = Object.assign(new EventEmitter(), { listening: false });
    const listeningPromise = waitForServerListening(pending);
    pending.listening = true;
    pending.emit('listening');
    await expect(listeningPromise).resolves.toBeUndefined();
    expect(pending.listenerCount('listening')).toBe(0);
    expect(pending.listenerCount('error')).toBe(0);

    const failing = Object.assign(new EventEmitter(), { listening: false });
    const errorPromise = waitForServerListening(failing);
    const boom = new Error('EADDRINUSE');
    failing.emit('error', boom);
    await expect(errorPromise).rejects.toThrow('EADDRINUSE');
    expect(failing.listenerCount('listening')).toBe(0);
    expect(failing.listenerCount('error')).toBe(0);
  });
});

describe('serveMp4 security headers', () => {
  it('includes base security headers on 404, 200, 206, and 416 responses', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-mp4-'));
      const file = path.join(dir, 'sample.mp4');
      fs.writeFileSync(file, Buffer.from('0123456789abcdef'));
      const emptyFile = path.join(dir, 'empty.mp4');
      fs.writeFileSync(emptyFile, Buffer.alloc(0));
      const baseHeaders = buildSecurityHeaders({});
      const server = http.createServer((req, res) => {
        const target = req.url === '/missing.mp4'
          ? path.join(dir, 'missing.mp4')
          : req.url === '/empty.mp4'
            ? emptyFile
            : file;
        serveMp4(req, res, target, baseHeaders);
      });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('expected TCP port');
    const base = `http://127.0.0.1:${addr.port}`;
    try {
      const checkHeaders = (res: Response) => {
        expect(res.headers.get('x-content-type-options')).toBe('nosniff');
        expect(res.headers.get('x-frame-options')).toBe('DENY');
        expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
        expect(res.headers.get('content-security-policy-report-only')).toBe(CSP_POLICY);
      };
      const r404 = await fetch(`${base}/missing.mp4`);
      expect(r404.status).toBe(404);
      checkHeaders(r404);

      const r200 = await fetch(`${base}/sample.mp4`);
      expect(r200.status).toBe(200);
      expect(await r200.text()).toBe('0123456789abcdef');
      checkHeaders(r200);

      const r206 = await fetch(`${base}/sample.mp4`, { headers: { Range: 'bytes=0-3' } });
      expect(r206.status).toBe(206);
      expect(r206.headers.get('content-range')).toBe('bytes 0-3/16');
      expect(await r206.text()).toBe('0123');
      checkHeaders(r206);

      const r416 = await fetch(`${base}/sample.mp4`, { headers: { Range: 'bytes=99-120' } });
      expect(r416.status).toBe(416);
      expect(r416.headers.get('content-range')).toBe('bytes */16');
      checkHeaders(r416);

      const rIfRange = await fetch(`${base}/sample.mp4`, {
        headers: { Range: 'bytes=0-3', 'If-Range': '"v1"' },
      });
      expect(rIfRange.status).toBe(200);
      expect(rIfRange.headers.get('content-range')).toBeNull();
      expect(await rIfRange.text()).toBe('0123456789abcdef');
      checkHeaders(rIfRange);

      const rHead = await fetch(`${base}/sample.mp4`, {
        method: 'HEAD',
        headers: { Range: 'bytes=0-3' },
      });
      expect(rHead.status).toBe(200);
      expect(rHead.headers.get('content-length')).toBe('16');
      checkHeaders(rHead);

      const rSuffix = await fetch(`${base}/sample.mp4`, { headers: { Range: 'bytes=-4' } });
      expect(rSuffix.status).toBe(206);
      expect(rSuffix.headers.get('content-range')).toBe('bytes 12-15/16');
      expect(await rSuffix.text()).toBe('cdef');
      checkHeaders(rSuffix);

      for (const badRange of ['bytes=abc', 'bytes=10-5', 'bytes=0-0,1-1', 'bytes=-0']) {
        const res = await fetch(`${base}/sample.mp4`, { headers: { Range: badRange } });
        expect(res.status, badRange).toBe(416);
        expect(res.headers.get('content-range')).toBe('bytes */16');
        checkHeaders(res);
      }

      const rEmpty = await fetch(`${base}/empty.mp4`, { headers: { Range: 'bytes=0-0' } });
      expect(rEmpty.status).toBe(416);
      expect(rEmpty.headers.get('content-range')).toBe('bytes */0');
      checkHeaders(rEmpty);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('legacy archive unzip guards', () => {
  it('reads valid stored and deflated zip entries', () => {
    expect(unzipText(makeZip(Buffer.from('hello orbit', 'utf8'), 0))).toBe('hello orbit');
    expect(unzipText(makeZip(Buffer.from('hello deflated', 'utf8'), 8))).toBe('hello deflated');
  });

  it('rejects short, non-zip, and truncated buffers cleanly', () => {
    expect(() => unzipText(Buffer.from('tiny'))).toThrow('not a zip');
    expect(() => unzipText(Buffer.alloc(40))).toThrow('not a zip');
    const valid = makeZip(Buffer.from('hello orbit', 'utf8'), 0);
    expect(() => unzipText(valid.subarray(0, valid.length - 3))).toThrow('truncated zip');
  });
});
