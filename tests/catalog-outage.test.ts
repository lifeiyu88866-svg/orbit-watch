import { afterEach, expect, it, vi } from 'vitest';
import { Catalog } from '../src/data/catalog';
import { loadBundledEntries } from './helpers';

afterEach(() => vi.unstubAllGlobals());

it('retains per-satellite epochs and fetch dates through partial and total outages', async () => {
  const entries = loadBundledEntries();
  const iss = entries.find(e => e.noradId === 25544)!;
  const other = entries.find(e => e.group === 'science')!;
  const newer = { ...iss.omm, EPOCH: '2026-12-14T12:34:56.000000' };
  const retrieved = '2026-12-14T13:00:00Z';
  const row = { group: iss.group, omm: iss.omm };
  let saved = JSON.stringify({ retrieved, satellites: [{ ...row, omm: newer }] });
  vi.stubGlobal('localStorage', { getItem: () => saved, setItem: (_: string, value: string) => { saved = value; } });
  let partial = true;
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.startsWith('/data/')) return Response.json({ satellites: [row, { group: 'weather', omm: entries.find(e => e.group === 'weather')!.omm }] });
    if (partial && url.includes('GROUP=science&')) return Response.json([other.omm]);
    throw Error('offline');
  });
  const c = new Catalog();
  await c.init();
  expect(c.byId.get(other.noradId)?.origin).toBe('live');
  expect(c.byId.get(25544)).toMatchObject({ origin: 'cached', fetchedAt: retrieved, omm: newer });
  expect(c.entries.some(e => e.origin === 'bundled')).toBe(true);
  const before = saved;
  partial = false;
  await c.refresh();
  expect(c.byId.get(other.noradId)?.origin).toBe('cached');
  const restarted = new Catalog();
  await restarted.init();
  expect(restarted.byId.get(25544)).toMatchObject({ origin: 'cached', fetchedAt: retrieved, omm: newer });
  expect(restarted.entries.find(e => e.group === 'weather')?.origin).toBe('bundled');
  expect(saved).toBe(before);
});
