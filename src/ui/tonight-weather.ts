import {
  CLOUD_MAX_AGE_MS, CLOUD_SOURCE, cloudCityKey, cloudNear, requestCloudForecast,
  type CloudCity, type CloudForecast,
} from '../data/cloud-forecast';
import type { Lang } from '../i18n';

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
  const t = (zh: string, en: string) => hooks.language() === 'zh' ? zh : en;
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
    const forecast = forecastFor(city);
    button.disabled = !city;
    button.setAttribute('aria-disabled', String(!!active));
    button.textContent = active ? t('正在查询…', 'Checking…') : t('查云量预报', 'Check cloud forecast');
    source.textContent = 'Open-Meteo';
    panel.dataset.state = active ? 'loading' : key && failureKey === key ? 'error' : forecast ? 'ready' : 'idle';
    panel.setAttribute('aria-busy', String(!!active));
    if (!city) status.textContent = t('选一座城市后可查。不会使用设备定位。', 'Choose a city to check clouds. Device location is not used.');
    else if (active) status.textContent = t('正在获取所选城市的逐小时预报。', 'Fetching hourly cloud estimates for the selected city.');
    else if (failureKey === key) status.textContent = t('云量预报暂不可用，仍可看过境。', 'Cloud estimates are unavailable. Pass predictions still work.');
    else if (forecast) {
      const time = new Intl.DateTimeFormat(t('zh-CN','en-GB'), {
        timeZone: city.tz, hourCycle:'h23', hour:'2-digit', minute:'2-digit',
      }).format(forecast.receivedMs);
      status.textContent = t(`当地时间 ${time} 查询 · 逐小时预报，非实况。`, `Checked at ${time} local · hourly estimate, not live conditions.`);
    } else status.textContent = t('只发送所选城市的约略坐标，不发送设备定位。', 'Sends only the selected city’s approximate coordinates, not device location.');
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
