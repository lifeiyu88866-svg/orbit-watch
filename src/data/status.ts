import type { ElementOrigin, SatEntry } from '../types';
import type { Lang } from '../i18n';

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
  return lang === 'zh' ? `超前 ${body}` : `${body} ahead of this clock`;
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
      sourceUrl: 'https://celestrak.org/NORAD/elements/gp.php',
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
  const zh = lang === 'zh';
  if (facts.origin === 'missing') {
    return {
      level: 'bad',
      text: zh
        ? '没有这个卫星的轨道根数。不显示过境时间。'
        : 'No orbital elements for this satellite. Pass times are not shown.',
    };
  }
  const epoch = facts.epochMs == null ? '—' : formatUtc(facts.epochMs);
  const fetched = facts.fetchedAt ? formatUtc(Date.parse(facts.fetchedAt)) : '—';
  const age = facts.ageHours == null ? '—' : formatAge(facts.ageHours, lang);
  let level: 'ok' | 'warn' | 'bad' = facts.origin === 'live' ? 'ok' : 'warn';
  let text: string;
  if (facts.origin === 'live') {
    text = zh
      ? `实时 CelesTrak GP。抓取于 ${fetched}。TLE 历元 ${epoch}（数据年龄 ${age}）。${facts.sourceUrl}`
      : `Live CelesTrak GP. Fetched ${fetched}. TLE epoch ${epoch} (age ${age}). ${facts.sourceUrl}`;
  } else if (facts.origin === 'cached') {
    text = zh
      ? `浏览器缓存的根数，来自上次成功抓取 ${fetched}，不是这次的实时下载。TLE 历元 ${epoch}（数据年龄 ${age}）。${facts.liveError ? `实时抓取失败：${facts.liveError}` : ''}`
      : `Cached elements from the last successful fetch at ${fetched}, not a new live download. TLE epoch ${epoch} (age ${age}). ${facts.liveError ? `Live fetch failed: ${facts.liveError}.` : ''} ${facts.sourceUrl}`;
  } else {
    text = zh
      ? `随应用提供的快照（获取于 ${fetched}），不是实时下载。TLE 历元 ${epoch}（数据年龄 ${age}）。${facts.liveError ? `实时抓取失败：${facts.liveError}` : ''}`
      : `Bundled snapshot shipped with ORBIT WATCH (retrieved ${fetched}). Not a live download. TLE epoch ${epoch} (age ${age}). ${facts.liveError ? `Live fetch failed: ${facts.liveError}.` : ''} ${facts.sourceUrl}`;
  }
  if (facts.pendingLive && facts.origin !== 'live') {
    text += zh ? ' 正在从 CelesTrak 刷新。' : ' Refreshing from CelesTrak.';
  }
  if (facts.stale) {
    level = 'warn';
    text += zh
      ? ' 根数已过期。下面的时间仍由这些根数计算，但轨道可能已经漂移。'
      : ' These elements are stale. Times below are still computed from them, but the orbit may have drifted.';
  }
  if (facts.ageHours != null && facts.ageHours < -3) {
    level = 'warn';
    text += zh ? ' 历元时间超前于本机时钟。' : ' The epoch is ahead of this clock.';
  }
  return { level, text: text.replace(/\s+/g, ' ').trim() };
}

export function headerPill(facts: ElementFacts, lang: Lang, partial: boolean): { level: 'ok' | 'warn' | 'bad'; text: string } {
  const banner = formatElementBanner(facts, lang);
  const zh = lang === 'zh';
  const epoch = facts.epochMs == null ? '' : formatUtc(facts.epochMs);
  if (facts.pendingLive && facts.origin !== 'live') {
    const word = facts.origin === 'cached' ? (zh ? '缓存' : 'CACHED') : zh ? '内置快照' : 'BUNDLED';
    return {
      level: 'warn',
      text: zh ? `${word} · 正在刷新 · 历元 ${epoch}` : `${word} · REFRESHING · epoch ${epoch}`,
    };
  }
  if (facts.origin === 'missing') return { level: 'bad', text: zh ? '无根数' : 'NO ELEMENTS' };
  let text =
    facts.origin === 'live'
      ? zh
        ? `实时 · 历元 ${epoch}`
        : `LIVE · epoch ${epoch}`
      : facts.origin === 'cached'
        ? zh
          ? `缓存 · 历元 ${epoch}`
          : `CACHED · epoch ${epoch}`
        : zh
          ? `内置快照 · 历元 ${epoch}`
          : `BUNDLED · epoch ${epoch}`;
  if (partial && facts.origin === 'live') text += zh ? ' · 部分分组回退' : ' · some groups fell back';
  return { level: facts.stale ? 'warn' : banner.level, text };
}
