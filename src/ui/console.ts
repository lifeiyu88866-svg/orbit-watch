export const CONSOLE_MODULES = [
  'metrics',
  'passes',
  'library',
  'screening',
  'compare',
  'plan',
  'history',
  'left',
  'timebar',
] as const;

export type ConsoleModule = (typeof CONSOLE_MODULES)[number];
export type ConsoleState = Record<ConsoleModule, boolean>;

export const CONSOLE_KEY = 'orbit-watch-console-v1';

export function defaultConsole(): ConsoleState {
  return {
    metrics: true,
    passes: true,
    library: true,
    screening: true,
    compare: true,
    plan: true,
    history: true,
    left: true,
    timebar: true,
  };
}

export function loadConsole(raw: string | null): ConsoleState {
  const state = defaultConsole();
  if (!raw) return state;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return state;
    const record = parsed as Record<string, unknown>;
    for (const key of CONSOLE_MODULES) {
      if (typeof record[key] === 'boolean') state[key] = record[key];
    }
    return state;
  } catch {
    return state;
  }
}

export function saveConsole(state: ConsoleState): string {
  const stored: ConsoleState = defaultConsole();
  for (const key of CONSOLE_MODULES) stored[key] = state[key];
  return JSON.stringify(stored);
}
