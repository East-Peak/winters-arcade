import { describe, expect, it } from 'vitest';
import { cacheKey, createFetcher, type FetchLike } from './fetchCache';

const bytes = (s: string): Uint8Array => new TextEncoder().encode(s);
const ok = (s: string) => ({ ok: true, status: 200, bytes: async () => bytes(s) });
const bad = (status: number) => ({ ok: false, status, bytes: async () => bytes('') });

function rig(responses: Record<string, ReturnType<typeof ok>[]>, opts: { offline?: boolean } = {}) {
  const calls: {
    url: string;
    at: number;
    ua: string | undefined;
    body: string | undefined;
    service: string | undefined;
  }[] = [];
  const store = new Map<string, string>();
  let clock = 0;
  const sleeps: number[] = [];
  const fetchImpl: FetchLike = async (url, init) => {
    calls.push({
      url,
      at: clock,
      ua: init.headers['User-Agent'],
      body: init.body,
      service: init.service,
    });
    const queue = responses[url];
    const next = queue?.shift();
    if (!next) throw new Error('network down');
    return next;
  };
  const fetcher = createFetcher({
    fetchImpl,
    cache: { read: (k) => store.get(k), write: (k, v) => void store.set(k, v) },
    sleep: async (ms) => {
      sleeps.push(ms);
      clock += ms;
    },
    now: () => clock,
    offline: opts.offline ?? false,
    userAgent: 'course-sheet/1 (test)',
    pauseMs: { weather: 1000 },
    retries: 3,
    backoffMs: 100,
  });
  return { fetcher, calls, store, sleeps };
}
const text = (b: Uint8Array): string => new TextDecoder().decode(b);

describe('cache key', () => {
  it('is stable and depends on service, identity and body', () => {
    expect(cacheKey('a', 'u', '')).toBe(cacheKey('a', 'u', ''));
    expect(cacheKey('a', 'u', '')).not.toBe(cacheKey('b', 'u', ''));
    expect(cacheKey('a', 'u', 'x')).not.toBe(cacheKey('a', 'u', 'y'));
    expect(cacheKey('a', 'u', '')).toMatch(/^a-[0-9a-f]{16}\.json$/);
  });
});

describe('fetch with cache', () => {
  it('fetches once, stores the reduced text and serves the second call from cache', async () => {
    const r = rig({ 'https://example.com/a': [ok('{"big":1}')] });
    const reduce = (b: Uint8Array) => `reduced:${text(b)}`;
    const first = await r.fetcher.request({
      service: 'weather',
      url: 'https://example.com/a',
      reduce,
    });
    const second = await r.fetcher.request({
      service: 'weather',
      url: 'https://example.com/a',
      reduce,
    });
    expect(first).toBe('reduced:{"big":1}');
    expect(second).toBe(first);
    expect(r.calls).toHaveLength(1);
    expect(r.calls[0]?.ua).toBe('course-sheet/1 (test)');
    expect(r.calls[0]?.service).toBe('weather');
    expect(r.store.size).toBe(1);
  });

  it('pauses between requests to the same service', async () => {
    const r = rig({ 'https://example.com/a': [ok('1')], 'https://example.com/b': [ok('2')] });
    const reduce = text;
    await r.fetcher.request({ service: 'weather', url: 'https://example.com/a', reduce });
    await r.fetcher.request({ service: 'weather', url: 'https://example.com/b', reduce });
    expect(r.calls[1]!.at - r.calls[0]!.at).toBeGreaterThanOrEqual(1000);
  });

  it('retries with growing backoff, then tries the next mirror', async () => {
    const r = rig({
      'https://example.com/m1': [bad(504), bad(429), bad(504)],
      'https://example.com/m2': [ok('hit')],
    });
    const out = await r.fetcher.request({
      service: 'mirrored',
      url: 'https://example.com/m1',
      mirrors: ['https://example.com/m1', 'https://example.com/m2'],
      body: 'q',
      identity: 'q',
      reduce: text,
    });
    expect(out).toBe('hit');
    expect(r.calls.map((c) => c.url)).toEqual([
      'https://example.com/m1',
      'https://example.com/m1',
      'https://example.com/m1',
      'https://example.com/m2',
    ]);
    expect(r.calls[3]?.body).toBe('q');
    expect(r.sleeps.filter((s) => s === 100 || s === 200)).toEqual([100, 200]);
  });

  it('counts a reducer that throws as a failed attempt', async () => {
    const r = rig({ 'https://example.com/a': [ok('<html>busy</html>'), ok('{"fine":1}')] });
    const out = await r.fetcher.request({
      service: 'overpass',
      url: 'https://example.com/a',
      reduce: (b) => {
        const t = text(b);
        if (t.startsWith('<')) throw new Error('html error page');
        return t;
      },
    });
    expect(out).toBe('{"fine":1}');
  });

  it('gives up with a clear error when every mirror fails', async () => {
    const r = rig({ 'https://example.com/a': [bad(500), bad(500), bad(500)] });
    await expect(
      r.fetcher.request({ service: 'x', url: 'https://example.com/a', reduce: text }),
    ).rejects.toThrow(/x: .*failed/);
  });

  it('offline serves the cache and never touches the network', async () => {
    const online = rig({ 'https://example.com/a': [ok('v')] });
    await online.fetcher.request({ service: 's', url: 'https://example.com/a', reduce: text });
    const off = rig({}, { offline: true });
    for (const [k, v] of online.store) off.store.set(k, v);
    expect(
      await off.fetcher.request({ service: 's', url: 'https://example.com/a', reduce: text }),
    ).toBe('v');
    await expect(
      off.fetcher.request({ service: 's', url: 'https://example.com/other', reduce: text }),
    ).rejects.toThrow(/offline/);
    expect(off.calls).toHaveLength(0);
  });
});

it('serializes concurrent requests, including response reads', async () => {
  let active = 0;
  let peak = 0;
  const fetcher = createFetcher({
    fetchImpl: async () => {
      active++;
      peak = Math.max(peak, active);
      return {
        ...ok('ok'),
        bytes: async () => {
          await Promise.resolve();
          active--;
          return bytes('ok');
        },
      };
    },
    cache: { read: () => undefined, write: () => {} },
    sleep: async () => {},
    now: () => 0,
    offline: false,
    userAgent: 'test',
    pauseMs: {},
    retries: 1,
    backoffMs: 0,
  });
  await Promise.all(['a', 'b'].map((url) => fetcher.request({ service: 'x', url, reduce: text })));
  expect(peak).toBe(1);
});

it('bounds map attempts across mirrors and passes the remaining timeout', async () => {
  let clock = 0;
  const timeouts: number[] = [];
  const writes: string[] = [];
  const fetcher = createFetcher({
    fetchImpl: async (_url, init) => {
      timeouts.push(init.timeoutMs);
      clock += 30_000;
      throw new Error('timeout');
    },
    cache: {
      read: () => undefined,
      write: (_k, v) => {
        writes.push(v);
      },
    },
    sleep: async (ms) => {
      clock += ms;
    },
    now: () => clock,
    offline: false,
    userAgent: 'test',
    pauseMs: {},
    retries: 4,
    backoffMs: 5000,
  });
  await expect(
    fetcher.request({ service: 'overpass', url: 'a', mirrors: ['a', 'b', 'c'], reduce: text }),
  ).rejects.toThrow(/timeout/);
  expect(clock).toBeLessThanOrEqual(120_000);
  expect(timeouts).toEqual([30_000, 30_000, 30_000]);
  expect(writes).toEqual([]);
});

it.each(['HTTP', 'body', 'reducer'])('never caches a failed %s response', async (failure) => {
  const r = rig({
    a: [
      failure === 'HTTP'
        ? bad(503)
        : failure === 'body'
          ? {
              ...ok('partial'),
              bytes: async () => {
                throw new Error('truncated');
              },
            }
          : ok('invalid'),
    ],
  });
  const spec = {
    service: 'overpass',
    url: 'a',
    reduce: (raw: Uint8Array) => {
      if (text(raw) === 'invalid') throw new Error('bad data');
      return text(raw);
    },
  };
  await expect(r.fetcher.request(spec)).rejects.toThrow();
  expect(r.store.size).toBe(0);
});

it('retries map queries across only the supplied hosts and reuses the successful cache', async () => {
  const r = rig({ a: [bad(503)], b: [ok('recovered')] });
  const spec = { service: 'overpass', url: 'a', mirrors: ['a', 'b'], reduce: text };
  expect(await r.fetcher.request(spec)).toBe('recovered');
  expect(await r.fetcher.request(spec)).toBe('recovered');
  expect(r.calls.map((c) => c.url)).toEqual(['a', 'b']);
  expect(r.sleeps).toEqual([100]);
});

it('stops live requests for the course after two failures by one service, but keeps cache usable', async () => {
  let calls = 0;
  const fetcher = createFetcher({
    fetchImpl: async () => {
      calls++;
      return bad(503);
    },
    cache: {
      read: (key) => (key === cacheKey('weather', 'cached', '') ? 'cached' : undefined),
      write: () => {},
    },
    sleep: async () => {},
    now: () => 0,
    offline: false,
    userAgent: 'test',
    pauseMs: {},
    retries: 4,
    backoffMs: 0,
    maxFailuresPerService: 2,
  });
  await expect(fetcher.request({ service: 'overpass', url: 'a', reduce: text })).rejects.toThrow(
    /two|2/,
  );
  await expect(fetcher.request({ service: 'weather', url: 'b', reduce: text })).rejects.toThrow(
    /stopped/,
  );
  expect(await fetcher.request({ service: 'weather', url: 'cached', reduce: text })).toBe('cached');
  expect(calls).toBe(2);
});
