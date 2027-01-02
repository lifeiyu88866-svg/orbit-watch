import fs from 'node:fs';

export function parseMediaRange(header, size) {
  if (!header) return undefined;
  const m = /^bytes=(\d*)-(\d*)$/i.exec(header.trim());
  if (!m || (!m[1] && !m[2]) || !Number.isSafeInteger(size) || size < 1) return null;
  const first = m[1] ? Number(m[1]) : undefined;
  const last = m[2] ? Number(m[2]) : undefined;
  if ((first !== undefined && !Number.isSafeInteger(first)) ||
      (last !== undefined && !Number.isSafeInteger(last))) return null;
  if (first === undefined) {
    if (!last) return null;
    return { start: Math.max(0, size - last), end: size - 1 };
  }
  if (first >= size || (last !== undefined && last < first)) return null;
  return { start: first, end: last === undefined ? size - 1 : Math.min(last, size - 1) };
}

export function serveMp4(req, res, file, baseHeaders = {}) {
  fs.stat(file, (error, info) => {
    if (error || !info.isFile()) { res.writeHead(404, baseHeaders).end('not found'); return; }
    const headers = {
      ...baseHeaders,
      'content-type': 'video/mp4',
      'accept-ranges': 'bytes',
      'cache-control': 'public, max-age=3600',
    };
    // The server sends no validator for these resources; an If-Range request
    // must be treated as a full transfer rather than assembling stale bytes.
    const range = req.method === 'GET' && !req.headers['if-range']
      ? parseMediaRange(req.headers.range, info.size) : undefined;
    if (range === null) {
      res.writeHead(416, { ...headers, 'content-range': `bytes */${info.size}` }).end();
      return;
    }
    const length = range ? range.end - range.start + 1 : info.size;
    if (range) headers['content-range'] = `bytes ${range.start}-${range.end}/${info.size}`;
    headers['content-length'] = length;
    if (req.method === 'HEAD') { res.writeHead(200, headers).end(); return; }
    const source = fs.createReadStream(file, range);
    source.once('error', () => {
      if (!res.headersSent) res.writeHead(500, baseHeaders).end('media unavailable');
      else res.destroy();
    });
    res.once('close', () => source.destroy());
    source.once('open', () => {
      res.writeHead(range ? 206 : 200, headers);
      source.pipe(res);
    });
  });
}
