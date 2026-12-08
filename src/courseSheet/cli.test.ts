import { afterEach, expect, it, vi } from 'vitest';
import { sheetResult } from './sheet';

const io = vi.hoisted(() => ({
  writes: new Map<string, string>(),
  input: undefined as unknown,
  fetchDeps: undefined as unknown,
  close: vi.fn(),
}));
vi.mock('node:fs', () => ({
  existsSync: (p: string) => p.endsWith('sheet.json'),
  readFileSync: (p: string) =>
    p.endsWith('course.json')
      ? JSON.stringify({ route: { file: 'route.gpx' }, race: {} })
      : p.endsWith('sheet.json')
        ? JSON.stringify({ throughYear: 2024, weather: { unavailable: 'server down' } })
        : '<gpx/>',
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
          createFetcher: (deps: unknown) => {
            io.fetchDeps = deps;
            return {};
          },
        };
      if (path.endsWith('sheet.ts'))
        return {
          sheetResult,
          raceFromCourse: () => ({}),
          buildSheet: async (input: unknown) => {
            io.input = input;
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
