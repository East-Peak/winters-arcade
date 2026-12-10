import { describe, expect, it } from 'vitest';
import { createFetcher, type Fetcher, type RequestSpec } from './fetchCache';
import { aerialStretches, buildSheet, naipUrl, preserveByHand, raceFromCourse } from './sheet';

describe('what stays when the sheet is rebuilt', () => {
  it('starts with empty places for what a person writes', () => {
    expect(preserveByHand(undefined)).toEqual({
      start: null,
      finish: null,
      climbs: [],
      notes: [],
      easterEggs: [],
    });
  });
  it('keeps everything already written, including keys of its own', () => {
    const before = {
      start: 'Outside the test hall',
      climbs: [{ name: 'Test Hill' }],
      notes: ['gravel at the corner'],
      extra: { a: 1 },
    };
    const kept = preserveByHand({ byHand: before, weather: 'old' });
    expect(kept).toMatchObject(before);
    expect(kept.finish).toBeNull();
    expect(kept.easterEggs).toEqual([]);
  });
  it('ignores a byHand that is not an object', () => {
    expect(preserveByHand({ byHand: 'oops' }).climbs).toEqual([]);
  });
});

describe('the race settings in the course file', () => {
  it('reads date and hours, with Pacific time and a 13:00 to 18:00 afternoon as defaults', () => {
    expect(raceFromCourse({ race: { date: '04-17', hours: [8, 13] } }, undefined)).toEqual({
      date: '04-17',
      hours: [8, 13],
      afternoon: [13, 18],
      zone: 'America/Los_Angeles',
    });
  });
  it('lets the command line override the date', () => {
    expect(raceFromCourse({ race: { date: '04-17', hours: [8, 13] } }, '08-22').date).toBe('08-22');
  });
  it('refuses a missing or malformed date', () => {
    expect(() => raceFromCourse({}, undefined)).toThrow(/date/);
    expect(() => raceFromCourse({ race: { date: '4/17', hours: [8, 13] } }, undefined)).toThrow(
      /date/,
    );
    expect(() => raceFromCourse({ race: { date: '04-17', hours: [13, 8] } }, undefined)).toThrow(
      /hours/,
    );
  });
});

describe('aerial links', () => {
  it('asks the National Map for a picture of a box', () => {
    const u = new URL(naipUrl({ west: 20, east: 20.02, south: 10, north: 10.01 }));
    expect(u.hostname).toBe('imagery.nationalmap.gov');
    expect(u.pathname).toContain('USGSNAIPImagery/ImageServer/exportImage');
    expect(u.searchParams.get('bbox')).toBe('20.00000,10.00000,20.02000,10.01000');
    expect(u.searchParams.get('f')).toBe('image');
    expect(u.searchParams.get('size')).toMatch(/^\d+,\d+$/);
  });
  it('covers the route in 2 km stretches', () => {
    const route = {
      pts: [
        { lat: 10, lon: 20 },
        { lat: 10, lon: 20.05 },
      ],
    };
    const rows = aerialStretches(route.pts, 2000);
    expect(rows.map((r) => [r.fromM, r.toM])).toEqual([
      [0, 2000],
      [2000, 4000],
      [4000, 5475],
    ]);
    expect(rows[0]?.url).toContain('exportImage');
  });
});

// A stand-in for the network: answers each service with canned, already reduced text.
function stub(): { fetcher: Fetcher; asked: RequestSpec[] } {
  const asked: RequestSpec[] = [];
  /** Nine days of GMT hours from the request's start_date, as the archive answers. */
  const hourly = (startDate: string) => {
    const n = 9 * 24;
    const t0 = Date.parse(`${startDate}T00:00:00Z`);
    return {
      time: Array.from({ length: n }, (_, h) =>
        new Date(t0 + h * 3600000).toISOString().slice(0, 16),
      ),
      temperature_2m: Array.from({ length: n }, (_, h) => 40 + (h % 24)),
      precipitation: Array.from({ length: n }, () => 0),
      wind_speed_10m: Array.from({ length: n }, () => 6),
      wind_direction_10m: Array.from({ length: n }, () => 270),
      wind_gusts_10m: Array.from({ length: n }, () => 12),
    };
  };
  const fetcher: Fetcher = {
    async request(spec) {
      asked.push(spec);
      if (spec.service === 'weather') {
        return JSON.stringify(hourly(new URL(spec.url).searchParams.get('start_date') as string));
      }
      if (spec.service === 'mrlc') {
        // two points per stretch, 20 sites each: first half left, second half right
        const sites = Array.from({ length: 20 }, (_, i) => (i < 10 ? 50 : 10));
        return JSON.stringify(Array.from({ length: 12 }, () => sites));
      }
      if (spec.service === 'overpass') {
        return JSON.stringify([
          {
            type: 'node',
            id: 1,
            tags: { amenity: 'school', name: 'Test School' },
            pos: [10.0004, 20.02],
          },
          {
            type: 'way',
            id: 2,
            tags: { name: 'Test Road', highway: 'secondary' },
            geom: [
              [10.00003, 19.99],
              [10.00003, 20.06],
            ],
          },
        ]);
      }
      if (spec.service === 'wikidata') return '[]';
      if (spec.service === 'commons') return spec.url.includes('prop=imageinfo') ? '{}' : '[]';
      throw new Error(`unexpected ${spec.service}`);
    },
  };
  return { fetcher, asked };
}

const GPX = `<gpx><trk><name>Test</name><trkseg>
  <trkpt lat="10" lon="20"/><trkpt lat="10" lon="20.03"/><trkpt lat="10" lon="20.05"/>
</trkseg></trk></gpx>`;

describe('which track is the course', () => {
  const two = `<gpx><trk><name>Rollout</name><trkseg><trkpt lat="10" lon="20"/><trkpt lat="10" lon="20.01"/></trkseg></trk>
<trk><name>One lap</name><trkseg><trkpt lat="10" lon="20"/><trkpt lat="10" lon="20.05"/></trkseg></trk></gpx>`;
  const base = {
    courseId: 'x',
    race: {
      date: '04-17',
      hours: [8, 13] as [number, number],
      afternoon: [13, 18] as [number, number],
      zone: 'UTC',
    },
    throughYear: 2025,
    previous: undefined,
  };
  const quiet: Fetcher = {
    request: async () => {
      throw new Error('quiet');
    },
  };
  it('uses the track the course file names', async () => {
    const lap = await buildSheet({ ...base, gpx: two, fetcher: quiet, track: 'One lap' });
    expect(lap.route.lengthM).toBeGreaterThan(5000);
    const rollout = await buildSheet({ ...base, gpx: two, fetcher: quiet, track: 'Rollout' });
    expect(rollout.route.lengthM).toBeLessThan(1200);
  });
  it('fails clearly when the named track is missing', async () => {
    await expect(buildSheet({ ...base, gpx: two, fetcher: quiet, track: 'Nope' })).rejects.toThrow(
      /Nope/,
    );
  });
});

describe('the whole sheet', () => {
  const race = {
    date: '04-17',
    hours: [8, 13] as [number, number],
    afternoon: [13, 18] as [number, number],
    zone: 'America/Los_Angeles',
  };
  it('carries the display name, or null', async () => {
    const { fetcher } = stub();
    const named = await buildSheet({
      courseId: 'x',
      displayName: 'Test Race',
      gpx: GPX,
      race,
      throughYear: 2025,
      fetcher,
      previous: undefined,
    });
    expect(named.name).toBe('Test Race');
    const bare = await buildSheet({
      courseId: 'x',
      gpx: GPX,
      race,
      throughYear: 2025,
      fetcher,
      previous: undefined,
    });
    expect(bare.name).toBeNull();
  });
  it('assembles every part and keeps what a person wrote', async () => {
    const { fetcher, asked } = stub();
    const sheet = await buildSheet({
      courseId: 'test-course',
      gpx: GPX,
      race,
      throughYear: 2025,
      fetcher,
      previous: { byHand: { notes: ['keep me'] } },
    });
    expect(sheet.course).toBe('test-course');
    expect(sheet.route.lengthM).toBeGreaterThan(5000);
    expect(sheet.points.length).toBe(12);
    expect(sheet.points[0]?.wind).toMatchObject({ race: { type: 'tailwind' } });
    expect(sheet.points[0]?.trees).toMatchObject({
      left: { canopyPct: 50, density: 'wooded' },
      right: { canopyPct: 10, density: 'sparse' },
    });
    expect(sheet.weather).toMatchObject({ days: 70 });
    expect(JSON.stringify(sheet.weather)).not.toContain('raceHours');
    expect(sheet.roads).toBeInstanceOf(Array);
    expect(sheet.landmarks).toMatchObject({ top: [{ name: 'Test School' }] });
    expect(sheet.aerial.length).toBe(3);
    expect(sheet.byHand.notes).toEqual(['keep me']);
    expect(sheet.credits.map((c) => c.source)).toEqual(
      expect.arrayContaining(['Open-Meteo', 'NLCD', 'NAIP', 'OpenStreetMap', 'Wikidata']),
    );
    // one request at a time is the fetcher's job; here, ten years of weather were asked for
    expect(asked.filter((a) => a.service === 'weather')).toHaveLength(10);
  });
  it('keeps the landmarks when only the photo reference service fails', async () => {
    const { fetcher } = stub();
    const noPhotos: Fetcher = {
      async request(spec) {
        if (spec.service === 'commons')
          throw new Error('commons: all attempts failed (last: HTTP 429)');
        return fetcher.request(spec);
      },
    };
    const sheet = await buildSheet({
      courseId: 'x',
      gpx: GPX,
      race,
      throughYear: 2025,
      fetcher: noPhotos,
      previous: undefined,
    });
    expect(sheet.landmarks).toMatchObject({
      top: [{ name: 'Test School' }],
      photosUnavailable: 'commons: all attempts failed (last: HTTP 429)',
    });
  });
  it('notes a part that failed and builds the rest', async () => {
    const { fetcher } = stub();
    const broken: Fetcher = {
      async request(spec) {
        if (spec.service === 'weather') throw new Error('weather: all attempts failed');
        return fetcher.request(spec);
      },
    };
    const sheet = await buildSheet({
      courseId: 'x',
      gpx: GPX,
      race,
      throughYear: 2025,
      fetcher: broken,
      previous: undefined,
    });
    expect(sheet.weather).toEqual({ unavailable: 'weather: all attempts failed' });
    expect(sheet.throughYear).toBe(2025);
    expect(sheet.points[0]?.wind).toBeUndefined();
    expect(sheet.points[0]?.trees).toBeDefined();
  });
  describe('the sea', () => {
    const build = (fetcher: Fetcher) =>
      buildSheet({
        courseId: 'x',
        gpx: GPX,
        race,
        throughYear: 2025,
        fetcher,
        previous: undefined,
      });
    const isSea = (spec: RequestSpec): boolean => (spec.identity ?? '').includes('around:5000');
    it('is null, with no per-point field, when there is no coastline', async () => {
      const sheet = await build(stub().fetcher);
      expect(sheet.sea).toBeNull();
      expect(sheet.points[0]).not.toHaveProperty('seaM');
    });
    it('reports the shore and a distance at each point', async () => {
      const { fetcher } = stub();
      const shore: Fetcher = {
        async request(spec) {
          if (isSea(spec)) {
            return JSON.stringify([
              {
                type: 'way',
                id: 9,
                tags: { natural: 'coastline' },
                geom: [
                  [9.99, 19.9],
                  [9.99, 20.2],
                ],
              },
            ]);
          }
          return fetcher.request(spec);
        },
      };
      const sheet = await build(shore);
      expect(sheet.sea).toMatchObject({ side: 'right' });
      expect(sheet.sea).not.toHaveProperty('unavailable');
      expect(sheet.points.every((p) => typeof p.seaM === 'number')).toBe(true);
      expect(sheet.points[0]?.seaM).toBeGreaterThan(1000);
    });
    it('is unavailable with a reason when only that request fails', async () => {
      const { fetcher } = stub();
      const down: Fetcher = {
        async request(spec) {
          if (isSea(spec)) throw new Error('overpass: all attempts failed');
          return fetcher.request(spec);
        },
      };
      const sheet = await build(down);
      expect(sheet.sea).toEqual({ unavailable: 'overpass: all attempts failed' });
      expect(sheet.points[0]).not.toHaveProperty('seaM');
      expect(sheet.water).toBeInstanceOf(Array);
    });
  });
});

describe('missing-layer recovery', () => {
  const base = {
    courseId: 'x',
    gpx: GPX,
    race: {
      date: '04-17',
      hours: [8, 13] as [number, number],
      afternoon: [13, 18] as [number, number],
      zone: 'UTC',
    },
    throughYear: 2025,
    previous: undefined,
  };
  it('retains complete layers and point data and fetches only the failed layer', async () => {
    const previous = await buildSheet({ ...base, fetcher: stub().fetcher });
    const broken = { ...previous, water: { unavailable: 'server down' } };
    const next = stub();
    const sheet = await buildSheet({
      ...base,
      previous: broken,
      onlyMissing: true,
      fetcher: next.fetcher,
    });
    expect(next.asked).toHaveLength(1);
    expect(next.asked[0]?.service).toBe('overpass');
    expect(sheet).toEqual(previous);
    await expect(
      buildSheet({
        ...base,
        previous: sheet,
        throughYear: 2026,
        onlyMissing: true,
        fetcher: next.fetcher,
      }),
    ).rejects.toThrow(/year/);
    const quiet = stub();
    await buildSheet({ ...base, previous: sheet, onlyMissing: true, fetcher: quiet.fetcher });
    expect(quiet.asked).toEqual([]);
  });
  it('requires a previous sheet before recovery', async () => {
    await expect(
      buildSheet({ ...base, onlyMissing: true, fetcher: stub().fetcher }),
    ).rejects.toThrow(/previous sheet/);
  });
});

it('recovers a partially cached map layer without fetching its successful queries again', async () => {
  const store = new Map<string, string>();
  const calls: string[] = [];
  let down = true;
  let clock = 0;
  const maps = createFetcher({
    fetchImpl: async (_url, init) => {
      calls.push(init.body!);
      if (down && calls.length >= 5) throw new Error('server down');
      return {
        ok: true,
        status: 200,
        bytes: async () => new TextEncoder().encode('{"elements":[]}'),
      };
    },
    cache: {
      read: (key) => store.get(key),
      write: (key, value) => {
        store.set(key, value);
      },
    },
    sleep: async (ms) => {
      clock += ms;
    },
    now: () => clock,
    offline: false,
    userAgent: 'test',
    pauseMs: {},
    retries: 1,
    backoffMs: 100,
  });
  const other = stub().fetcher;
  const input = {
    courseId: 'x',
    gpx: GPX,
    race: {
      date: '04-17',
      hours: [8, 13] as [number, number],
      afternoon: [13, 18] as [number, number],
      zone: 'UTC',
    },
    throughYear: 2025,
    fetcher: {
      request: (spec: RequestSpec) => (spec.service === 'overpass' ? maps : other).request(spec),
    },
    previous: undefined,
  };
  const previous = await buildSheet(input);
  expect(previous.landmarks).toMatchObject({ unavailable: expect.stringContaining('server down') });
  expect(store.size).toBe(4);
  const cachedQueries = calls.slice(0, 4);
  calls.length = 0;
  down = false;
  const recovered = await buildSheet({ ...input, previous, onlyMissing: true });
  expect(recovered.landmarks).not.toHaveProperty('unavailable');
  expect(calls).toHaveLength(2);
  expect(calls.some((query) => cachedQueries.includes(query))).toBe(false);
  expect(store.size).toBe(6);
});

it('uses assumed windows for both sun and wind and serializes their provenance', async () => {
  for (const lighting of [undefined, 'twilight']) {
    const { fetcher } = stub();
    const race = raceFromCourse(
      { id: 'cats-hill-classic', race: { hours: 'unknown' }, lighting },
      undefined,
    );
    const sheet = await buildSheet({
      courseId: 'cats-hill-classic',
      gpx: GPX.replaceAll('lat="10"', 'lat="38"').replaceAll('lon="20', 'lon="-122'),
      race,
      throughYear: 2026,
      fetcher,
      previous: undefined,
    });
    expect(sheet.weather).not.toHaveProperty('unavailable');
    if ('unavailable' in sheet.weather) throw new Error(sheet.weather.unavailable);
    expect(sheet.weather.windows.race.hours).toEqual(sheet.race.hours);
    expect(sheet.sun.atStart.hour).toBe(sheet.race.hours[0]);
    expect(JSON.parse(JSON.stringify(sheet))).toMatchObject({
      hoursAssumed: true,
      race: { hoursAssumed: true, dateSource: 'calendar' },
    });
  }
});

it('can recover legacy sheets when only calendar provenance was added', async () => {
  const { fetcher } = stub();
  const race = {
    date: '03-20',
    hours: [8, 14] as [number, number],
    afternoon: [13, 18] as [number, number],
    zone: 'America/Los_Angeles',
  };
  const input = {
    courseId: 'cats-hill-classic',
    gpx: GPX,
    race,
    throughYear: 2026,
    fetcher,
    previous: undefined,
  };
  const previous = await buildSheet(input);
  await expect(
    buildSheet({
      ...input,
      previous,
      onlyMissing: true,
      race: raceFromCourse(
        { id: 'cats-hill-classic', race: { date: '03-20', hours: [8, 14] } },
        undefined,
      ),
    }),
  ).resolves.toMatchObject({ race: { dateSource: 'calendar' } });
});

it('includes local built character and preserves it during missing-layer recovery', async () => {
  const input = {
    courseId: 'x',
    gpx: GPX,
    race: raceFromCourse({ race: { date: '04-17', hours: [8, 13] } }, undefined),
    throughYear: 2025,
    previous: undefined,
    fetcher: stub().fetcher,
  };
  const previous = await buildSheet({
    ...input,
    localBuilt: '<osm version="0.6"/>',
    localBuiltSource: 'x.osm; SHA-256 abc',
  });
  expect(previous.character?.source).toContain('x.osm; SHA-256 abc');
  expect(previous.character?.origin).toEqual({ lat: 10, lon: 20 });
  expect(previous.character?.shares.unknown).toBeCloseTo(1);
  const recovered = await buildSheet({ ...input, previous, onlyMissing: true });
  expect(recovered.character).toEqual(previous.character);
});
