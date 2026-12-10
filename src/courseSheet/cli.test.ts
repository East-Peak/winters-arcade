import { afterEach, expect, it, vi } from 'vitest';
import { sheetResult } from './sheet';
import { cacheKey, createFetcher, type Fetcher, type FetcherDeps } from './fetchCache';

const io = vi.hoisted(() => ({
  writes: new Map<string, string>(),
  input: undefined as unknown,
  build: undefined as undefined | ((input: { fetcher: Fetcher }) => Promise<unknown>),
  fetchDeps: undefined as unknown,
  close: vi.fn(),
  cached: new Map<string, string>(),
}));
vi.mock('node:fs', () => ({
  existsSync: (p: string) => p.endsWith('sheet.json') || io.cached.has(p.split('/').at(-1)!),
  readFileSync: (p: string) =>
    p.endsWith('course.json')
      ? JSON.stringify({ route: { file: 'route.gpx' }, race: {} })
      : p.endsWith('sheet.json')
        ? JSON.stringify({ throughYear: 2024, weather: { unavailable: 'server down' } })
        : (io.cached.get(p.split('/').at(-1)!) ?? '<gpx/>'),
  mkdirSync: vi.fn(),
  readdirSync: () => {
    throw new Error('cache directory does not exist');
  },
  writeFileSync: (p: string, s: string) => io.writes.set(p, s),
}));
vi.mock('vite', () => ({
  createServer: async () => ({
    close: io.close,
    ssrLoadModule: async (path: string) => {
      if (path.endsWith('localMap.ts'))
        return { localMapResponses: () => new Map([['local-water', '[]']]) };
      if (path.endsWith('overpass.ts')) return import('./overpass');
      if (path.endsWith('extractFiles.ts'))
        return {
          readSeedFile: () =>
            new TextEncoder().encode('{"file":"region.osm","timestamp":"2026-12-08T00:00:00Z"}'),
        };
      if (path.endsWith('extract.ts'))
        return {
          createExtractCourse: () => ({}),
          seedLayers: () => [
            {
              layer: 'water',
              file: 'region.osm',
              timestamp: '2026-12-08T00:00:00Z',
              key: 'overpass-test.json',
            },
          ],
        };
      if (path.endsWith('fetchCache.ts'))
        return {
          cacheKey,
          createFetcher: (deps: unknown) => {
            io.fetchDeps = deps;
            return createFetcher(deps as FetcherDeps);
          },
        };
      if (path.endsWith('sheet.ts'))
        return {
          sheetResult,
          raceFromCourse: () => ({}),
          buildSheet: async (input: unknown) => {
            io.input = input;
            if (io.build) return io.build(input as { fetcher: Fetcher });
            return {
              water: { unavailable: 'server\ndown' },
              sea: null,
              roads: [],
              landmarks: { unavailable: 'HTTP 503' },
            };
          },
        };
      if (path.endsWith('sheetHtml.ts')) return { renderSheetHtml: () => '<html/>' };
      return {};
    },
  }),
}));
afterEach(() => {
  vi.restoreAllMocks();
  io.build = undefined;
  io.cached.clear();
  process.exitCode = 0;
});
it.each([false, true])(
  'writes incomplete output and reports once per missing layer; strict=%s',
  async (strict) => {
    vi.resetModules();
    io.writes.clear();
    vi.spyOn(process, 'argv', 'get').mockReturnValue([
      'node',
      'course-sheet.mjs',
      'test-course',
      '--only-missing',
      ...(strict ? ['--strict'] : []),
    ]);
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    // @ts-expect-error The CLI is a JavaScript entry point.
    await import('../../scripts/course-sheet.mjs');
    expect(io.input).toMatchObject({ onlyMissing: true, throughYear: 2024 });
    expect(io.writes.size).toBe(2);
    expect(log.mock.calls.flat().filter((s) => String(s).startsWith('MISSING'))).toEqual([
      'MISSING water: server down',
      'MISSING landmarks: HTTP 503',
    ]);
    expect(process.exitCode ?? 0).toBe(strict ? 3 : 0);
    expect(io.close).toHaveBeenCalled();
  },
);

it('passes the retry timeout to fetch and cancels failed response bodies', async () => {
  vi.resetModules();
  vi.spyOn(process, 'argv', 'get').mockReturnValue(['node', 'course-sheet.mjs', 'test-course']);
  vi.spyOn(console, 'log').mockImplementation(() => {});
  // @ts-expect-error The CLI is a JavaScript entry point.
  await import('../../scripts/course-sheet.mjs');
  const cancel = vi.fn(async () => {});
  const fetch = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue({ ok: false, status: 503, body: { cancel } } as unknown as Response);
  const signal = new AbortController().signal;
  const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(signal);
  const deps = io.fetchDeps as import('./fetchCache').FetcherDeps;
  const result = await deps.fetchImpl('https://overpass-api.de/api/interpreter', {
    headers: { 'User-Agent': deps.userAgent },
    service: 'overpass',
    timeoutMs: 1234,
  });
  expect(timeout).toHaveBeenCalledWith(1234);
  expect(fetch).toHaveBeenCalledWith(
    'https://overpass-api.de/api/interpreter',
    expect.objectContaining({ signal }),
  );
  expect(cancel).toHaveBeenCalledOnce();
  expect(result.status).toBe(503);
  expect(deps.userAgent).toBe('course-sheet/1.0 (offline course build script)');
});

it('accepts --seed before the id and passes extract provenance to the sheet', async () => {
  vi.resetModules();
  vi.spyOn(process, 'argv', 'get').mockReturnValue([
    'node',
    'course-sheet.mjs',
    '--seed',
    '/seed',
    'test-course',
  ]);
  vi.spyOn(console, 'log').mockImplementation(() => {});
  // @ts-expect-error The CLI is a JavaScript entry point.
  await import('../../scripts/course-sheet.mjs');
  expect(io.input).toMatchObject({
    courseId: 'test-course',
    extractSources: [
      {
        layer: 'water',
        file: 'region.osm',
        timestamp: '2026-12-08T00:00:00Z',
        key: 'overpass-test.json',
      },
    ],
  });
});

it('invalidates the same provenance array passed to the sheet when cache contents change', async () => {
  vi.resetModules();
  vi.spyOn(process, 'argv', 'get').mockReturnValue([
    'node',
    'course-sheet.mjs',
    'test-course',
    '--seed',
    '/seed',
  ]);
  vi.spyOn(console, 'log').mockImplementation(() => {});
  // @ts-expect-error The CLI is a JavaScript entry point.
  await import('../../scripts/course-sheet.mjs');
  const input = io.input as { extractSources: unknown[] };
  const deps = io.fetchDeps as import('./fetchCache').FetcherDeps;
  deps.cache.write('overpass-test.json', '[]');
  expect(input.extractSources).toEqual([]);
});

it('map-only recovery restricts network requests and preserves outputs on map failure', async () => {
  vi.resetModules();
  io.writes.clear();
  vi.spyOn(process, 'argv', 'get').mockReturnValue([
    'node',
    'course-sheet.mjs',
    'test-course',
    '--maps-only',
  ]);
  vi.spyOn(console, 'log').mockImplementation(() => {});
  // @ts-expect-error The CLI is a JavaScript entry point.
  await import('../../scripts/course-sheet.mjs');
  expect(io.input).toMatchObject({ onlyMissing: true, throughYear: 2024 });
  expect(io.writes.size).toBe(0);
  expect(process.exitCode).toBe(3);
  const deps = io.fetchDeps as import('./fetchCache').FetcherDeps;
  expect(deps.pauseMs.overpass).toBe(20_000);
  expect(deps.retries).toBe(3);
  expect(deps.backoffMs).toBe(20_000);
  const fetch = vi.spyOn(globalThis, 'fetch');
  for (const [service, url] of [
    ['weather', 'https://archive-api.open-meteo.com/'],
    ['overpass', 'https://example.com/'],
  ]) {
    await expect(
      deps.fetchImpl(url!, {
        service: service!,
        headers: {},
        timeoutMs: 1000,
        body: 'data=query',
      }),
    ).rejects.toThrow(/map-only/);
  }
  expect(fetch).not.toHaveBeenCalled();
});

it('map-only recovery reads cached non-map data without sending a request', async () => {
  vi.resetModules();
  vi.spyOn(process, 'argv', 'get').mockReturnValue([
    'node',
    'course-sheet.mjs',
    'test-course',
    '--maps-only',
  ]);
  vi.spyOn(console, 'log').mockImplementation(() => {});
  // @ts-expect-error The CLI is a JavaScript entry point.
  await import('../../scripts/course-sheet.mjs');
  const fetch = vi.spyOn(globalThis, 'fetch');
  const { fetcher } = io.input as { fetcher: import('./fetchCache').Fetcher };
  const spec = { service: 'weather', url: 'https://archive-api.open-meteo.com/', reduce: () => '' };
  await expect(fetcher.request(spec)).rejects.toThrow('map-only recovery; not cached');
  io.cached.set(cacheKey(spec.service, spec.url, ''), '{"cached":true}');
  await expect(fetcher.request(spec)).resolves.toBe('{"cached":true}');
  expect(fetch).not.toHaveBeenCalled();
  io.cached.clear();
});

it('does not replace a sheet when a cached landmark map response is malformed', async () => {
  vi.resetModules();
  io.writes.clear();
  vi.spyOn(process, 'argv', 'get').mockReturnValue([
    'node',
    'course-sheet.mjs',
    'test-course',
    '--maps-only',
  ]);
  vi.spyOn(console, 'log').mockImplementation(() => {});
  const spec = {
    service: 'overpass',
    url: 'https://overpass-api.de/api/interpreter',
    reduce: () => '',
  };
  io.cached.set(cacheKey(spec.service, spec.url, ''), '<html>busy</html>');
  io.build = async ({ fetcher }) => {
    const deps = io.fetchDeps as FetcherDeps;
    deps.cache.write('overpass-new.json', '[]');
    try {
      JSON.parse(await fetcher.request(spec));
    } catch {
      return {
        water: [],
        sea: null,
        roads: [],
        landmarks: { unavailable: 'invalid map response' },
      };
    }
    throw new Error('expected malformed map response');
  };
  // @ts-expect-error The CLI is a JavaScript entry point.
  await import('../../scripts/course-sheet.mjs');
  expect(io.writes.size).toBe(0);
  expect(process.exitCode).toBe(3);
});

it('writes recovered map data from cache while reporting unavailable non-map data', async () => {
  vi.resetModules();
  io.writes.clear();
  vi.spyOn(process, 'argv', 'get').mockReturnValue([
    'node',
    'course-sheet.mjs',
    'test-course',
    '--maps-only',
  ]);
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  const fetch = vi.spyOn(globalThis, 'fetch');
  const spec = {
    service: 'overpass',
    url: 'https://overpass-api.de/api/interpreter',
    reduce: () => '',
  };
  io.cached.set(cacheKey(spec.service, spec.url, ''), '[]');
  io.build = async ({ fetcher }) => ({
    water: JSON.parse(await fetcher.request(spec)),
    sea: null,
    roads: [],
    landmarks: { unavailable: 'wikidata: map-only recovery; not cached' },
  });
  // @ts-expect-error The CLI is a JavaScript entry point.
  await import('../../scripts/course-sheet.mjs');
  expect(io.writes.size).toBe(2);
  expect(process.exitCode).toBe(0);
  expect(fetch).not.toHaveBeenCalled();
  expect(log.mock.calls.flat()).toContain(
    'MISSING landmarks: wikidata: map-only recovery; not cached',
  );
});

it('local maps imply offline, take precedence over cached maps, and leave non-map misses nonfatal', async () => {
  vi.resetModules();
  io.writes.clear();
  io.cached.set('test-course.osm', '<osm version="0.6"/>');
  vi.spyOn(process, 'argv', 'get').mockReturnValue([
    'node',
    'course-sheet.mjs',
    '--local-map',
    '/maps',
    'test-course',
    '--maps-only',
  ]);
  vi.spyOn(console, 'log').mockImplementation(() => {});
  const fetch = vi.spyOn(globalThis, 'fetch');
  io.build = async ({ fetcher }) => {
    expect((io.fetchDeps as FetcherDeps).offline).toBe(true);
    expect(
      await fetcher.request({
        service: 'overpass',
        identity: 'local-water',
        url: 'unused',
        reduce: () => '',
      }),
    ).toBe('[]');
    await expect(
      fetcher.request({
        service: 'overpass',
        identity: 'landmarks',
        url: 'unused',
        reduce: () => '',
      }),
    ).rejects.toThrow(/offline/);
    return { water: [], sea: null, roads: [], landmarks: { unavailable: 'not cached' } };
  };
  // @ts-expect-error The CLI is a JavaScript entry point.
  await import('../../scripts/course-sheet.mjs');
  expect(io.writes.size).toBe(2);
  expect(process.exitCode).toBe(0);
  expect(fetch).not.toHaveBeenCalled();
});

it.each([undefined, ''])(
  'rejects missing or empty local files before writing outputs: %s',
  async (content) => {
    vi.resetModules();
    io.writes.clear();
    if (content !== undefined) io.cached.set('test-course.osm', content);
    vi.spyOn(process, 'argv', 'get').mockReturnValue([
      'node',
      'course-sheet.mjs',
      'test-course',
      '--local-map',
      '/maps',
    ]);
    // @ts-expect-error The CLI is a JavaScript entry point.
    await expect(import('../../scripts/course-sheet.mjs')).rejects.toThrow(/local map/i);
    expect(io.writes.size).toBe(0);
  },
);

it('does not attribute local map responses to an older seeded extract', async () => {
  vi.resetModules();
  io.cached.set('test-course.osm', '<osm/>');
  const key = cacheKey('overpass', 'local-water', 'data=local-water');
  const sources = [{ key, layer: 'water', file: 'older.pbf', timestamp: '2020-01-01T00:00:00Z' }];
  io.cached.set('extract-sources.json', JSON.stringify(sources));
  vi.spyOn(process, 'argv', 'get').mockReturnValue([
    'node',
    'course-sheet.mjs',
    'test-course',
    '--local-map',
    '/maps',
  ]);
  vi.spyOn(console, 'log').mockImplementation(() => {});
  // @ts-expect-error The CLI is a JavaScript entry point.
  await import('../../scripts/course-sheet.mjs');
  expect(io.input).toMatchObject({ extractSources: [] });
  // Incomplete non-strict output is not an attestation of a complete regenerated sheet.
  expect([...io.writes.keys()].some((p) => p.endsWith('manifest.json'))).toBe(false);
  // The provenance still describes the untouched network cache.
  expect([...io.writes].find(([p]) => p.endsWith('extract-sources.json'))?.[1]).toBe(
    JSON.stringify(sources),
  );
});

it('preserves existing layers by default for local built input and records its fingerprint', async () => {
  vi.resetModules();
  io.writes.clear();
  vi.spyOn(process, 'argv', 'get').mockReturnValue([
    'node',
    'course-sheet.mjs',
    'test-course',
    '--local-built',
    '/built',
  ]);
  vi.spyOn(console, 'log').mockImplementation(() => {});
  // @ts-expect-error The CLI is a JavaScript entry point.
  await import('../../scripts/course-sheet.mjs');
  expect(io.input).toMatchObject({
    onlyMissing: true,
    localBuiltSource: expect.stringMatching(/^test-course\.osm; SHA-256 [a-f0-9]{64}$/),
  });
  expect(io.fetchDeps).toMatchObject({ offline: true });
});
