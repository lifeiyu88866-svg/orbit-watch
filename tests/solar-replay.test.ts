import { describe, expect, it } from 'vitest';
import { parseMediaRange } from '../server/media.mjs';
import { replayTimeTAI, resolveSolarRetryFocusTarget, SUN_REPLAY_FOCUS } from '../src/ui/solar-observation';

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
});
