import type { Lang } from '../i18n';
import type { SolarBody } from '../orbit/solar-system';
import { isUpcoming, OBSERVING_LIST_KEY, parseObservingList } from '../orbit/observing-list';
import { createLazyLoader } from './lazy-modules';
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

type LazyModalKey = 'model-viewer' | 'surface-imagery' | 'solar-view' | 'tonight';

export interface LazyModalOptions {
  onError?: (message: string | null) => void;
}

const ERROR_COPY: Record<LazyModalKey, { zh: string; en: string }> = {
  'model-viewer': {
    zh: '3D 模型图鉴加载失败，请重试或刷新页面。',
    en: 'Failed to load 3D model gallery. Click again to retry or reload the page.',
  },
  'surface-imagery': {
    zh: '街道影像模块加载失败，请重试或刷新页面。',
    en: 'Failed to load Street imagery. Click again to retry or reload the page.',
  },
  'solar-view': {
    zh: '太阳系视图加载失败，请重试或刷新页面。',
    en: 'Failed to load Solar system view. Click again to retry or reload the page.',
  },
  tonight: {
    zh: '今晚观测模块加载失败，请重试或刷新页面。',
    en: 'Failed to load Tonight’s sky. Click again to retry or reload the page.',
  },
};

const LAZY_STATUS_ID = 'lazy-modal-status';

function getOrCreateStatusNode(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const existing = document.getElementById(LAZY_STATUS_ID);
  if (existing) return existing;
  const stage = document.getElementById('stage');
  if (!stage || typeof document.createElement !== 'function' || typeof stage.appendChild !== 'function') {
    return null;
  }
  const node = document.createElement('div');
  node.id = LAZY_STATUS_ID;
  node.setAttribute('role', 'status');
  node.setAttribute('aria-live', 'polite');
  node.hidden = true;
  stage.appendChild(node);
  return node;
}

function makeErrorReporter(
  key: LazyModalKey,
  language: () => Lang,
  buttons: Array<HTMLButtonElement | null>,
  options?: LazyModalOptions,
) {
  let active = false;
  const message = () => (language() === 'zh' ? ERROR_COPY[key].zh : ERROR_COPY[key].en);
  const paint = () => {
    const text = active ? message() : null;
    for (const btn of buttons) {
      if (!btn) continue;
      if (text) btn.setAttribute('title', text);
      else btn.removeAttribute('title');
    }
    const status = document.getElementById(LAZY_STATUS_ID) ?? (text ? getOrCreateStatusNode() : null);
    if (status) {
      if (text) {
        status.textContent = text;
        status.hidden = false;
        status.dataset.modal = key;
      } else if (status.dataset.modal === key || !status.dataset.modal) {
        status.textContent = '';
        status.hidden = true;
        delete status.dataset.modal;
      }
    }
    options?.onError?.(text);
  };
  return {
    showError: () => {
      active = true;
      paint();
    },
    clearError: () => {
      if (!active) return;
      active = false;
      paint();
    },
    syncLanguage: () => {
      if (active) paint();
    },
  };
}

function upcomingCount(): number {
  try {
    const items = parseObservingList(localStorage.getItem(OBSERVING_LIST_KEY));
    return items.filter((item) => isUpcoming(item, Date.now())).length;
  } catch {
    return 0;
  }
}

export function createLazyModelViewer(hooks: ModelViewerHooks, options?: LazyModalOptions): ModelViewerApi {
  const trigger = document.getElementById('models-open') as HTMLButtonElement | null;
  const reporter = makeErrorReporter('model-viewer', hooks.language, [trigger], options);
  const loadModule = createLazyLoader(() => import('./model-viewer'));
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
      pending = loadModule()
        .then((mod) => {
          if (typeof mod.mountModelViewer !== 'function') {
            throw new Error('model-viewer module missing mountModelViewer export');
          }
          api = mod.mountModelViewer(hooks);
          reporter.clearError();
          trigger?.removeEventListener('click', onFirstClick);
          return api;
        })
        .catch((error) => {
          pending = null;
          reporter.showError();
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
      .catch(() => { /* error notice displayed; allow retry on next click */ });
  };

  trigger?.addEventListener('click', onFirstClick);
  paintLabel();

  return {
    translate: () => {
      if (api) api.translate();
      else {
        paintLabel();
        reporter.syncLanguage();
      }
    },
    isOpen: () => api?.isOpen() ?? false,
  };
}

export function createLazySurfaceImagery(hooks: SurfaceImageryHooks, options?: LazyModalOptions): SurfaceImageryApi {
  const button = document.getElementById('surface-open') as HTMLButtonElement | null;
  const reporter = makeErrorReporter('surface-imagery', hooks.language, [button], options);
  const loadModule = createLazyLoader(() => import('./surface-imagery'));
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
      pending = loadModule()
        .then((mod) => {
          if (typeof mod.mountSurfaceImagery !== 'function') {
            throw new Error('surface-imagery module missing mountSurfaceImagery export');
          }
          api = mod.mountSurfaceImagery(hooks);
          reporter.clearError();
          button?.removeEventListener('click', onFirstClick);
          return api;
        })
        .catch((error) => {
          pending = null;
          reporter.showError();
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
      .catch(() => { /* error notice displayed; allow retry on next click */ });
  };

  button?.addEventListener('click', onFirstClick);
  paintLabel();

  return {
    localize: () => {
      if (api) api.localize();
      else {
        paintLabel();
        reporter.syncLanguage();
      }
    },
    isOpen: () => api?.isOpen() ?? false,
  };
}

export function createLazySolarView(hooks: SolarViewHooks, options?: LazyModalOptions): SolarViewApi {
  const open = document.getElementById('solar-open') as HTMLButtonElement | null;
  const reporter = makeErrorReporter('solar-view', hooks.language, [open], options);
  const loadModule = createLazyLoader(() => import('./solar-view'));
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
      pending = loadModule()
        .then((mod) => {
          if (typeof mod.mountSolarView !== 'function') {
            throw new Error('solar-view module missing mountSolarView export');
          }
          api = mod.mountSolarView(hooks);
          reporter.clearError();
          open?.removeEventListener('click', onFirstClick);
          return api;
        })
        .catch((error) => {
          pending = null;
          reporter.showError();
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
      reporter.clearError();
      api?.close();
    },
    refresh: (timeMs: number, force?: boolean) => {
      api?.refresh(timeMs, force);
    },
    localize: () => {
      if (api) api.localize();
      else {
        paintLabel();
        reporter.syncLanguage();
      }
    },
    isOpen: () => api?.isOpen() ?? hasPendingShow,
  };
}

export function createLazyTonight(hooks: TonightHooks, options?: LazyModalOptions): TonightApi {
  const open = document.getElementById('tonight-open') as HTMLButtonElement | null;
  const current = document.getElementById('tonight-current') as HTMLButtonElement | null;
  const shortcut = document.getElementById('observe-shortcut') as HTMLButtonElement | null;
  const triggers = [open, current, shortcut].filter((el): el is HTMLButtonElement => el !== null);
  const reporter = makeErrorReporter('tonight', hooks.language, triggers, options);
  const loadModule = createLazyLoader(() => import('./tonight'));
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
      pending = loadModule()
        .then((mod) => {
          if (typeof mod.mountTonight !== 'function') {
            throw new Error('tonight module missing mountTonight export');
          }
          api = mod.mountTonight(hooks);
          reporter.clearError();
          detachStubs();
          return api;
        })
        .catch((error) => {
          pending = null;
          pendingTrigger = null;
          reporter.showError();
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
      .catch(() => { /* error notice displayed; allow retry on next click */ });
  }

  for (const button of triggers) button.addEventListener('click', onFirstClick);
  window.addEventListener('focus', onWindowFocus);
  paintLabels();

  return {
    localize: () => {
      if (api) api.localize();
      else {
        paintLabels();
        reporter.syncLanguage();
      }
    },
    isOpen: () => api?.isOpen() ?? false,
    isStandaloneListOpen: () => api?.isStandaloneListOpen() ?? false,
    catalogReady: () => api?.catalogReady(),
    citiesReady: () => api?.citiesReady(),
  };
}
