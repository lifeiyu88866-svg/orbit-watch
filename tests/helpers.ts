import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { entriesFromBundle, type BundleFile } from '../src/data/catalog';
import { citiesFromDocument, buildCityIndex, type CityIndex } from '../src/data/cities';
import type { SatEntry } from '../src/types';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function loadBundledEntries(): SatEntry[] {
  const doc = JSON.parse(readFileSync(resolve(root, 'public/data/fallback-omm.json'), 'utf8')) as BundleFile;
  return entriesFromBundle(doc, 'bundled');
}

export function loadCityIndex(): CityIndex {
  const doc = JSON.parse(readFileSync(resolve(root, 'public/data/cities.json'), 'utf8'));
  const parsed = citiesFromDocument(doc);
  return buildCityIndex(parsed.cities, { retrieved: parsed.retrieved, url: parsed.url });
}
