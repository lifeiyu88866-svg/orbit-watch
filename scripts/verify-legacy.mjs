/**
 * Verify every CelesTrak legacy archive in the index through the app server.
 *
 * Usage:
 *   npm run build && npm start          # in one terminal (port 4173)
 *   npm run verify-legacy
 *
 * BASE_URL overrides the server (default http://127.0.0.1:4173).
 * For each of the indexed archives this downloads the element sets via
 * /api/legacy/<slug>, then checks the set count, that every set belongs to
 * the indexed NORAD number, and the epoch range. Exits non-zero on any
 * failure. Downloads are real network fetches on first run (the server
 * caches afterwards), so a full pass can take a few minutes.
 */
import { readFile } from 'node:fs/promises';

const baseUrl = process.env.BASE_URL || 'http://127.0.0.1:4173';
const index = JSON.parse(await readFile(new URL('../src/data/legacy-index.json', import.meta.url), 'utf8'));
const archives = index.archives;
const concurrency = 4;
let next = 0;
let done = 0;
const failures = [];
const rows = [];

function epochMs(line1) {
  const year2 = Number(line1.slice(18, 20));
  const day = Number(line1.slice(20, 32));
  const year = year2 < 57 ? 2000 + year2 : 1900 + year2;
  return Date.UTC(year, 0, 1) + (day - 1) * 86_400_000;
}

async function verify(entry) {
  const response = await fetch(`${baseUrl}/api/legacy/${entry.slug}`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const text = await response.text();
  const lines = text.split(/\r?\n/).filter((line) => line.startsWith('1 '));
  if (!lines.length) throw new Error('no element sets');
  let first = Infinity;
  let last = -Infinity;
  for (const line of lines) {
    const norad = Number(line.slice(2, 7));
    if (norad !== entry.noradId) throw new Error(`set for NORAD ${norad}, expected ${entry.noradId}`);
    const ms = epochMs(line);
    if (ms < first) first = ms;
    if (ms > last) last = ms;
  }
  return {
    slug: entry.slug,
    noradId: entry.noradId,
    sets: lines.length,
    first: new Date(first).toISOString().slice(0, 10),
    last: new Date(last).toISOString().slice(0, 10),
  };
}

async function worker() {
  while (next < archives.length) {
    const entry = archives[next];
    next += 1;
    try {
      rows.push(await verify(entry));
    } catch (error) {
      failures.push({ slug: entry.slug, noradId: entry.noradId, error: error instanceof Error ? error.message : String(error) });
    }
    done += 1;
    if (done % 25 === 0 || done === archives.length) console.log(`${done}/${archives.length}`);
  }
}

await Promise.all(Array.from({ length: concurrency }, worker));
rows.sort((a, b) => a.noradId - b.noradId);
const totalSets = rows.reduce((sum, row) => sum + row.sets, 0);
console.log(`\nverified ${rows.length}/${archives.length} archives, ${totalSets} element sets total`);
if (rows.length) {
  console.log(`earliest first epoch: ${rows.reduce((a, b) => (a.first < b.first ? a : b)).first}`);
  console.log(`latest last epoch: ${rows.reduce((a, b) => (a.last > b.last ? a : b)).last}`);
  const biggest = rows.reduce((a, b) => (a.sets > b.sets ? a : b));
  console.log(`largest archive: ${biggest.slug} (${biggest.sets} sets)`);
}
for (const failure of failures) console.log(`FAIL ${failure.slug} (${failure.noradId}): ${failure.error}`);
process.exit(failures.length ? 1 : 0);
