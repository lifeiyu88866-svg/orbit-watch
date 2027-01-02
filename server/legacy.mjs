import { inflateRawSync } from 'node:zlib';
import { APP_VERSION } from './http-utils.mjs';

const SLUG = /^[a-z0-9-]{1,40}$/;
const MAX_LEGACY_UNCOMPRESSED_BYTES = 32 * 1024 * 1024;
export const MAX_LEGACY_ZIP_BYTES = 16 * 1024 * 1024;

export async function readResponseBytesLimited(response, maxBytes = MAX_LEGACY_ZIP_BYTES) {
  const contentLength = response.headers?.get?.('content-length')?.trim();
  if (contentLength && /^\d+$/.test(contentLength) && Number(contentLength) > maxBytes) {
    await response.body?.cancel?.().catch(() => {});
    throw new Error(`archive exceeds ${maxBytes} byte limit`);
  }
  if (!response.body?.getReader) {
    const buf = Buffer.from(await response.arrayBuffer());
    if (buf.length > maxBytes) throw new Error(`archive exceeds ${maxBytes} byte limit`);
    return buf;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
      total += chunk.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error(`archive exceeds ${maxBytes} byte limit`);
      }
      chunks.push(Buffer.from(chunk));
    }
  } finally {
    reader.releaseLock?.();
  }
  return Buffer.concat(chunks, total);
}

/** First file in a CelesTrak legacy zip. Method 0 is stored, method 8 is deflate. */
export function unzipText(buffer) {
  const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  if (bytes.length < 30 || bytes.readUInt32LE(0) !== 0x04034b50) throw new Error('not a zip');
  const flag = bytes.readUInt16LE(6);
  const method = bytes.readUInt16LE(8);
  const compressed = bytes.readUInt32LE(18);
  const nameLen = bytes.readUInt16LE(26);
  const extraLen = bytes.readUInt16LE(28);
  if (flag & 0x8 && compressed === 0) throw new Error('zip data descriptor is not supported');
  const start = 30 + nameLen + extraLen;
  if (start + compressed > bytes.length) throw new Error('truncated zip');
  const data = bytes.subarray(start, start + compressed);
  if (method === 0) {
    if (data.length > MAX_LEGACY_UNCOMPRESSED_BYTES) throw new Error('zip entry exceeds size limit');
    return data.toString('utf8');
  }
  if (method === 8) {
    return inflateRawSync(data, { maxOutputLength: MAX_LEGACY_UNCOMPRESSED_BYTES }).toString('utf8');
  }
  throw new Error(`zip method ${method}`);
}

// Legacy archives are static (they end around 2004), so cache each one in
// memory for the life of the server instead of re-downloading on every click.
const cache = new Map();

async function fetchLegacyText(slug) {
  const response = await fetch(`https://celestrak.org/NORAD/archives/legacy/${slug}.zip`, {
    headers: { 'User-Agent': `ORBIT-WATCH/${APP_VERSION} (educational satellite monitor)` },
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return unzipText(await readResponseBytesLimited(response, MAX_LEGACY_ZIP_BYTES));
}

export async function legacyTextCached(slug) {
  if (!SLUG.test(slug)) throw new Error('invalid archive name');
  const existing = cache.get(slug);
  if (existing) return { text: await existing, cached: true };
  const pending = fetchLegacyText(slug);
  cache.set(slug, pending);
  try {
    return { text: await pending, cached: false };
  } catch (error) {
    cache.delete(slug);
    throw error;
  }
}

export async function legacyText(slug) {
  return (await legacyTextCached(slug)).text;
}
