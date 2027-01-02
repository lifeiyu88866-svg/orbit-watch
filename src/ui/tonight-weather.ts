import {
  CLOUD_MAX_AGE_MS, CLOUD_SOURCE, cloudCityKey, cloudNear, requestCloudForecast,
  type CloudCity, type CloudForecast,
} from '../data/cloud-forecast';
import type { Lang } from '../i18n';
import { tonightLocalePack } from './tonight-i18n';

export function tonightWeatherLabels(lang: string) {
  const { pack } = tonightLocalePack(lang);
  const p = pack.weatherUi.split('|');
  return {
    locale: pack.locale,
    checking: p[0], check: p[1], noCity: p[2], loading: p[3], unavailable: p[4], checked: p[5], privacy: p[6],
  };
}

export interface ForecastCity extends CloudCity { tz: string }
interface Hooks {
  language(): Lang;
  city(): ForecastCity | null;
  changed(): void;
}

export function mountTonightWeather(hooks: Hooks) {
  const panel = document.getElementById('tonight-weather')!;
  const button = document.getElementById('tonight-cloud-go') as HTMLButtonElement;
  const status = document.getElementById('tonight-cloud-status')!;
  const source = document.getElementById('tonight-cloud-source') as HTMLAnchorElement;
  source.href = CLOUD_SOURCE;
  const cache = new Map<string, CloudForecast>();
  let active: AbortController | null = null;
  let pendingKey: string | null = null;
  let failureKey: string | null = null;

  const forecastFor = (city: ForecastCity | null) => {
    const value = city ? cache.get(cloudCityKey(city)) : null;
    return value && Date.now() - value.receivedMs >= 0 && Date.now() - value.receivedMs < CLOUD_MAX_AGE_MS ? value : null;
  };

  function cancel() {
    active?.abort();
    active = null;
    pendingKey = null;
  }

  function sync() {
    const city = hooks.city();
    const key = city ? cloudCityKey(city) : null;
    if (pendingKey && pendingKey !== key) cancel();
    const s = tonightWeatherLabels(hooks.language());
    const forecast = forecastFor(city);
    button.disabled = !city;
    button.setAttribute('aria-disabled', String(!!active));
    button.textContent = active ? s.checking : s.check;
    source.textContent = 'Open-Meteo';
    panel.dataset.state = active ? 'loading' : key && failureKey === key ? 'error' : forecast ? 'ready' : 'idle';
    panel.setAttribute('aria-busy', String(!!active));
    if (!city) status.textContent = s.noCity;
    else if (active) status.textContent = s.loading;
    else if (failureKey === key) status.textContent = s.unavailable;
    else if (forecast) {
      const time = new Intl.DateTimeFormat(s.locale, {
        timeZone: city.tz, hourCycle:'h23', hour:'2-digit', minute:'2-digit',
      }).format(forecast.receivedMs);
      status.textContent = s.checked.replace('{time}', time);
    } else status.textContent = s.privacy;
  }

  button.addEventListener('click', async () => {
    const city = hooks.city();
    if (!city || active) return;
    const key = cloudCityKey(city);
    if (forecastFor(city)) { failureKey = null; sync(); return; }
    const controller = new AbortController();
    active = controller;
    pendingKey = key;
    failureKey = null;
    sync();
    const timeout = window.setTimeout(() => controller.abort(), 9000);
    try {
      const forecast = await requestCloudForecast(city, controller.signal);
      if (active !== controller) return;
      if (cache.size >= 12 && !cache.has(key)) cache.delete(cache.keys().next().value!);
      cache.set(key, forecast);
    } catch {
      if (active === controller) failureKey = key;
    } finally {
      window.clearTimeout(timeout);
      if (active === controller) {
        active = null;
        pendingKey = null;
        sync();
        hooks.changed();
      }
    }
  });

  function near(at: number, city: ForecastCity | null = hooks.city()) {
    const forecast = forecastFor(city);
    return forecast ? cloudNear(forecast, at) : null;
  }

  return { sync, cancel, near, hasForecast: () => !!forecastFor(hooks.city()) };
}
