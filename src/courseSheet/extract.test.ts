import { expect, it } from 'vitest';
import { createFetcher } from './fetchCache';
import { buildSheet } from './sheet';
import { createExtractCourse, seedLayers } from './extract';

const gpx =
  '<gpx><trk><trkseg><trkpt lat="37" lon="-122"/><trkpt lat="37.01" lon="-122"/></trkseg></trk></gpx>';
it('shares rounded query polylines and seeds all six exact live cache keys', async () => {
  const course = createExtractCourse('test-course', gpx);
  expect(course.layers).toHaveLength(6);
  expect(course.route[0]).toEqual([37, -122]);
  const data = new Map<string, string>();
  const cache = {
    read: (k: string) => data.get(k),
    write: (k: string, v: string) => {
      data.set(k, v);
    },
  };
  const sources = seedLayers(
    course,
    () => new TextEncoder().encode('{"elements":[]}'),
    { file: 'region.osm.pbf', timestamp: '2026-12-08T00:00:00Z' },
    cache,
  );
  let overpass = 0;
  const fetcher = createFetcher({
    cache,
    fetchImpl: async (_url, init) => {
      if (init.service === 'overpass') overpass++;
      throw new Error('other services unavailable');
    },
    offline: false,
    now: () => 0,
    sleep: async () => {},
    userAgent: 'test',
    pauseMs: {},
    retries: 1,
    backoffMs: 0,
  });
  const sheet = await buildSheet({
    courseId: 'test-course',
    gpx,
    race: { date: '06-01', hours: [8, 12], afternoon: [13, 18], zone: 'UTC' },
    throughYear: 2025,
    fetcher,
    previous: undefined,
    extractSources: sources,
  });
  expect(overpass).toBe(0);
  expect(sheet.water).toEqual([]);
  expect(
    sheet.credits.some(
      (c) => c.source.includes('region.osm.pbf') && c.usedFor.includes('2026-12-08T00:00:00Z'),
    ),
  ).toBe(true);
  expect(sheet.extractSources).toHaveLength(6);
  expect(sheet.extractSources?.[0]).toMatchObject({
    file: 'region.osm.pbf',
    timestamp: '2026-12-08T00:00:00Z',
    layer: 'water',
  });
});
it('reduces untrusted data, rejects invalid answers, and leaves missing layers alone', () => {
  const course = createExtractCourse('test-course', gpx);
  const writes: string[] = [];
  const cache = {
    write: (_k: string, v: string) => {
      writes.push(v);
    },
  };
  const meta = { file: 'test.osm', timestamp: '2026-12-08T00:00:00Z' };
  seedLayers(
    course,
    (name) =>
      name === 'water'
        ? new TextEncoder().encode(
            '{"elements":[{"type":"node","id":1,"lat":37,"lon":-122,"tags":{"name":"Lake","secret":"discard"}}]}',
          )
        : undefined,
    meta,
    cache,
  );
  expect(writes).toEqual(['[{"type":"node","id":1,"tags":{"name":"Lake"},"pos":[37,-122]}]']);
  expect(() =>
    seedLayers(course, () => new TextEncoder().encode('{"elements":{}}'), meta, cache),
  ).toThrow();
  expect(() => seedLayers(course, () => new Uint8Array(64_000_001), meta, cache)).toThrow(/64/);
  expect(() => createExtractCourse('../escape', gpx)).toThrow();
});

it('drops previous extract provenance when that layer is actually fetched live', async () => {
  const course = createExtractCourse('test-course', gpx);
  const sources = seedLayers(
    course,
    () => new TextEncoder().encode('{"elements":[]}'),
    { file: 'old.osm', timestamp: '2026-12-08T00:00:00Z' },
    { write: () => {} },
  );
  const sheet = await buildSheet({
    courseId: 'test-course',
    gpx,
    race: { date: '06-01', hours: [8, 12], afternoon: [13, 18], zone: 'UTC' },
    throughYear: 2025,
    previous: undefined,
    extractSources: sources,
    fetcher: {
      request: async (spec) => {
        if (spec.service !== 'overpass') throw new Error('unavailable');
        sources.splice(0, sources.length);
        return '[]';
      },
    },
  });
  expect(sheet.extractSources).toBeUndefined();
});

it('requests only the missing seed layer and then reuses its cached answer', async () => {
  const course = createExtractCourse('test-course', gpx);
  const data = new Map<string, string>();
  const cache = {
    read: (key: string) => data.get(key),
    write: (key: string, value: string) => {
      data.set(key, value);
    },
  };
  const sources = seedLayers(
    course,
    (name) => (name === 'roads' ? undefined : new TextEncoder().encode('{"elements":[]}')),
    { file: 'region.osm', timestamp: '2026-12-08T00:00:00Z' },
    cache,
  );
  let requests = 0;
  const fetcher = createFetcher({
    cache,
    fetchImpl: async (_url, init) => {
      if (init.service !== 'overpass') throw new Error('unavailable');
      requests++;
      expect(decodeURIComponent(init.body!)).toContain('around:30,');
      return {
        ok: true,
        status: 200,
        bytes: async () => new TextEncoder().encode('{"elements":[]}'),
      };
    },
    offline: false,
    now: () => 0,
    sleep: async () => {},
    userAgent: 'test',
    pauseMs: {},
    retries: 1,
    backoffMs: 0,
  });
  for (let i = 0; i < 2; i++) {
    const sheet = await buildSheet({
      courseId: 'test-course',
      gpx,
      race: { date: '06-01', hours: [8, 12], afternoon: [13, 18], zone: 'UTC' },
      throughYear: 2025,
      fetcher,
      previous: undefined,
      extractSources: sources,
    });
    expect(sheet.extractSources).toHaveLength(5);
  }
  expect(requests).toBe(1);
});
