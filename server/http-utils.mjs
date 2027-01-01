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
export function safeProxyTarget(pathname, search, prefix, baseOrigin) {
  if (!pathname.startsWith(prefix)) return null;
  let rel = pathname.slice(prefix.length - 1);
  if (!rel.startsWith('/') || rel.startsWith('//') || rel.includes('\\')) return null;
  try {
    const base = new URL(baseOrigin);
    const target = new URL(rel + (search || ''), base);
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
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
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
