import { describe, expect, it } from 'vitest';
import { CONSOLE_MODULES, defaultConsole, loadConsole, saveConsole } from '../src/ui/console';

describe('mission console', () => {
  it('shows every module until the user hides one, and the choice round-trips', () => {
    const fresh = loadConsole(null);
    expect(CONSOLE_MODULES.every((key) => fresh[key])).toBe(true);
    fresh.library = false;
    fresh.left = false;
    const again = loadConsole(saveConsole(fresh));
    expect(again.library).toBe(false);
    expect(again.left).toBe(false);
    expect(again.passes).toBe(true);
  });

  it('ignores a broken saved value and unknown keys', () => {
    expect(loadConsole('not-json')).toEqual(defaultConsole());
    const parsed = loadConsole(JSON.stringify({ metrics: false, invented: false }));
    expect(parsed.metrics).toBe(false);
    expect(parsed.passes).toBe(true);
    expect('invented' in parsed).toBe(false);
  });
});
