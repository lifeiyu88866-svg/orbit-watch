// Offline only. See docs/SOLAR_ATLAS.md for the NASA PDS Voyager 2 PPS input.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { crc32 } from 'node:zlib';
import { zlibSync } from 'fflate';

const source = readFileSync(process.argv[2]);
if (createHash('sha256').update(source).digest('hex') !== '181a6939e7a605104fd09c59a6610bc1fe8a35aea9d3ac7a39ce918ce4b86540') {
  throw Error('Expected Voyager 2 PPS VG_2801/EASYDATA/KM005/PS1P01.TAB');
}

// Match makeSaturnRingGeometry's linear radial UVs, including clear margins.
const inner = 66900, outer = 140220, width = 2048;
const step = (outer - inner) / width;
const alpha = new Float64Array(width);
for (const line of source.toString().trim().split('\n')) {
  const [r, , uncertainty, tau] = line.split(',').map(Number);
  if (r < 74491 || r > 136770) continue; // C through A
  if (uncertainty === 99) throw Error('Unconstrained sample');
  // Normal transmission is exp(-tau). Clamp negative noise, tau=99 is opaque.
  // Average opacity by the overlap of each 5 km sample with each texel.
  const opacity = 1 - Math.exp(-Math.max(0, tau));
  const lo = (r - 2.5 - inner) / step, hi = (r + 2.5 - inner) / step;
  for (let x = Math.floor(lo); x < hi; x++) {
    alpha[x] += opacity * (Math.min(hi, x + 1) - Math.max(lo, x));
  }
}

// One unfiltered RGBA scanline. Fixed illustrative sRGB from Solar System Scope
// (95th percentile per channel, columns 575..924 of saturn-rings.webp).
const row = Buffer.alloc(1 + width * 4);
alpha.forEach((a, x) => row.set([140, 131, 128, Math.round(255 * a)], 1 + x * 4));
function uint(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}
function chunk(name, bytes) {
  const body = Buffer.concat([Buffer.from(name), bytes]);
  return Buffer.concat([uint(bytes.length), body, uint(crc32(body))]);
}
const output = process.argv[3] ?? new URL('../public/textures/solar/saturn-pps.png', import.meta.url);
writeFileSync(output, Buffer.concat([
  Buffer.from('89504e470d0a1a0a', 'hex'),
  chunk('IHDR', Buffer.concat([uint(width), uint(1), Buffer.from([8, 6, 0, 0, 0])])),
  chunk('IDAT', zlibSync(row, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
]));
