import { expect, it } from 'vitest';
import { createFetcher, type FetcherDeps } from '../courseSheet/fetchCache';
import { buildRoute, checkUrl, elevationRequest, routerRequest } from './build';
import { parseRecipe } from './route';

const recipe = parseRecipe({
  name: 'Test route',
  shape: 'out-and-back',
  waypoints: [
    [37, -122],
    [37.001, -122],
  ],
});
const raw = (v: unknown) => new TextEncoder().encode(JSON.stringify(v));
const router = {
  code: 'Ok',
  routes: [
    {
      geometry: {
        type: 'LineString',
        coordinates: [
          [-122, 37],
          [-122, 37.001],
        ],
      },
    },
  ],
};

it('allows only credential-free HTTPS service hosts', () => {
  expect(() => checkUrl(routerRequest(recipe).url)).not.toThrow();
  for (const u of [
    'http://router.project-osrm.org/a',
    'https://evil.example/a',
    'https://user@router.project-osrm.org/a',
    'https://router.project-osrm.org:444/a',
  ])
    expect(() => checkUrl(u)).toThrow();
});

it('validates router geometry and sends only coordinates and routing options', () => {
  const request = routerRequest(recipe);
  expect(request.url).toContain('/driving/-122,37;-122,37.001?');
  expect(request.url).toContain('continue_straight=true');
  expect(request.url).not.toContain('Test');
  expect(JSON.parse(request.reduce(raw(router)))).toEqual([
    { lat: 37, lon: -122 },
    { lat: 37.001, lon: -122 },
  ]);
  for (const value of [
    { code: 'NoRoute' },
    { ...router, code: 'Error' },
    { code: 'Ok', routes: [{ geometry: { type: 'LineString', coordinates: [[200, 37]] } }] },
  ])
    expect(() => request.reduce(raw(value))).toThrow();
});

it('orders elevations by locationId and rejects errors, missing and duplicate samples and NoData', () => {
  const request = elevationRequest([
    { lat: 37, lon: -122 },
    { lat: 38, lon: -122 },
  ]);
  const samples = [
    { locationId: 1, value: '12.4' },
    { locationId: 0, value: '10' },
  ];
  expect(JSON.parse(request.reduce(raw({ samples })))).toEqual([10, 12.4]);
  expect(new URLSearchParams(request.body).get('geometry')).toContain('[[-122,37],[-122,38]]');
  for (const value of [
    { error: { message: 'busy' } },
    { samples: samples.slice(1) },
    { samples: [samples[0], samples[0]] },
    { samples: [samples[0], { locationId: 0, value: 'NoData' }] },
    { samples: [samples[0], { locationId: 0, value: null }] },
    { samples: [samples[0], { locationId: 0, value: '-999999' }] },
  ])
    expect(() => request.reduce(raw(value))).toThrow();
});

it('retries canned failures without caching them; replays byte-identically offline', async () => {
  const cache = new Map<string, string>();
  const calls: { url: string; at: number }[] = [];
  let now = 0;
  let routerCalls = 0;
  let elevationCalls = 0;
  const deps: FetcherDeps = {
    cache: {
      read: (k) => cache.get(k),
      write: (k, v) => {
        cache.set(k, v);
      },
    },
    sleep: async (ms) => {
      now += ms;
    },
    now: () => now,
    offline: false,
    userAgent: 'course-sheet/1.0 (offline course build script)',
    pauseMs: { router: 1000, elevation: 1000 },
    retries: 3,
    backoffMs: 100,
    fetchImpl: async (url, init) => {
      expect(init.headers).toEqual({ 'User-Agent': deps.userAgent });
      calls.push({ url, at: now });
      if (init.service === 'router') {
        routerCalls++;
        expect(cache.size).toBe(0);
        return {
          ok: routerCalls > 1,
          status: routerCalls > 1 ? 200 : 502,
          bytes: async () => raw(router),
        };
      }
      elevationCalls++;
      expect(cache.size).toBe(1);
      const geometry = JSON.parse(new URLSearchParams(init.body).get('geometry')!);
      return {
        ok: true,
        status: 200,
        bytes: async () =>
          raw(
            elevationCalls === 1
              ? { error: 'busy' }
              : {
                  samples: geometry.points.map((_: unknown, i: number) => ({
                    locationId: i,
                    value: String(10 + i),
                  })),
                },
          ),
      };
    },
  };
  const online = await buildRoute(recipe, createFetcher(deps));
  expect(calls[1]!.at - calls[0]!.at).toBeGreaterThanOrEqual(1000);
  expect(cache.size).toBe(2);
  const offline = createFetcher({
    ...deps,
    offline: true,
    fetchImpl: async () => {
      throw new Error('network forbidden');
    },
  });
  expect(await buildRoute(recipe, offline)).toEqual(online);
  expect(online.points[0]).toEqual(online.points.at(-1));
  expect(online.points.map((p) => p.ele)).toEqual([10, 11, 12, 13, 14, 15, 14, 13, 12, 11, 10]);
  await expect(
    buildRoute(
      parseRecipe({
        name: 'Missing',
        shape: 'point-to-point',
        waypoints: [
          [0, 0],
          [1, 1],
        ],
      }),
      offline,
    ),
  ).rejects.toThrow('offline');
});
