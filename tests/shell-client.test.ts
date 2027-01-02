import { afterEach, expect, it, vi } from 'vitest';
import { ShellClient } from '../src/orbit/shell-client';

afterEach(() => vi.unstubAllGlobals());

function setup() {
  let active = true;
  const sent: number[] = [];
  const received: number[] = [];
  let reply: (data: object) => void;
  vi.stubGlobal('Worker', class {
    onmessage!: (event: { data: object }) => void;
    constructor() { reply = data => this.onmessage({ data }); }
    postMessage(message: { type: string; timeMs: number }) {
      if (message.type === 'propagate') sent.push(message.timeMs);
    }
  });
  const client = new ShellClient(() => active);
  client.onPositions = result => received.push(result.timeMs);
  client.init([]);
  const empty = new Float32Array();
  return {
    client, sent, received,
    setActive(value: boolean) { active = value; },
    ready: () => reply({ type: 'ready' }),
    finish: (timeMs: number) => reply({ type: 'positions', timeMs, lat: empty, lon: empty, alt: empty, xyz: empty }),
  };
}

it('drops queued work if the list opens before the next animation frame', () => {
  const w = setup();
  w.client.request(100);
  w.setActive(false);
  w.ready();
  expect(w.sent).toEqual([]);
  w.setActive(true);
  w.client.request(200);
  w.client.request(300);
  w.setActive(false);
  w.finish(200);
  expect(w.sent).toEqual([200]);
  expect(w.received).toEqual([]);
});

it('ignores a late result after reopening and runs only the newest visible request', () => {
  const w = setup();
  w.ready();
  w.client.request(100);
  w.client.request(200);
  w.client.cancel();
  w.client.request(300);
  w.client.request(400);
  expect(w.sent).toEqual([100]);
  w.finish(100);
  expect(w.received).toEqual([]);
  expect(w.sent).toEqual([100, 400]);
  w.finish(400);
  expect(w.received).toEqual([400]);
});

it('terminates the worker and ignores further work on dispose()', () => {
  const terminate = vi.fn();
  const postMessage = vi.fn();
  vi.stubGlobal('Worker', class {
    onmessage!: (event: { data: object }) => void;
    terminate = terminate;
    postMessage = postMessage;
  });
  const client = new ShellClient();
  expect(client.available).toBe(true);
  client.dispose();
  expect(terminate).toHaveBeenCalledTimes(1);
  expect(client.available).toBe(false);
  client.init([]);
  client.request(500);
  expect(postMessage).not.toHaveBeenCalled();
});
