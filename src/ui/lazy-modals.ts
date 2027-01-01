import type { Lang } from '../i18n';
import type { SolarBody } from '../orbit/solar-system';
import { isUpcoming, OBSERVING_LIST_KEY, parseObservingList } from '../orbit/observing-list';
import type { mountModelViewer } from './model-viewer';
import type { mountSurfaceImagery } from './surface-imagery';
import type { mountSolarView } from './solar-view';
import type { mountTonight } from './tonight';

type ModelViewerHooks = Parameters<typeof mountModelViewer>[0];
type ModelViewerApi = ReturnType<typeof mountModelViewer>;
type SurfaceImageryHooks = Parameters<typeof mountSurfaceImagery>[0];
type SurfaceImageryApi = ReturnType<typeof mountSurfaceImagery>;
type SolarViewHooks = Parameters<typeof mountSolarView>[0];
type SolarViewApi = ReturnType<typeof mountSolarView>;
type TonightHooks = Parameters<typeof mountTonight>[0];
type TonightApi = ReturnType<typeof mountTonight>;

function upcomingCount(): number {
  try {
    const items = parseObservingList(localStorage.getItem(OBSERVING_LIST_KEY));
    return items.filter((item) => isUpcoming(item, Date.now())).length;
  } catch {
    return 0;
  }
}

export function createLazyModelViewer(hooks: ModelViewerHooks): ModelViewerApi {
  const trigger = document.getElementById('models-open') as HTMLButtonElement | null;
  let api: ModelViewerApi | null = null;
  let pending: Promise<ModelViewerApi> | null = null;

  const paintLabel = () => {
    if (!trigger) return;
    trigger.textContent = hooks.language() === 'zh' ? '3D 模型图鉴' : '3D model gallery';
  };

  const ensureLoaded = (): Promise<ModelViewerApi> => {
    if (api) return Promise.resolve(api);
    if (!pending) {
      trigger?.setAttribute('aria-busy', 'true');
      pending = import('./model-viewer')
        .then(({ mountModelViewer }) => {
          api = mountModelViewer(hooks);
          trigger?.removeEventListener('click', onFirstClick);
          return api;
        })
        .catch((error) => {
          pending = null;
          throw error;
        })
        .finally(() => {
          trigger?.removeAttribute('aria-busy');
        });
    }
    return pending;
  };

  const onFirstClick = () => {
    if (api || pending) return;
    trigger?.focus({ preventScroll: true });
    void ensureLoaded()
      .then(() => {
        trigger?.click();
      })
      .catch(() => { /* allow retry on next click */ });
  };

  trigger?.addEventListener('click', onFirstClick);
  paintLabel();

  return {
    translate: () => {
      if (api) api.translate();
      else paintLabel();
    },
    isOpen: () => api?.isOpen() ?? false,
  };
}

export function createLazySurfaceImagery(hooks: SurfaceImageryHooks): SurfaceImageryApi {
  const button = document.getElementById('surface-open') as HTMLButtonElement | null;
  let api: SurfaceImageryApi | null = null;
  let pending: Promise<SurfaceImageryApi> | null = null;

  const paintLabel = () => {
    if (!button) return;
    button.textContent = hooks.language() === 'zh' ? '街道影像' : 'Street imagery';
  };

  const ensureLoaded = (): Promise<SurfaceImageryApi> => {
    if (api) return Promise.resolve(api);
    if (!pending) {
      button?.setAttribute('aria-busy', 'true');
      pending = import('./surface-imagery')
        .then(({ mountSurfaceImagery }) => {
          api = mountSurfaceImagery(hooks);
          button?.removeEventListener('click', onFirstClick);
          return api;
        })
        .catch((error) => {
          pending = null;
          throw error;
        })
        .finally(() => {
          button?.removeAttribute('aria-busy');
        });
    }
    return pending;
  };

  const onFirstClick = () => {
    if (api || pending) return;
    button?.focus({ preventScroll: true });
    void ensureLoaded()
      .then(() => {
        button?.click();
      })
      .catch(() => { /* allow retry on next click */ });
  };

  button?.addEventListener('click', onFirstClick);
  paintLabel();

  return {
    localize: () => {
      if (api) api.localize();
      else paintLabel();
    },
    isOpen: () => api?.isOpen() ?? false,
  };
}

export function createLazySolarView(hooks: SolarViewHooks): SolarViewApi {
  const open = document.getElementById('solar-open') as HTMLButtonElement | null;
  let api: SolarViewApi | null = null;
  let pending: Promise<SolarViewApi> | null = null;
  let showToken = 0;
  let hasPendingShow = false;
  let pendingBody: SolarBody | undefined;

  const paintLabel = () => {
    if (!open) return;
    open.textContent = hooks.language() === 'zh' ? '太阳系' : 'Solar system';
  };

  const ensureLoaded = (): Promise<SolarViewApi> => {
    if (api) return Promise.resolve(api);
    if (!pending) {
      open?.setAttribute('aria-busy', 'true');
      pending = import('./solar-view')
        .then(({ mountSolarView }) => {
          api = mountSolarView(hooks);
          open?.removeEventListener('click', onFirstClick);
          return api;
        })
        .catch((error) => {
          pending = null;
          throw error;
        })
        .finally(() => {
          open?.removeAttribute('aria-busy');
        });
    }
    return pending;
  };

  const requestShow = (body?: SolarBody) => {
    const token = ++showToken;
    hasPendingShow = true;
    pendingBody = body;
    void ensureLoaded()
      .then((loaded) => {
        if (token !== showToken) return;
        const target = pendingBody;
        hasPendingShow = false;
        pendingBody = undefined;
        loaded.show(target);
      })
      .catch(() => {
        if (token !== showToken) return;
        hasPendingShow = false;
        pendingBody = undefined;
      });
  };

  const onFirstClick = () => {
    if (api || hasPendingShow) return;
    open?.focus({ preventScroll: true });
    requestShow(undefined);
  };

  open?.addEventListener('click', onFirstClick);
  paintLabel();

  return {
    show: (body?: SolarBody) => {
      if (api) {
        api.show(body);
        return;
      }
      requestShow(body);
    },
    close: () => {
      showToken += 1;
      hasPendingShow = false;
      pendingBody = undefined;
      api?.close();
    },
    refresh: (timeMs: number, force?: boolean) => {
      api?.refresh(timeMs, force);
    },
    localize: () => {
      if (api) api.localize();
      else paintLabel();
    },
    isOpen: () => api?.isOpen() ?? hasPendingShow,
  };
}

export function createLazyTonight(hooks: TonightHooks): TonightApi {
  const open = document.getElementById('tonight-open') as HTMLButtonElement | null;
  const current = document.getElementById('tonight-current') as HTMLButtonElement | null;
  const shortcut = document.getElementById('observe-shortcut') as HTMLButtonElement | null;
  const triggers = [open, current, shortcut].filter((el): el is HTMLButtonElement => el !== null);
  let api: TonightApi | null = null;
  let pending: Promise<TonightApi> | null = null;
  let pendingTrigger: HTMLButtonElement | null = null;

  const t = (lang: Lang, zh: string, en: string) => (lang === 'zh' ? zh : en);

  const paintLabels = () => {
    const lang = hooks.language();
    if (open) open.textContent = t(lang, '今晚观测', 'Tonight’s sky');
    if (current) current.textContent = t(lang, '今晚看当前目标', 'Tonight for this satellite');
    if (shortcut) {
      const count = upcomingCount();
      shortcut.textContent = t(lang, '观测清单', 'Observing list') + (count ? ` · ${count}` : '');
    }
  };

  const onWindowFocus = () => {
    if (!api) paintLabels();
  };

  const detachStubs = () => {
    for (const button of triggers) button.removeEventListener('click', onFirstClick);
    window.removeEventListener('focus', onWindowFocus);
  };

  const ensureLoaded = (): Promise<TonightApi> => {
    if (api) return Promise.resolve(api);
    if (!pending) {
      for (const button of triggers) button.setAttribute('aria-busy', 'true');
      pending = import('./tonight')
        .then(({ mountTonight }) => {
          api = mountTonight(hooks);
          detachStubs();
          return api;
        })
        .catch((error) => {
          pending = null;
          pendingTrigger = null;
          throw error;
        })
        .finally(() => {
          for (const button of triggers) button.removeAttribute('aria-busy');
        });
    }
    return pending;
  };

  function onFirstClick(this: HTMLButtonElement) {
    if (api) return;
    pendingTrigger = this;
    this.focus({ preventScroll: true });
    void ensureLoaded()
      .then(() => {
        const target = pendingTrigger;
        pendingTrigger = null;
        target?.click();
      })
      .catch(() => { /* allow retry on next click */ });
  }

  for (const button of triggers) button.addEventListener('click', onFirstClick);
  window.addEventListener('focus', onWindowFocus);
  paintLabels();

  return {
    localize: () => {
      if (api) api.localize();
      else paintLabels();
    },
    isOpen: () => api?.isOpen() ?? false,
    isStandaloneListOpen: () => api?.isStandaloneListOpen() ?? false,
    catalogReady: () => api?.catalogReady(),
    citiesReady: () => api?.citiesReady(),
  };
}
