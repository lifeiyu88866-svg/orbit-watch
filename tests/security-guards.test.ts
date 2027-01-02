import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createNavigationGuards } from '../server/http-utils.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');

function walkSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkSourceFiles(full));
    else if (/\.(?:ts|tsx|js|mjs)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function stripComments(source: string): string {
  return source.replace(
    /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|(?:[=(:,[!&|?;{}]|\breturn|\btypeof|\bcase)\s*\/(?![/*])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n])+\/[dgimsuvy]*)|\/\*[\s\S]*?\*\/|\/\/.*$/gm,
    (_m, keep) => keep ?? '',
  );
}

const SRC_DANGEROUS_SINK_RE = /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\s*\(|new\s+Function\b/;
const RUNTIME_DANGEROUS_SINK_RE = /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\s*\(|new\s+Function\b|child_process|\bexecSync\s*\(|\bspawn(?:Sync)?\s*\(|\bexecFile(?:Sync)?\s*\(|(?<![.\w])exec\s*\(|\bvm\.runIn|\bimportScripts\s*\(|\bexecuteJavaScript\s*\(/;

describe('permanent security regression guards', () => {
  it('detects dangerous sinks after URL literals and ignores comments and RegExp.exec()', () => {
    expect(SRC_DANGEROUS_SINK_RE.test(stripComments('const u = "https://example.com"; eval("1");'))).toBe(true);
    expect(SRC_DANGEROUS_SINK_RE.test(stripComments('const u = `https://example.com`; document.write("x");'))).toBe(true);
    expect(SRC_DANGEROUS_SINK_RE.test(stripComments('// eval("commented")\n/* new Function("return 1") */\nconst ok = 1;'))).toBe(false);
    expect(SRC_DANGEROUS_SINK_RE.test(stripComments('const r = /https:\\/\\//; eval("1");'))).toBe(true);
    expect(SRC_DANGEROUS_SINK_RE.test(stripComments('const x = a / b / c; // eval("1")'))).toBe(false);
    expect(RUNTIME_DANGEROUS_SINK_RE.test(stripComments('const m = /^abc/.exec("abc");'))).toBe(false);
    expect(RUNTIME_DANGEROUS_SINK_RE.test(stripComments('const u = "https://example.com"; exec("ls");'))).toBe(true);
    expect(RUNTIME_DANGEROUS_SINK_RE.test(stripComments('const u = "https://example.com"; // exec("ls")'))).toBe(false);
  });

  it('ensures dynamic target="_blank" assignments in src/ set noopener noreferrer and no window.open() is used', () => {
    const blankFiles: string[] = [];
    const missingRel: string[] = [];
    const windowOpenHits: string[] = [];
    for (const file of walkSourceFiles(path.join(ROOT, 'src'))) {
      const content = stripComments(fs.readFileSync(file, 'utf8'));
      const relPath = path.relative(ROOT, file).replace(/\\/g, '/');
      if (/\bwindow\.open\s*\(/.test(content)) windowOpenHits.push(relPath);
      if (/\.target\s*=\s*['"]_blank['"]|setAttribute\(\s*['"]target['"]\s*,\s*['"]_blank['"]\s*\)/.test(content)) {
        blankFiles.push(relPath);
        const hasRel = /\.rel\s*=\s*['"]([^'"]*)['"]|setAttribute\(\s*['"]rel['"]\s*,\s*['"]([^'"]*)['"]\s*\)/.exec(content);
        const tokens = new Set((hasRel?.[1] ?? hasRel?.[2] ?? '').toLowerCase().split(/\s+/).filter(Boolean));
        if (!tokens.has('noopener') || !tokens.has('noreferrer')) missingRel.push(relPath);
      }
    }
    expect(windowOpenHits).toEqual([]);
    expect(blankFiles).toContain('src/ui/surface-imagery.ts');
    expect(missingRel).toEqual([]);
  });

  it('ensures every target="_blank" anchor in index.html includes rel tokens noopener and noreferrer', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const anchors = [...html.matchAll(/<a\b[^>]*>/gi)].map((m) => m[0]);
    const blankAnchors = anchors.filter((tag) => /\btarget\s*=\s*(?:"_blank"|'_blank'|_blank\b)/i.test(tag));
    expect(blankAnchors.length).toBeGreaterThanOrEqual(18);
    const missing = blankAnchors.filter((tag) => {
      const relMatch = /\brel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
      const tokens = new Set((relMatch?.[1] ?? relMatch?.[2] ?? relMatch?.[3] ?? '').toLowerCase().split(/\s+/).filter(Boolean));
      return !tokens.has('noopener') || !tokens.has('noreferrer');
    });
    expect(missing).toEqual([]);
  });

  it('keeps src/ free of raw HTML injection and dynamic code execution sinks', () => {
    const hits: string[] = [];
    for (const file of walkSourceFiles(path.join(ROOT, 'src'))) {
      const content = stripComments(fs.readFileSync(file, 'utf8'));
      if (SRC_DANGEROUS_SINK_RE.test(content)) hits.push(path.relative(ROOT, file).replace(/\\/g, '/'));
    }
    expect(hits).toEqual([]);
  });

  it('keeps server/, electron/, and src/sw.js free of dynamic exec, shell, and injection sinks', () => {
    const files = [
      ...walkSourceFiles(path.join(ROOT, 'server')),
      ...walkSourceFiles(path.join(ROOT, 'electron')),
      path.join(ROOT, 'src/sw.js'),
    ];
    const hits: string[] = [];
    for (const file of files) {
      const content = stripComments(fs.readFileSync(file, 'utf8'));
      if (RUNTIME_DANGEROUS_SINK_RE.test(content)) hits.push(path.relative(ROOT, file).replace(/\\/g, '/'));
    }
    expect(hits).toEqual([]);
  });

  it('enforces app-origin and http(s)-only external link rules in Electron navigation guards', () => {
    const appOrigin = 'http://127.0.0.1:41739';
    const openExternal = vi.fn();
    const { handleWindowOpen, handleNavigation } = createNavigationGuards(appOrigin, openExternal);

    expect(handleWindowOpen({ url: 'https://celestrak.org/' })).toEqual({ action: 'deny' });
    expect(openExternal).toHaveBeenCalledWith('https://celestrak.org/');
    openExternal.mockClear();

    for (const blocked of ['javascript:alert(1)', 'file:///etc/passwd', 'data:text/html,x', 'not-a-url']) {
      expect(handleWindowOpen({ url: blocked })).toEqual({ action: 'deny' });
    }
    expect(openExternal).not.toHaveBeenCalled();

    const sameOriginEvent = { preventDefault: vi.fn() };
    handleNavigation(sameOriginEvent, `${appOrigin}/index.html?lang=zh`);
    expect(sameOriginEvent.preventDefault).not.toHaveBeenCalled();
    expect(openExternal).not.toHaveBeenCalled();

    const extEvent = { preventDefault: vi.fn() };
    handleNavigation(extEvent, 'https://open-meteo.com/');
    expect(extEvent.preventDefault).toHaveBeenCalledTimes(1);
    expect(openExternal).toHaveBeenCalledWith('https://open-meteo.com/');
    openExternal.mockClear();

    for (const bad of [
      'http://127.0.0.1:41739@evil.example/',
      'https://user:pass@evil.example/',
      'file:///etc/passwd',
      'javascript:alert(1)',
      'data:text/html,<h1>x</h1>',
    ]) {
      const ev = { preventDefault: vi.fn() };
      handleNavigation(ev, bad);
      expect(ev.preventDefault, bad).toHaveBeenCalledTimes(1);
      expect(openExternal, bad).not.toHaveBeenCalled();
    }
  });

  it('wires Electron window-open, navigate, redirect guards and hardened webPreferences', () => {
    const main = fs.readFileSync(path.join(ROOT, 'electron/main.mjs'), 'utf8');
    expect(main).toContain('contextIsolation: true');
    expect(main).toContain('nodeIntegration: false');
    expect(main).toContain('sandbox: true');
    expect(main).toContain('setWindowOpenHandler(handleWindowOpen)');
    expect(main).toContain("on('will-navigate', handleNavigation)");
    expect(main).toContain("on('will-redirect', handleNavigation)");
  });
});
