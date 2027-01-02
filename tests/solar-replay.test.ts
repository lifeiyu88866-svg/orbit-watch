import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseMediaRange } from '../server/media.mjs';
import { replayTimeTAI, resolveSolarRetryFocusTarget, solarObsNote, solarObsText, SUN_REPLAY_FOCUS } from '../src/ui/solar-observation';

describe('archived solar playback', () => {
  it('keeps each band’s distinct TAI frame offset at the same replay position', () => {
    expect(replayTimeTAI(23009, 0)).toBe('06:23:29 TAI');
    expect(replayTimeTAI(23009, SUN_REPLAY_FOCUS)).toBe('06:59:29 TAI');
    expect(replayTimeTAI(23013, SUN_REPLAY_FOCUS)).toBe('06:59:33 TAI');
    expect(replayTimeTAI(23009, SUN_REPLAY_FOCUS + 1 / 15)).toBe('06:59:53 TAI');
  });

  it('handles iOS media probes, open ranges, and suffixes', () => {
    expect(parseMediaRange(undefined, 20)).toBeUndefined();
    expect(parseMediaRange('bytes=0-1', 20)).toEqual({ start: 0, end: 1 });
    expect(parseMediaRange('bytes=9-', 20)).toEqual({ start: 9, end: 19 });
    expect(parseMediaRange('bytes=-7', 20)).toEqual({ start: 13, end: 19 });
    expect(parseMediaRange('bytes=9-100', 20)).toEqual({ start: 9, end: 19 });
  });

  it('rejects invalid or non-decodable ranges', () => {
    for (const invalid of ['bytes=-0', 'bytes=9-8', 'bytes=20-', 'bytes=2-8,11-15', 'bytes=9007199254740995-', 'bytes=-']) {
      expect(parseMediaRange(invalid, 20)).toBeNull();
    }
  });

  it('returns focus to canvas when focusable and falls back to the first visible enabled control otherwise', () => {
    const focus = () => {};
    const readyCanvas = { isConnected: true, hidden: false, tabIndex: 0, getAttribute: () => null, focus };
    const lostCanvas = { isConnected: true, hidden: false, tabIndex: -1, getAttribute: () => null, focus };
    const ariaHiddenCanvas = { isConnected: true, hidden: false, tabIndex: 0, getAttribute: (k: string) => (k === 'aria-hidden' ? 'true' : null), focus };
    const hiddenBtn = { isConnected: true, hidden: true, disabled: false, focus };
    const disabledBtn = { isConnected: true, hidden: false, disabled: true, focus };
    const closeBtn = { isConnected: true, hidden: false, disabled: false, focus };

    expect(resolveSolarRetryFocusTarget(readyCanvas, [closeBtn])).toBe(readyCanvas);
    expect(resolveSolarRetryFocusTarget(lostCanvas, [hiddenBtn, disabledBtn, closeBtn])).toBe(closeBtn);
    expect(resolveSolarRetryFocusTarget(ariaHiddenCanvas, [disabledBtn, closeBtn])).toBe(closeBtn);
    expect(resolveSolarRetryFocusTarget(null, [hiddenBtn, disabledBtn])).toBeNull();
  });

  it('localizes solarObsText (37 slots) and solarObsNote (10 IDs) across all 8 locales with en fallback', () => {
    const langs = ['en', 'zh', 'ja', 'ko', 'ru', 'es', 'pt', 'fr'] as const;
    const noteIds = ['hmi', '304', '171', 'occator', 'facula', 'octavia', 'ushas', 'hollows', 'hirise', 'ejecta'] as const;
    const enText = solarObsText('en');
    expect(enText.length).toBe(37);
    for (const lang of langs) {
      const ui = solarObsText(lang);
      expect(ui.length, `${lang} ui slot count`).toBe(37);
      for (const [idx, value] of ui.entries()) {
        expect(value.trim().length, `${lang} ui[${idx}] empty`).toBeGreaterThan(0);
        expect(value, `${lang} ui[${idx}] fullstop space`).not.toContain('。 ');
        expect(value, `${lang} ui[${idx}] double space`).not.toContain('  ');
        if (lang !== 'zh' && lang !== 'ja') {
          expect(value, `${lang} ui[${idx}] Han residue`).not.toMatch(/[\u4e00-\u9fff]/);
        }
      }
      if (lang !== 'en') {
        expect(ui.join('|'), `${lang} ui distinct from en`).not.toBe(enText.join('|'));
      }
      for (const id of noteIds) {
        const note = solarObsNote(id, lang);
        expect(note.trim().length, `${lang}.note.${id} empty`).toBeGreaterThan(0);
        expect(note, `${lang}.note.${id} fullstop space`).not.toContain('。 ');
        expect(note, `${lang}.note.${id} double space`).not.toContain('  ');
        if (lang !== 'zh' && lang !== 'ja') {
          expect(note, `${lang}.note.${id} Han residue`).not.toMatch(/[\u4e00-\u9fff]/);
        }
        if (lang !== 'en') {
          expect(note, `${lang}.note.${id} distinct from en`).not.toBe(solarObsNote(id, 'en'));
        }
      }
    }
    expect(solarObsText('xx')).toEqual(enText);
    expect(solarObsNote('hmi', 'xx')).toBe(solarObsNote('hmi', 'en'));
    expect(solarObsNote('missing', 'en')).toBe('');
  });

  it('keeps solar-observation lazily imported from solar-view with retry-gated offline notice', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/ui/solar-view.ts'), 'utf8');
    expect(src).not.toMatch(/^\s*import\s+\{[^}]*\}\s+from\s+['"]\.\/solar-observation['"]/m);
    expect(src).toContain("import('./solar-observation')");
    expect(src).toContain('createRetryGate()');
    expect(src).toContain('solar-obs-notice');
    expect(src).toContain('ui.obsOffline');
    expect(src).toContain('ui.obsRetry');
    expect(src).toContain("obsNotice.append(obsNoticeText, ' ', obsRetryBtn)");
    expect(src).toMatch(/paintLocaleNotice\(\);\s+paintObsNotice\(\);/);
  });
});
