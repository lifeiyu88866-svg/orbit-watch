import {
  CLOUD_MAX_AGE_MS, CLOUD_SOURCE, cloudCityKey, cloudNear, requestCloudForecast,
  type CloudCity, type CloudForecast,
} from '../data/cloud-forecast';
import type { Lang } from '../i18n';

const WEATHER_LOCALES: Record<string, string> = {
  zh: 'zh-CN', en: 'en-GB', ja: 'ja-JP', ko: 'ko-KR', ru: 'ru-RU', es: 'es-ES', pt: 'pt-PT', fr: 'fr-FR',
};
const WEATHER_UI: Record<string, string> = {
  en: 'Checking…|Check cloud forecast|Choose a city to check clouds. Device location is not used.|Fetching hourly cloud estimates for the selected city.|Cloud estimates are unavailable. Pass predictions still work.|Checked at {time} local · hourly estimate, not live conditions.|Sends only the selected city’s approximate coordinates, not device location.',
  zh: '正在查询…|查云量预报|选一座城市后可查。不会使用设备定位。|正在获取所选城市的逐小时预报。|云量预报暂不可用，仍可看过境。|当地时间 {time} 查询 · 逐小时预报，非实况。|只发送所选城市的约略坐标，不发送设备定位。',
  ja: '確認中…|雲量予報を確認|都市を選ぶと雲量を確認できます。端末の位置情報は使いません。|選択した都市の1時間ごとの雲量予報を取得中。|雲量予報は利用できません。通過予測は引き続き使えます。|現地 {time} 確認 · 1時間予報（実況ではありません）。|選択都市の概略座標のみ送信し、端末の位置情報は送りません。',
  ko: '확인 중…|구름 예보 확인|도시를 선택하면 구름을 확인할 수 있습니다. 기기 위치는 사용하지 않습니다.|선택한 도시의 시간별 구름 예보를 가져오는 중입니다.|구름 예보를 사용할 수 없습니다. 통과 예측은 계속 작동합니다.|현지 {time} 확인 · 시간별 예보이며 실시간이 아닙니다.|선택한 도시의 대략적인 좌표만 보내며 기기 위치는 보내지 않습니다.',
  ru: 'Проверка…|Прогноз облачности|Выберите город, чтобы проверить облачность. Геолокация устройства не используется.|Загрузка почасового прогноза облачности для выбранного города.|Прогноз облачности недоступен. Прогноз пролётов работает.|Проверено в {time} местн. · почасовой прогноз, не онлайн-наблюдения.|Отправляются только примерные координаты выбранного города, не устройства.',
  es: 'Consultando…|Consultar nubosidad|Elige una ciudad para ver nubes. No se usa la ubicación del dispositivo.|Obteniendo nubosidad por hora para la ciudad elegida.|El pronóstico de nubes no está disponible. Los pasos siguen funcionando.|Consultado a las {time} local · estimación por hora, no en vivo.|Solo se envían las coordenadas aproximadas de la ciudad, no las del dispositivo.',
  pt: 'Consultando…|Previsão de nuvens|Escolha uma cidade para ver nuvens. A localização do dispositivo não é usada.|Buscando nuvens por hora para a cidade selecionada.|Previsão de nuvens indisponível. As passagens continuam funcionando.|Consultado às {time} local · estimativa por hora, não ao vivo.|Envia apenas as coordenadas aproximadas da cidade, não do dispositivo.',
  fr: 'Vérification…|Prévision nuages|Choisissez une ville pour voir les nuages. La position de l’appareil n’est pas utilisée.|Chargement des nuages heure par heure pour la ville choisie.|Prévisions nuages indisponibles. Les passages restent calculés.|Vérifié à {time} local · estimation horaire, pas en direct.|Seules les coordonnées approximatives de la ville sont envoyées.',
};

export function tonightWeatherLabels(lang: string) {
  const p = (WEATHER_UI[lang] ?? WEATHER_UI.en).split('|');
  return {
    locale: WEATHER_LOCALES[lang] ?? 'en-GB',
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
