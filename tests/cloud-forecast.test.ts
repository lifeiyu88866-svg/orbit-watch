import { describe, expect, it } from 'vitest';
import { cloudCityKey, cloudNear, cloudUrl, parseCloudForecast } from '../src/data/cloud-forecast';

describe('optional city cloud forecasts', () => {
  const base = Date.parse('2026-12-13T22:00:00Z');
  const hour = 3600000;
  const payload = (cloud: unknown[], offsets = [0,1,2]) => ({
    hourly_units: { cloud_cover: '%' },
    hourly: { time: offsets.map((h) => (base + h * hour) / 1000), cloud_cover: cloud },
  });

  it('sends only coarse city coordinates and explicitly asks for UTC epoch seconds', () => {
    const url = cloudUrl({lat:1.289678, lon:103.850123});
    expect(url.hostname).toBe('api.open-meteo.com');
    expect(url.searchParams.get('latitude')).toBe('1.29');
    expect(url.searchParams.get('longitude')).toBe('103.85');
    expect(url.searchParams.get('hourly')).toBe('cloud_cover');
    expect(url.searchParams.get('timeformat')).toBe('unixtime');
    expect(url.searchParams.get('timezone')).toBe('GMT');
    expect(url.searchParams.has('apikey')).toBe(false);
    expect(() => cloudCityKey({lat:91,lon:10})).toThrow();
  });
  it('finds the nearest genuine observation-model hour and keeps zero distinct from missing', () => {
    const forecast = parseCloudForecast(payload([0,null,73]),base);
    expect(cloudNear(forecast, base+30*60000)).toEqual({atMs:base,percent:0});
    expect(cloudNear(forecast, base+36*60000)).toBeNull();
    expect(cloudNear(forecast, base+2*hour-10*60000)).toEqual({atMs:base+2*hour,percent:73});
    expect(cloudNear(forecast, base+3*hour)).toBeNull();
  });
  it('rejects missing units, misaligned rows, duplicate timestamps and all-unknown data', () => {
    expect(() => parseCloudForecast({hourly:{time:[0],cloud_cover:[0]}},base)).toThrow();
    expect(() => parseCloudForecast(payload([0]),base)).toThrow();
    expect(() => parseCloudForecast(payload([10,20,30],[0,0,2]),base)).toThrow();
    expect(() => parseCloudForecast(payload([null,-1,101]),base)).toThrow();
  });
  it('does not synthesize coverage across holes in the time series', () => {
    const forecast = parseCloudForecast(payload([12,30,45],[0,3,4]),base);
    expect(cloudNear(forecast,base+hour)).toBeNull();
    expect(cloudNear(forecast,base+3*hour)).toEqual({atMs:base+3*hour,percent:30});
  });
});
