/**
 * Refresh bundled inputs from their public sources.
 *
 * Cities: GeoNames cities15000 (CC BY 4.0).
 * Elements: CelesTrak GP OMM JSON.
 *
 * The app runs without this script; rerun it when the snapshot should be newer.
 */
import { inflateRawSync } from 'node:zlib';
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = resolve(root, 'public/data');
mkdirSync(dataDir, { recursive: true });

const GROUPS = [
  'stations',
  'visual',
  'weather',
  'amateur',
  'science',
  'gps-ops',
  'galileo',
  'beidou',
  'glo-ops',
  'goes',
  'resource',
  'sarsat',
];

const UA = 'ORBIT-WATCH/1.0 (educational satellite tracker; local data refresh)';
const CJK = /[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/;

function unzipStoredOrDeflate(buf) {
  if (buf.readUInt32LE(0) !== 0x04034b50) {
    throw new Error('Not a zip local header');
  }
  const method = buf.readUInt16LE(8);
  const flags = buf.readUInt16LE(6);
  const compSize = buf.readUInt32LE(18);
  const nameLen = buf.readUInt16LE(26);
  const extraLen = buf.readUInt16LE(28);
  const start = 30 + nameLen + extraLen;
  if (flags & 0x8) {
    throw new Error('Zip data descriptor is not supported');
  }
  const slice = buf.subarray(start, start + compSize);
  if (method === 0) return slice;
  if (method === 8) return inflateRawSync(slice);
  throw new Error(`Unsupported zip method ${method}`);
}

async function loadCitiesText() {
  const cached = '/tmp/orbit-data/cities15000.txt';
  if (existsSync(cached)) {
    console.log('Using cached', cached);
    return readFileSync(cached, 'utf8');
  }
  console.log('Downloading GeoNames cities15000.zip');
  const res = await fetch('https://download.geonames.org/export/dump/cities15000.zip', {
    headers: { 'User-Agent': UA },
  });
  if (!res.ok) throw new Error(`GeoNames HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  return unzipStoredOrDeflate(buf).toString('utf8');
}

function norm(value) {
  return value.trim().toLocaleLowerCase().replace(/\s+/g, ' ');
}

function buildCities(text) {
  const cities = [];
  for (const line of text.split('\n')) {
    if (!line) continue;
    const p = line.split('\t');
    if (p.length < 19) continue;
    const id = Number(p[0]);
    const name = p[1];
    const ascii = p[2] || name;
    const lat = Number(p[4]);
    const lon = Number(p[5]);
    const country = p[8] || '';
    const pop = Number(p[14]) || 0;
    const elevField = p[15] ? Number(p[15]) : NaN;
    const dem = p[16] ? Number(p[16]) : NaN;
    const elev = Number.isFinite(elevField) ? elevField : Number.isFinite(dem) ? dem : 0;
    const tz = p[17] || 'UTC';
    if (!Number.isFinite(id) || !Number.isFinite(lat) || !Number.isFinite(lon) || !name) continue;
    const seen = new Set([norm(name), norm(ascii)].filter(Boolean));
    const cjk = [];
    const latin = [];
    for (const alias of (p[3] || '').split(',')) {
      const clean = alias.trim();
      if (!clean) continue;
      const key = norm(clean);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      if (CJK.test(clean)) cjk.push(clean);
      else if (/^[A-Za-z][A-Za-z .'-]{1,22}$/.test(clean)) latin.push(clean);
    }
    cjk.sort((a, b) => a.length - b.length || a.localeCompare(b));
    latin.sort((a, b) => a.length - b.length || a.localeCompare(b));
    const aliases = [...cjk.slice(0, 8), ...latin.slice(0, 5)];
    cities.push([
      id,
      name,
      ascii === name ? '' : ascii,
      country,
      Math.round(lat * 1e5) / 1e5,
      Math.round(lon * 1e5) / 1e5,
      pop,
      tz,
      elev,
      aliases,
    ]);
  }
  return cities;
}

async function fetchGroup(group) {
  const url = `https://celestrak.org/NORAD/elements/gp.php?GROUP=${encodeURIComponent(group)}&FORMAT=JSON`;
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
  if (!res.ok) throw new Error(`${group} HTTP ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data)) throw new Error(`${group} did not return a list`);
  return data;
}

function sleep(ms) {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

async function main() {
  const cityText = await loadCitiesText();
  const cities = buildCities(cityText);
  const cityDoc = {
    source: 'GeoNames',
    dataset: 'cities15000',
    license: 'CC-BY-4.0',
    url: 'https://download.geonames.org/export/dump/cities15000.zip',
    retrieved: new Date().toISOString(),
    fields: ['id', 'name', 'ascii', 'country', 'lat', 'lon', 'pop', 'tz', 'elev', 'aliases'],
    note: 'ascii is empty when it equals name. elev is meters from the GeoNames elevation field, otherwise dem. Coordinates are copied from the dump, not edited.',
    cities,
  };
  writeFileSync(resolve(dataDir, 'cities.json'), JSON.stringify(cityDoc));
  console.log('cities', cities.length, 'bytes', Buffer.byteLength(JSON.stringify(cityDoc)));

  const byId = new Map();
  const failures = [];
  for (const group of GROUPS) {
    try {
      const list = await fetchGroup(group);
      let added = 0;
      for (const omm of list) {
        const id = Number(omm.NORAD_CAT_ID);
        if (!Number.isFinite(id)) continue;
        if (!byId.has(id)) {
          byId.set(id, { group, omm });
          added += 1;
        }
      }
      console.log(group, list.length, 'new', added);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      failures.push(message);
      console.error(message);
    }
    await sleep(250);
  }
  if (!byId.has(25544)) {
    throw new Error('CelesTrak snapshot is missing ISS NORAD 25544');
  }
  const satellites = [...byId.values()];
  const ommDoc = {
    source: 'CelesTrak GP',
    url: 'https://celestrak.org/NORAD/elements/gp.php',
    format: 'OMM-JSON',
    retrieved: new Date().toISOString(),
    groups: GROUPS,
    failures,
    count: satellites.length,
    includesIss: true,
    satellites,
  };
  writeFileSync(resolve(dataDir, 'fallback-omm.json'), JSON.stringify(ommDoc));
  const iss = satellites.find((item) => Number(item.omm.NORAD_CAT_ID) === 25544);
  console.log('ISS epoch', iss.omm.EPOCH, 'name', iss.omm.OBJECT_NAME);
  console.log('fallback bytes', Buffer.byteLength(JSON.stringify(ommDoc)));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
