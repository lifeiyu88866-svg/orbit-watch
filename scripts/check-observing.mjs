/** Production-only local quality gate. Never publishes or deploys. */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const cwd = fileURLToPath(new URL('../', import.meta.url));
const checks = [
  'tonight-check.mjs',
  'tonight-weather-check.mjs',
  'field-guide-check.mjs',
  'observing-list-check.mjs',
  'offline-card-check.mjs',
];
const children = new Set();
function start(args, options = {}) {
  const child = spawn(process.execPath, args, { cwd, stdio: 'inherit', ...options });
  children.add(child);
  child.once('close', () => children.delete(child));
  return child;
}
function cleanUp() {
  for (const child of children) child.kill();
}
for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143]]) {
  process.once(signal, () => { cleanUp(); process.exitCode = code; });
}

function finish(child, label, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`${label} timed out after ${ms / 1000}s`));
    }, ms);
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('close', (code, signal) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`${label} failed (${code ?? signal})`));
    });
  });
}
function ready(server) {
  const lines = createInterface({ input: server.stdout });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => done(new Error('Local production server did not start within 15s')), 15_000);
    const onError = error => done(error);
    const onExit = code => done(new Error(`Local production server exited (${code})`));
    function done(error, url) {
      clearTimeout(timer);
      server.off('error', onError);
      server.off('exit', onExit);
      lines.close();
      if (error) reject(error); else resolve(url);
    }
    lines.on('line', line => {
      const match = /^ORBIT WATCH (http:\/\/127\.0\.0\.1:[1-9][0-9]*)$/.exec(line.trim());
      if (match) done(null, `${match[1]}/`);
    });
    server.once('error', onError);
    server.once('exit', onExit);
  });
}

try {
  const chromePath = process.env.CHROME_PATH || chromium.executablePath();
  if (!existsSync(chromePath)) {
    throw new Error('Chromium not found. Set CHROME_PATH to its executable or run npx playwright-core install chromium.');
  }
  const started = Date.now();
  // Invoke local npm CLI through Node so this also works when npm is npm.cmd.
  if (!process.env.npm_execpath) throw new Error('Start with npm run check:observing.');
  await finish(start([process.env.npm_execpath, 'run', 'build']), 'Production build', 180_000);
  const server = start(['server/serve.mjs'], {
    env: { ...process.env, PORT: '0' }, stdio: ['ignore', 'pipe', 'inherit'],
  });
  const baseUrl = await ready(server);
  console.log(`Checking production build locally at ${baseUrl}`);
  for (const check of checks) {
    if (process.exitCode) break;
    console.log(`\n=== ${check} ===`);
    await finish(start([`scripts/${check}`], {
      env: { ...process.env, BASE_URL: baseUrl, CHROME_PATH: chromePath },
    }), check, 120_000);
  }
  if (!process.exitCode) console.log(`\nPASS all ${checks.length} observing suites (${Math.round((Date.now() - started) / 1000)}s)`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode ||= 1;
} finally {
  cleanUp();
}
