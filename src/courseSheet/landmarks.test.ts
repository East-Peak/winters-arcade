import { describe, expect, it } from 'vitest';
import { makePlane, makeRoute } from './geo';
import type { ReducedElement } from './overpass';
import {
  attachPhotos,
  buildLandmarks,
  classify,
  dropNoise,
  mergeDuplicates,
  osmCandidates,
  pickTop,
  reduceWikidata,
  wikipediaUrl,
  kindWord,
  scoreOf,
  wikidataCandidates,
  type Candidate,
  type Ctx,
} from './landmarks';

// An invented road due east along latitude 10; 0.001 degrees is about 110 m.
const route = makeRoute([
  { lat: 10, lon: 20 },
  { lat: 10, lon: 20.1 },
]);
const ctx: Ctx = { route, plane: makePlane(10, 20.05) };

const node = (
  id: number,
  tags: Record<string, string>,
  lat: number,
  lon: number,
): ReducedElement => ({
  type: 'node',
  id,
  tags,
  pos: [lat, lon],
});

const cand = (over: Partial<Candidate>): Candidate => ({
  id: 'osm:node/1',
  name: null,
  kind: 'barn',
  source: 'osm',
  lat: 10,
  lon: 20.05,
  s: 5000,
  exitS: null,
  dist: 50,
  side: 'left',
  weight: 2,
  big: false,
  wikidata: null,
  wikipedia: null,
  description: null,
  also: [],
  ...over,
});

describe('what kind of thing it is', () => {
  it('weights landmarks a rider notices', () => {
    expect(classify({ waterway: 'dam' })).toMatchObject({ kind: 'dam', weight: 5, big: true });
    expect(classify({ man_made: 'water_tower' })).toMatchObject({ kind: 'water_tower', big: true });
    expect(classify({ amenity: 'school' })?.kind).toBe('school');
  });
  it('knows noise by a low weight, and the unclassifiable by null', () => {
    expect(classify({ barrier: 'gate' })?.weight).toBeLessThan(1);
    expect(classify({ surname: 'x' })).toBeNull();
  });
});

describe('OpenStreetMap candidates', () => {
  it('locates a point by distance, side and route distance', () => {
    const [c] = osmCandidates(
      [node(1, { amenity: 'school', name: 'Test School' }, 10.0004, 20.05)],
      ctx,
    );
    expect(c?.name).toBe('Test School');
    expect(c?.side).toBe('left');
    expect(c?.dist).toBeGreaterThan(40);
    expect(c?.dist).toBeLessThan(48);
    expect(c?.s).toBeGreaterThan(5400);
    expect(c?.s).toBeLessThan(5600);
    expect(c?.id).toBe('osm:node/1');
  });
  it('ignores small things beyond 300 m and keeps tall or large ones out to 2 km', () => {
    const small = node(1, { amenity: 'school', name: 'Far School' }, 10.004, 20.05);
    const tall = node(2, { man_made: 'water_tower', name: 'Far Tower' }, 10.01, 20.05);
    expect(osmCandidates([small, tall], ctx).map((c) => c.name)).toEqual(['Far Tower']);
  });
  it('keeps things that sit on the road only when they are on it', () => {
    const near = node(1, { barrier: 'cattle_grid' }, 10.00005, 20.05);
    const off = node(2, { barrier: 'cattle_grid' }, 10.001, 20.05);
    expect(osmCandidates([near, off], ctx).map((c) => c.id)).toEqual(['osm:node/1']);
  });
  it('reports a polygon the road runs through as on the route, with entry and exit', () => {
    const golf: ReducedElement = {
      type: 'way',
      id: 5,
      tags: { leisure: 'golf_course', name: 'Test Golf Club' },
      geom: [
        [9.999, 20.03],
        [9.999, 20.04],
        [10.001, 20.04],
        [10.001, 20.03],
        [9.999, 20.03],
      ],
    };
    const [c] = osmCandidates([golf], ctx);
    expect(c).toMatchObject({ side: 'on route', dist: 0 });
    expect(c?.s).toBeGreaterThan(3200);
    expect(c?.exitS).toBeGreaterThan(4200);
  });
  it('turns a railway crossing the route into a point', () => {
    const rail: ReducedElement = {
      type: 'way',
      id: 6,
      tags: { railway: 'rail' },
      geom: [
        [9.99, 20.02],
        [10.01, 20.02],
      ],
    };
    const [c] = osmCandidates([rail], ctx);
    expect(c?.kind).toBe('railway crossing');
    expect(c?.s).toBeGreaterThan(2100);
    expect(c?.s).toBeLessThan(2300);
  });
  it('drops power lines altogether', () => {
    const line: ReducedElement = {
      type: 'way',
      id: 7,
      tags: { power: 'line' },
      geom: [
        [9.99, 20.02],
        [10.01, 20.02],
      ],
    };
    expect(osmCandidates([line], ctx)).toEqual([]);
  });
});

describe('Wikidata candidates', () => {
  const rows = [
    {
      q: 'Q1',
      label: 'Test Dam',
      desc: 'dam in Exampleshire',
      lat: 10.0005,
      lon: 20.05,
      article: 'https://example.com/wiki/Test_Dam',
    },
    {
      q: 'Q2',
      label: 'Test Rancho',
      desc: 'Mexican land grant',
      lat: 10.0005,
      lon: 20.06,
      article: null,
    },
    { q: 'Q3', label: 'Q3', desc: '', lat: 10.0005, lon: 20.07, article: null },
    {
      q: 'Q4',
      label: 'Test Standoff',
      desc: 'shooting event',
      lat: 10.0005,
      lon: 20.08,
      article: null,
    },
  ];
  it('names the item and links the article; unlabeled items stay unnamed', () => {
    const c = wikidataCandidates(rows, ctx);
    expect(c.find((x) => x.wikidata === 'Q1')).toMatchObject({
      name: 'Test Dam',
      wikipedia: 'https://example.com/wiki/Test_Dam',
    });
    expect(c.find((x) => x.wikidata === 'Q3')?.name).toBeNull();
  });
});

describe('noise', () => {
  it('drops gates, signals, cameras, events, land grants and far peaks', () => {
    const kept = dropNoise([
      cand({ id: 'a', kind: 'gate', weight: 0.8 }),
      cand({ id: 'b', kind: 'traffic signals', weight: 1 }),
      cand({ id: 'c', kind: 'surveillance', weight: 1 }),
      cand({
        id: 'd',
        source: 'wikidata',
        kind: 'wikidata item',
        description: 'Mexican land grant',
        name: 'Rancho X',
      }),
      cand({
        id: 'e',
        source: 'wikidata',
        kind: 'event',
        description: 'shooting event',
        name: 'Event',
      }),
      cand({ id: 'f', kind: 'peak', big: true, weight: 4, dist: 1500, name: 'Far Peak' }),
      cand({ id: 'g', kind: 'peak', big: true, weight: 4, dist: 400, name: 'Near Peak' }),
      cand({ id: 'h', kind: 'barn', name: 'Red Barn' }),
    ]);
    expect(kept.map((c) => c.id)).toEqual(['g', 'h']);
  });
  it('drops unnamed reservoir pieces, and parks and Wikidata-only items out of sight', () => {
    const kept = dropNoise([
      cand({ id: 'a', kind: 'reservoir', name: null, big: true, weight: 5 }),
      cand({ id: 'b', kind: 'park', name: 'Far Park', big: true, weight: 3, dist: 1500 }),
      cand({ id: 'c', kind: 'park', name: 'Near Park', big: true, weight: 3, dist: 900 }),
      cand({ id: 'd', source: 'wikidata', kind: 'valley', name: 'Far Valley', dist: 1300 }),
      cand({ id: 'e', source: 'wikidata', kind: 'valley', name: 'Near Valley', dist: 600 }),
      cand({ id: 'f', kind: 'dam', name: null, big: true, weight: 5, dist: 40 }),
    ]);
    expect(kept.map((c) => c.id)).toEqual(['c', 'e', 'f']);
  });
  it('drops shops and restaurants in a cluster but keeps a lone one', () => {
    const shop = (id: string, s: number): Candidate =>
      cand({ id, kind: 'shop bakery', weight: 1.5, s, name: id });
    const strip = [shop('s1', 1000), shop('s2', 1050), shop('s3', 1100), shop('s4', 1150)];
    const lone = shop('lone', 9000);
    expect(dropNoise([...strip, lone]).map((c) => c.id)).toEqual(['lone']);
  });
});

describe('duplicates', () => {
  it('merges an OpenStreetMap item with the Wikidata item that shares its identifier', () => {
    const merged = mergeDuplicates([
      cand({ id: 'osm:way/1', name: 'Test Dam', kind: 'dam', wikidata: 'Q1' }),
      cand({
        id: 'wikidata:Q1',
        source: 'wikidata',
        name: 'Test Dam',
        kind: 'dam in Exampleshire',
        wikidata: 'Q1',
        wikipedia: 'https://example.com/w',
      }),
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ id: 'osm:way/1', wikipedia: 'https://example.com/w' });
    expect(merged[0]?.also).toEqual(['wikidata:Q1']);
  });
  it('merges by the same name close by', () => {
    const merged = mergeDuplicates([
      cand({ id: 'osm:node/1', name: 'Test School', kind: 'school' }),
      cand({
        id: 'wikidata:Q9',
        source: 'wikidata',
        name: 'test  school',
        kind: 'elementary school',
        s: 5100,
      }),
    ]);
    expect(merged).toHaveLength(1);
  });
  it('merges split pieces of one named reservoir, keeping the closest', () => {
    const merged = mergeDuplicates([
      cand({
        id: 'osm:way/1',
        name: 'Test Reservoir',
        kind: 'reservoir',
        dist: 300,
        s: 1000,
        big: true,
      }),
      cand({
        id: 'osm:way/2',
        name: 'Test Reservoir',
        kind: 'reservoir',
        dist: 60,
        s: 2500,
        big: true,
      }),
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.id).toBe('osm:way/2');
  });
  it('keeps distinct things apart', () => {
    expect(
      mergeDuplicates([
        cand({ id: 'a', name: 'Alpha Barn', s: 1000 }),
        cand({ id: 'b', name: 'Beta Barn', s: 1010 }),
      ]),
    ).toHaveLength(2);
  });
});

describe('score', () => {
  it('ranks a named, linked, close landmark above a bare unnamed one', () => {
    const good = cand({
      name: 'Test Dam',
      kind: 'dam',
      weight: 5,
      big: true,
      wikidata: 'Q1',
      wikipedia: 'x',
      dist: 20,
    });
    const bare = cand({ name: null, weight: 2, dist: 250 });
    expect(scoreOf(good)).toBeGreaterThan(scoreOf(bare) + 5);
  });
  it('gives a nearer one more than a farther one', () => {
    expect(scoreOf(cand({ dist: 10 }))).toBeGreaterThan(scoreOf(cand({ dist: 280 })));
  });
});

describe('the top list', () => {
  it('takes at most three of one kind, at most n, and returns them in route order', () => {
    const many = Array.from({ length: 10 }, (_, i) =>
      cand({ id: `r${i}`, kind: 'reservoir', name: `Res ${i}`, weight: 5, s: 9000 - i * 100 }),
    );
    const others = Array.from({ length: 6 }, (_, i) =>
      cand({ id: `b${i}`, kind: `kind${i}`, name: `B ${i}`, weight: 1, s: 100 * i }),
    );
    const top = pickTop([...many, ...others], 8, 3);
    expect(top).toHaveLength(8);
    expect(top.filter((c) => c.kind === 'reservoir')).toHaveLength(3);
    expect(top.map((c) => c.s)).toEqual([...top.map((c) => c.s)].sort((a, b) => a - b));
    expect(top.every((c) => typeof c.score === 'number' && typeof c.rank === 'number')).toBe(true);
  });
});

describe('photos from Commons, for reference', () => {
  const photo = {
    page: 'https://commons.wikimedia.org/?curid=11',
    license: 'CC BY-SA 4.0',
    lat: 10.0004,
    lon: 20.05,
    free: true,
  };
  it('attaches a photo to a landmark within 60 m and lists the rest', () => {
    const a = cand({ lat: 10.0004, lon: 20.0502 });
    const far = { ...photo, page: 'https://commons.wikimedia.org/?curid=12', lat: 10.003 };
    const r = attachPhotos([a], [photo, far], ctx);
    expect(r.landmarks[0]?.photo).toEqual({ page: photo.page, license: 'CC BY-SA 4.0' });
    expect(r.unattached.map((p) => p.page)).toEqual(['https://commons.wikimedia.org/?curid=12']);
    expect(JSON.stringify(r)).not.toMatch(/author|title/);
  });
  it('leaves out photos without a free license', () => {
    const r = attachPhotos([cand({})], [{ ...photo, free: false }], ctx);
    expect(r.unattached).toEqual([]);
  });
});

describe('Wikidata answers', () => {
  const enc = (o: unknown): Uint8Array => new TextEncoder().encode(JSON.stringify(o));
  it('accepts an empty result and rejects a missing one', () => {
    expect(JSON.parse(reduceWikidata(enc({ results: { bindings: [] } })))).toEqual([]);
    expect(() => reduceWikidata(enc({ error: 'x' }))).toThrow();
    expect(() => reduceWikidata(enc({ results: {} }))).toThrow();
    expect(() => reduceWikidata(new TextEncoder().encode('<html>'))).toThrow();
  });
});

describe('the whole list', () => {
  it('builds a ranked top list from the three sources', () => {
    const osm = [
      node(1, { amenity: 'school', name: 'Test School' }, 10.0004, 20.02),
      node(2, { barrier: 'gate' }, 10.0001, 20.03),
      node(3, { man_made: 'water_tower', name: 'Test Tower', wikidata: 'Q7' }, 10.001, 20.07),
    ];
    const wd = [
      { q: 'Q7', label: 'Test Tower', desc: 'water tower', lat: 10.001, lon: 20.07, article: null },
    ];
    const out = buildLandmarks(ctx, osm, wd, []);
    expect(out.top.map((l) => l.name)).toEqual(['Test School', 'Test Tower']);
    expect(out.candidates).toBe(2);
    expect(out.top[1]?.sources).toEqual(['osm:node/3', 'wikidata:Q7']);
  });
});

describe('Wikipedia tags from OpenStreetMap', () => {
  it('become https links on the language wiki', () => {
    expect(wikipediaUrl('en:San Pablo Dam')).toBe('https://en.wikipedia.org/wiki/San_Pablo_Dam');
    expect(wikipediaUrl('fr:Café #1?')).toBe('https://fr.wikipedia.org/wiki/Caf%C3%A9_%231%3F');
  });
  it('refuse anything that is not a language prefix and a title', () => {
    expect(wikipediaUrl('javascript:alert(1)')).toBeNull();
    expect(wikipediaUrl('//evil.example.com/x:y')).toBeNull();
    expect(wikipediaUrl('EN:Title')).toBeNull();
    expect(wikipediaUrl('Title without language')).toBeNull();
    expect(wikipediaUrl('en:')).toBeNull();
    expect(wikipediaUrl('abcdefghijklmnop:Title')).toBeNull();
  });
});

// An invented U-shaped route: east along latitude 10, north 330 m, then back west along 10.003.
const uRoute = makeRoute([
  { lat: 10, lon: 20 },
  { lat: 10, lon: 20.02 },
  { lat: 10.003, lon: 20.02 },
  { lat: 10.003, lon: 20 },
]);
const uCtx: Ctx = { route: uRoute, plane: makePlane(10.0015, 20.01) };

describe('a place the route passes twice', () => {
  it('is one landmark per pass, each with its own place along, distance and side', () => {
    const school = node(1, { amenity: 'school', name: 'Test School' }, 10.0005, 20.01);
    const out = osmCandidates([school], uCtx);
    expect(out.map((c) => c.id)).toEqual(['osm:node/1#0', 'osm:node/1#1']);
    expect(out[0]!.s).toBeLessThan(1500);
    expect(out[1]!.s).toBeGreaterThan(3000);
    expect(out[0]!.dist).toBeLessThan(out[1]!.dist);
  });
  it('is not merged back into one by sharing a name or an identifier', () => {
    const q = (id: string, s: number): Candidate =>
      cand({ id, name: 'Test School', kind: 'school', wikidata: 'Q5', s });
    expect(mergeDuplicates([q('a', 1000), q('b', 3600)])).toHaveLength(2);
  });
  it('keeps each pass of the whole list as its own row', () => {
    const school = node(1, { amenity: 'school', name: 'Test School' }, 10.0005, 20.01);
    const out = buildLandmarks(uCtx, [school], [], []);
    expect(out.top).toHaveLength(2);
    expect(out.top.map((l) => l.routeM)).toEqual(
      [...out.top.map((l) => l.routeM)].sort((a, b) => a - b),
    );
  });
});

describe('the same feature from two sources', () => {
  it('is one row when the names match once case and punctuation go', () => {
    const merged = mergeDuplicates([
      cand({ id: 'osm:way/1', name: 'Test Dam', kind: 'dam', s: 5000 }),
      cand({
        id: 'wikidata:Q1',
        source: 'wikidata',
        name: 'TEST dam',
        kind: 'dam',
        s: 5600,
        lat: 10.004,
      }),
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.also).toEqual(['wikidata:Q1']);
  });
  it('is one row when one name is the other with extra number words (a dam and its numbered record)', () => {
    const merged = mergeDuplicates([
      cand({ id: 'osm:way/1', name: 'Test 31-015 Dam', kind: 'dam' }),
      cand({ id: 'wikidata:Q1', source: 'wikidata', name: 'Test Dam', kind: 'dam', s: 5400 }),
      cand({
        id: 'wikidata:Q2',
        source: 'wikidata',
        name: 'Test 31-015 Dam',
        kind: 'dam',
        s: 5600,
      }),
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.also.sort()).toEqual(['wikidata:Q1', 'wikidata:Q2']);
  });
  it('keeps a spillway apart from its dam: a longer name of another kind is another feature', () => {
    const merged = mergeDuplicates([
      cand({ id: 'osm:way/1', name: 'Test Reservoir', kind: 'reservoir', big: true }),
      cand({ id: 'osm:way/2', name: 'Test Reservoir Spillway', kind: 'canal' }),
    ]);
    expect(merged).toHaveLength(2);
  });
  it('does not merge same-named things far apart', () => {
    const merged = mergeDuplicates([
      cand({ id: 'a', name: 'Test Church', kind: 'place of worship', s: 1000 }),
      cand({ id: 'b', name: 'Test Church', kind: 'place of worship', s: 9000, lat: 10.05 }),
    ]);
    expect(merged).toHaveLength(2);
  });
  it('merges before filtering, so a far Wikidata point still gives its links to the road-side item', () => {
    const osm = [
      node(3, { man_made: 'water_tower', name: 'Test Tower', wikidata: 'Q7' }, 10.001, 20.07),
    ];
    const wd = [
      {
        q: 'Q7',
        label: 'Test Tower',
        desc: 'water tower',
        lat: 10.014,
        lon: 20.07,
        article: 'https://en.wikipedia.org/wiki/Test_Tower',
      },
    ];
    const out = buildLandmarks(ctx, osm, wd, []);
    expect(out.top).toHaveLength(1);
    expect(out.top[0]?.wikipedia).toBe('https://en.wikipedia.org/wiki/Test_Tower');
  });
});

describe('short kind words from Wikidata descriptions', () => {
  it('reduce a description to the thing it names', () => {
    const cases: [string, string][] = [
      ['dam in Contra Costa County, California, United States of America', 'dam'],
      ['park in California, United States', 'park'],
      ['neighborhood of Richmond, California, United States of America', 'neighborhood'],
      ['lake of the United States of America', 'lake'],
      ['historic house in Orinda, California', 'house'],
      ['high school in California, United States', 'school'],
      ['elementary school in Orinda', 'school'],
      ['mountain range in Contra Costa County, California', 'mountain range'],
      ['bay in Contra Costa County', 'bay'],
      ['observatory in California, US', 'observatory'],
      ['water tower', 'water tower'],
      ['', 'wikidata item'],
    ];
    for (const [desc, kind] of cases) expect(kindWord(desc)).toBe(kind);
  });
  it('gives Wikidata candidates the short kind and keeps the description', () => {
    const [c] = wikidataCandidates(
      [
        {
          q: 'Q1',
          label: 'Test Dam',
          desc: 'dam in Exampleshire, Examplestan',
          lat: 10.0005,
          lon: 20.05,
          article: null,
        },
      ],
      ctx,
    );
    expect(c?.kind).toBe('dam');
    expect(c?.description).toBe('dam in Exampleshire, Examplestan');
  });
  it('lets the per-kind cap count a Wikidata dam and an OpenStreetMap dam as one kind', () => {
    const many = [
      cand({ id: 'a', kind: 'dam', name: 'A', weight: 5 }),
      cand({ id: 'b', kind: kindWord('dam in Somewhere'), name: 'B', weight: 5, s: 6000 }),
      cand({ id: 'c', kind: kindWord('dam in Elsewhere'), name: 'C', weight: 5, s: 7000 }),
      cand({ id: 'd', kind: 'dam', name: 'D', weight: 5, s: 8000 }),
    ];
    expect(pickTop(many, 10, 3).filter((c) => c.kind === 'dam')).toHaveLength(3);
  });
});
