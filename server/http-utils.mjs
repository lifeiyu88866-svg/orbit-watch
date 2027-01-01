import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const packageJsonPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../package.json');

export const APP_VERSION = (() => {
  try {
    const pkg = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
    return typeof pkg.version === 'string' && pkg.version ? pkg.version : '2.5.0';
  } catch {
    return '2.5.0';
  }
})();

export const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.xml': 'application/xml; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

export const COMPRESSIBLE_EXTS = new Set([
  '.html',
  '.js',
  '.mjs',
  '.css',
  '.json',
  '.webmanifest',
  '.svg',
  '.xml',
  '.glb',
  '.txt',
]);

export function contentTypeFor(filePath) {
  return MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}

export function isCompressibleType(contentType) {
  for (const ext of COMPRESSIBLE_EXTS) {
    if (MIME_TYPES[ext] === contentType) return true;
  }
  return false;
}

export function cacheControlFor(relativePath) {
  if (relativePath.startsWith('/assets/')) return 'public, max-age=31536000, immutable';
  if (
    relativePath.startsWith('/data/') ||
    relativePath.startsWith('/textures/') ||
    relativePath.startsWith('/models/')
  ) {
    return 'public, max-age=3600';
  }
  return 'no-cache';
}

/**
 * Safely resolve a proxy subpath against a fixed upstream origin.
 * Returns null if the resulting URL escapes the upstream origin or uses a non-HTTPS scheme.
 */
const HAS_CTRL_CHAR = /[\u0000-\u001f\u007f]/;

export function safeProxyTarget(pathname, search, prefix, baseOrigin) {
  if (typeof pathname !== 'string' || !pathname.startsWith(prefix)) return null;
  const query = typeof search === 'string' ? search : '';
  if (HAS_CTRL_CHAR.test(pathname) || HAS_CTRL_CHAR.test(query)) return null;
  let rel = pathname.slice(prefix.length - 1);
  if (!rel.startsWith('/') || rel.startsWith('//') || rel.includes('\\')) return null;
  const decodedRel = decodePathname(rel);
  if (decodedRel === null || HAS_CTRL_CHAR.test(decodedRel) || decodedRel.includes('\\') || decodedRel.startsWith('//')) {
    return null;
  }
  try {
    const base = new URL(baseOrigin);
    const target = new URL(rel + query, base);
    if (target.protocol !== 'https:' || target.origin !== base.origin) return null;
    return target.toString();
  } catch {
    return null;
  }
}

export function decodePathname(rawPathname) {
  try {
    return decodeURIComponent(rawPathname);
  } catch {
    return null;
  }
}

export function isAllowedExternalUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || HAS_CTRL_CHAR.test(rawUrl)) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.username || parsed.password) return false;
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Return true only when rawUrl parses cleanly and matches appOrigin exactly
 * (scheme + hostname + port), rejecting userinfo tricks, subdomains, and malformed URLs.
 */
export function isAppOriginUrl(rawUrl, appOrigin) {
  if (typeof rawUrl !== 'string' || typeof appOrigin !== 'string') return false;
  if (HAS_CTRL_CHAR.test(rawUrl) || HAS_CTRL_CHAR.test(appOrigin)) return false;
  try {
    const base = new URL(appOrigin);
    if (base.protocol !== 'http:' && base.protocol !== 'https:') return false;
    const parsed = new URL(rawUrl);
    if (parsed.username || parsed.password) return false;
    return parsed.origin === base.origin;
  } catch {
    return false;
  }
}

/** Build Electron window-open and navigation/redirect guards enforcing app-origin and http(s)-only external links. */
export function createNavigationGuards(appOrigin, openExternal) {
  const openIfAllowed = (url) => {
    if (isAllowedExternalUrl(url)) openExternal(url);
  };
  return {
    handleWindowOpen({ url }) {
      openIfAllowed(url);
      return { action: 'deny' };
    },
    handleNavigation(event, url) {
      if (isAppOriginUrl(url, appOrigin)) return;
      event.preventDefault();
      openIfAllowed(url);
    },
  };
}

/** Wait until an HTTP server is bound, resolving immediately if already listening or absent. */
export function waitForServerListening(server) {
  if (!server || server.listening) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const onListening = () => {
      server.removeListener('error', onError);
      resolve();
    };
    const onError = (err) => {
      server.removeListener('listening', onListening);
      reject(err);
    };
    server.once('listening', onListening);
    server.once('error', onError);
  });
}

export const CSP_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "worker-src 'self' blob:",
  "img-src 'self' data: blob: https://tilecache.rainviewer.com https://server.arcgisonline.com https://www.ign.es https://service.pdok.nl https://wmts.geo.admin.ch https://unpkg.com",
  "connect-src 'self' blob: https://celestrak.org https://services.swpc.noaa.gov https://api.open-meteo.com https://api.rainviewer.com https://tilecache.rainviewer.com https://earthquake.usgs.gov https://opensky-network.org https://ipapi.co https://ipwho.is https://nominatim.openstreetmap.org https://network.satnogs.org https://server.arcgisonline.com https://www.ign.es https://service.pdok.nl https://wmts.geo.admin.ch https://asc-planetarynames-data.s3.us-west-2.amazonaws.com https://unpkg.com",
  "font-src 'self' data:",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
].join('; ');

export function isTruthyEnvFlag(value) {
  return /^(1|true|yes|on)$/i.test(String(value ?? '').trim());
}

export function buildSecurityHeaders(env = {}) {
  const cspHeader = isTruthyEnvFlag(env.CSP_ENFORCE)
    ? 'content-security-policy'
    : 'content-security-policy-report-only';
  return {
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'x-frame-options': 'DENY',
    'permissions-policy': 'camera=(), microphone=(), geolocation=(self), payment=(), usb=()',
    [cspHeader]: CSP_POLICY,
  };
}

/** Small bounded LRU cache for gzipped static assets so repeat requests avoid sync zlib work. */
export function createGzipCache(maxEntries = 64, maxBytes = 16 * 1024 * 1024) {
  const entries = new Map();
  let totalBytes = 0;
  const remove = (key) => {
    const existing = entries.get(key);
    if (!existing) return;
    totalBytes -= existing.buffer.length;
    entries.delete(key);
  };
  return {
    get(key, version) {
      const hit = entries.get(key);
      if (!hit || hit.version !== version) {
        if (hit) remove(key);
        return null;
      }
      entries.delete(key);
      entries.set(key, hit);
      return hit.buffer;
    },
    set(key, version, buffer) {
      if (buffer.length > maxBytes) return;
      if (entries.has(key)) remove(key);
      entries.set(key, { version, buffer });
      totalBytes += buffer.length;
      while (entries.size > maxEntries || totalBytes > maxBytes) {
        const oldest = entries.keys().next().value;
        if (oldest === undefined) break;
        remove(oldest);
      }
    },
    size() {
      return entries.size;
    },
  };
}
