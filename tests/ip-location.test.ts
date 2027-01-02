import { describe, expect, it } from 'vitest';
import { fetchIpLocation, parseIpApi, parseIpWho } from '../src/data/ip-location';

describe('ip location', () => {
  it('parses ipwho.is and ipapi.co shapes', () => {
    expect(parseIpWho({ success: true, ip: '1.2.3.4', city: 'Singapore', region: '', country: 'Singapore', latitude: 1.29, longitude: 103.85 }))
      .toEqual({ ip: '1.2.3.4', city: 'Singapore', region: '', country: 'Singapore', lat: 1.29, lon: 103.85 });
    expect(parseIpApi({ ip: '5.6.7.8', city: 'Zhaoqing', region: 'Guangdong', country_name: 'China', latitude: 23.05, longitude: 112.47 })?.city)
      .toBe('Zhaoqing');
    expect(parseIpWho({ success: false })).toBeNull();
    expect(parseIpApi({ error: true })).toBeNull();
    for (const bad of [
      { latitude: null, longitude: 10 },
      { latitude: '', longitude: 10 },
      { latitude: true, longitude: 10 },
      { latitude: 91, longitude: 10 },
      { latitude: 10, longitude: -181 },
      { latitude: Number.POSITIVE_INFINITY, longitude: 10 },
    ]) {
      expect(parseIpWho({ success: true, ip: '1.2.3.4', ...bad })).toBeNull();
      expect(parseIpApi({ ip: '5.6.7.8', ...bad })).toBeNull();
    }
  });

  it('falls back to the second provider', async () => {
    const fetcher = (async (url: string) => ({
      ok: true,
      json: async () => (String(url).includes('ipwho')
        ? { success: false }
        : { ip: '9.9.9.9', city: 'X', region: '', country_name: 'Y', latitude: 1, longitude: 2 }),
    })) as unknown as typeof fetch;
    expect((await fetchIpLocation(fetcher))?.ip).toBe('9.9.9.9');
  });
});
