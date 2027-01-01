import type { Lang } from '../i18n';
import type { SolarBody } from '../orbit/solar-system';
import { isUpcoming, OBSERVING_LIST_KEY, parseObservingList } from '../orbit/observing-list';
import { readStorage } from './format';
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

const errCopy = (zh: string, en: string) => ({
  zh: `${zh}加载失败，请重试或刷新页面。`,
  en: `Failed to load ${en}. Click again to retry or reload the page.`,
});

const ERROR_COPY: Record<LazyModalKey, { zh: string; en: string }> = {
  'model-viewer': errCopy('3D 模型图鉴', '3D model gallery'),
  'surface-imagery': errCopy('街道影像模块', 'Street imagery'),
  'solar-view': errCopy('太阳系视图', 'Solar system view'),
  tonight: errCopy('今晚观测模块', 'Tonight’s sky'),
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

interface ErrorReporter {
  showError: () => void;
  clearError: () => void;
  syncLanguage: () => void;
}

function createLazyMountController<TMod, TApi>(config: {
  buttons: Array<HTMLButtonElement | null>;
  load: () => Promise<TMod>;
  mount: (mod: TMod) => TApi;
  reporter: ErrorReporter;
  onMounted?: () => void;
  onError?: () => void;
}) {
  let api: TApi | null = null;
  let pending: Promise<TApi> | null = null;

  const ensureLoaded = (): Promise<TApi> => {
    if (api) return Promise.resolve(api);
    if (!pending) {
      for (const btn of config.buttons) btn?.setAttribute('aria-busy', 'true');
      pending = config.load()
        .then((mod) => {
          api = config.mount(mod);
          config.reporter.clearError();
          config.onMounted?.();
          return api;
        })
        .catch((error) => {
          pending = null;
          config.onError?.();
          config.reporter.showError();
          throw error;
        })
        .finally(() => {
          for (const btn of config.buttons) btn?.removeAttribute('aria-busy');
        });
    }
    return pending;
  };

  return {
    getApi: () => api,
    isPending: () => pending !== null,
    ensureLoaded,
  };
}

function createLazyButtonModal<TMod, TApi extends { isOpen: () => boolean }>(config: {
  key: LazyModalKey;
  buttonId: string;
  language: () => Lang;
  label: [zh: string, en: string];
  load: () => Promise<TMod>;
  mount: (mod: TMod) => TApi;
  options?: LazyModalOptions;
}) {
  const button = document.getElementById(config.buttonId) as HTMLButtonElement | null;
  const reporter = makeErrorReporter(config.key, config.language, [button], config.options);
  const loadModule = createLazyLoader(config.load);
  const paintLabel = () => {
    if (button) button.textContent = config.language() === 'zh' ? config.label[0] : config.label[1];
  };
  const loader = createLazyMountController({
    buttons: [button],
    load: loadModule,
    mount: config.mount,
    reporter,
    onMounted: () => button?.removeEventListener('click', onFirstClick),
  });
  const onFirstClick = () => {
    if (loader.getApi() || loader.isPending()) return;
    button?.focus({ preventScroll: true });
    void loader.ensureLoaded()
      .then(() => { button?.click(); })
      .catch(() => { /* error notice displayed; allow retry on next click */ });
  };
  button?.addEventListener('click', onFirstClick);
  paintLabel();
  return {
    getApi: loader.getApi,
    sync: () => {
      paintLabel();
      reporter.syncLanguage();
    },
    isOpen: () => loader.getApi()?.isOpen() ?? false,
  };
}

function upcomingCount(): number {
  try {
    const items = parseObservingList(readStorage(OBSERVING_LIST_KEY));
    return items.filter((item) => isUpcoming(item, Date.now())).length;
  } catch {
    return 0;
  }
}

function assertMountFn<T extends (...args: never[]) => unknown>(fn: unknown, name: string): T {
  if (typeof fn !== 'function') throw new Error(`lazy modal missing ${name} export`);
  return fn as T;
}

export function createLazyModelViewer(hooks: ModelViewerHooks, options?: LazyModalOptions): ModelViewerApi {
  const modal = createLazyButtonModal({
    key: 'model-viewer',
    buttonId: 'models-open',
    language: hooks.language,
    label: ['3D 模型图鉴', '3D model gallery'],
    load: () => import('./model-viewer'),
    mount: (mod) => assertMountFn<typeof mountModelViewer>(mod.mountModelViewer, 'mountModelViewer')(hooks),
    options,
  });
  return {
    translate: () => {
      const api = modal.getApi();
      if (api) api.translate();
      else modal.sync();
    },
    isOpen: modal.isOpen,
  };
}

export function createLazySurfaceImagery(hooks: SurfaceImageryHooks, options?: LazyModalOptions): SurfaceImageryApi {
  const modal = createLazyButtonModal({
    key: 'surface-imagery',
    buttonId: 'surface-open',
    language: hooks.language,
    label: ['街道影像', 'Street imagery'],
    load: () => import('./surface-imagery'),
    mount: (mod) => assertMountFn<typeof mountSurfaceImagery>(mod.mountSurfaceImagery, 'mountSurfaceImagery')(hooks),
    options,
  });
  return {
    localize: () => {
      const api = modal.getApi();
      if (api) api.localize();
      else modal.sync();
    },
    isOpen: modal.isOpen,
  };
}

export function createLazySolarView(hooks: SolarViewHooks, options?: LazyModalOptions): SolarViewApi {
  const open = document.getElementById('solar-open') as HTMLButtonElement | null;
  const reporter = makeErrorReporter('solar-view', hooks.language, [open], options);
  const loadModule = createLazyLoader(() => import('./solar-view'));
  let showToken = 0;
  let hasPendingShow = false;
  let pendingBody: SolarBody | undefined;

  const paintLabel = () => {
    if (open) open.textContent = hooks.language() === 'zh' ? '太阳系' : 'Solar system';
  };

  const loader = createLazyMountController({
    buttons: [open],
    load: loadModule,
    mount: (mod) => assertMountFn<typeof mountSolarView>(mod.mountSolarView, 'mountSolarView')(hooks),
    reporter,
    onMounted: () => open?.removeEventListener('click', onFirstClick),
  });

  const requestShow = (body?: SolarBody) => {
    const token = ++showToken;
    hasPendingShow = true;
    pendingBody = body;
    void loader.ensureLoaded()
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
    if (loader.getApi() || hasPendingShow) return;
    open?.focus({ preventScroll: true });
    requestShow(undefined);
  };

  open?.addEventListener('click', onFirstClick);
  paintLabel();

  return {
    show: (body?: SolarBody) => {
      const api = loader.getApi();
      if (api) api.show(body);
      else requestShow(body);
    },
    close: () => {
      showToken += 1;
      hasPendingShow = false;
      pendingBody = undefined;
      reporter.clearError();
      loader.getApi()?.close();
    },
    refresh: (timeMs: number, force?: boolean) => {
      loader.getApi()?.refresh(timeMs, force);
    },
    localize: () => {
      const api = loader.getApi();
      if (api) api.localize();
      else {
        paintLabel();
        reporter.syncLanguage();
      }
    },
    isOpen: () => loader.getApi()?.isOpen() ?? hasPendingShow,
  };
}

export function createLazyTonight(hooks: TonightHooks, options?: LazyModalOptions): TonightApi {
  const open = document.getElementById('tonight-open') as HTMLButtonElement | null;
  const current = document.getElementById('tonight-current') as HTMLButtonElement | null;
  const shortcut = document.getElementById('observe-shortcut') as HTMLButtonElement | null;
  const triggers = [open, current, shortcut].filter((el): el is HTMLButtonElement => el !== null);
  const reporter = makeErrorReporter('tonight', hooks.language, triggers, options);
  const loadModule = createLazyLoader(() => import('./tonight'));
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
    if (!loader.getApi()) paintLabels();
  };

  const loader = createLazyMountController({
    buttons: triggers,
    load: loadModule,
    mount: (mod) => assertMountFn<typeof mountTonight>(mod.mountTonight, 'mountTonight')(hooks),
    reporter,
    onMounted: () => {
      for (const button of triggers) button.removeEventListener('click', onFirstClick);
      window.removeEventListener('focus', onWindowFocus);
    },
    onError: () => {
      pendingTrigger = null;
    },
  });

  function onFirstClick(this: HTMLButtonElement) {
    if (loader.getApi()) return;
    pendingTrigger = this;
    this.focus({ preventScroll: true });
    void loader.ensureLoaded()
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
      const api = loader.getApi();
      if (api) api.localize();
      else {
        paintLabels();
        reporter.syncLanguage();
      }
    },
    isOpen: () => loader.getApi()?.isOpen() ?? false,
    isStandaloneListOpen: () => loader.getApi()?.isStandaloneListOpen() ?? false,
    catalogReady: () => loader.getApi()?.catalogReady(),
    citiesReady: () => loader.getApi()?.citiesReady(),
  };
}
