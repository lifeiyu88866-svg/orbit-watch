import type { ElementOrigin, SatEntry } from '../types';
import { translate, type Lang } from '../i18n';
import { CELESTRAK_GP } from './celestrak';

const st = (lang: Lang) => translate(lang, 'elStatus').split('|');
const fill = (tpl: string, f: string, e: string, a: string, u = '') =>
  tpl.replace('{fetched}', f).replace('{epoch}', e).replace('{age}', a).replace('{url}', u);

export interface ElementFacts {
  origin: ElementOrigin | 'missing';
  fetchedAt: string | null;
  epochMs: number | null;
  ageHours: number | null;
  stale: boolean;
  sourceUrl: string;
  liveError: string | null;
  pendingLive: boolean;
}

export function formatUtc(ms: number): string {
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return '—';
  const p = (value: number) => String(value).padStart(2, '0');
  return `${date.getUTCFullYear()}-${p(date.getUTCMonth() + 1)}-${p(date.getUTCDate())} ${p(date.getUTCHours())}:${p(date.getUTCMinutes())}:${p(date.getUTCSeconds())} UTC`;
}

export function formatAge(hours: number, lang: Lang): string {
  const ahead = hours < 0;
  const abs = Math.abs(hours);
  const body = abs < 48 ? `${abs.toFixed(1)} h` : `${(abs / 24).toFixed(1)} d`;
  if (!ahead) return body;
  return st(lang)[0].replace('{body}', body);
}

export function elementFacts(
  entry: SatEntry | null,
  nowMs: number,
  opts?: { liveError?: string | null; pendingLive?: boolean },
): ElementFacts {
  if (!entry) {
    return {
      origin: 'missing',
      fetchedAt: null,
      epochMs: null,
      ageHours: null,
      stale: false,
      sourceUrl: CELESTRAK_GP,
      liveError: opts?.liveError ?? null,
      pendingLive: opts?.pendingLive ?? false,
    };
  }
  const ageHours = (nowMs - entry.epochMs) / 3_600_000;
  return {
    origin: entry.origin,
    fetchedAt: entry.fetchedAt,
    epochMs: entry.epochMs,
    ageHours,
    stale: ageHours > 72,
    sourceUrl: entry.sourceUrl,
    liveError: opts?.liveError ?? null,
    pendingLive: opts?.pendingLive ?? false,
  };
}

export function formatElementBanner(facts: ElementFacts, lang: Lang): { level: 'ok' | 'warn' | 'bad'; text: string } {
  const t = st(lang);
  if (facts.origin === 'missing') {
    return { level: 'bad', text: t[1] };
  }
  const epoch = facts.epochMs == null ? '—' : formatUtc(facts.epochMs);
  const fetched = facts.fetchedAt ? formatUtc(Date.parse(facts.fetchedAt)) : '—';
  const age = facts.ageHours == null ? '—' : formatAge(facts.ageHours, lang);
  const cjk = lang === 'zh' || lang === 'ja';
  let level: 'ok' | 'warn' | 'bad' = facts.origin === 'live' ? 'ok' : 'warn';
  const parts: string[] = [];
  if (facts.origin === 'live') {
    parts.push(fill(t[2], fetched, epoch, age, facts.sourceUrl));
  } else {
    parts.push(fill(t[facts.origin === 'cached' ? 3 : 4], fetched, epoch, age));
    if (facts.liveError) parts.push(t[5].replace('{err}', facts.liveError));
    if (!cjk) parts.push(facts.sourceUrl);
  }
  if (facts.pendingLive && facts.origin !== 'live') parts.push(t[6]);
  if (facts.stale) {
    level = 'warn';
    parts.push(t[7]);
  }
  if (facts.ageHours != null && facts.ageHours < -3) {
    level = 'warn';
    parts.push(t[8]);
  }
  return { level, text: parts.join(cjk ? '' : ' ').replace(/ {2,}/g, ' ').trim() };
}

export function headerPill(facts: ElementFacts, lang: Lang, partial: boolean): { level: 'ok' | 'warn' | 'bad'; text: string } {
  const t = st(lang);
  if (facts.origin === 'missing') return { level: 'bad', text: t[12] };
  const epoch = facts.epochMs == null ? '' : formatUtc(facts.epochMs);
  const word = t[facts.origin === 'live' ? 9 : facts.origin === 'cached' ? 10 : 11];
  if (facts.pendingLive && facts.origin !== 'live') {
    return { level: 'warn', text: `${word} · ${t[13]} · ${t[14]} ${epoch}` };
  }
  let text = `${word} · ${t[14]} ${epoch}`;
  if (partial && facts.origin === 'live') text += ` · ${t[15]}`;
  return { level: facts.stale || facts.origin !== 'live' || (facts.ageHours != null && facts.ageHours < -3) ? 'warn' : 'ok', text };
}
