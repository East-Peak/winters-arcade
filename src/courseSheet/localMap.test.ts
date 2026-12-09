import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { localMapLayers, mapBounds, parseLocalMap } from './localMap';
import { createExtractCourse } from './extract';
import { parseReduced, reduceOverpass } from './overpass';
import { buildWater } from './water';
import { buildRoads } from './roads';
import { makePlane, makeRoute } from './geo';
const xml = readFileSync(new URL('./fixtures/local-map.osm', import.meta.url), 'utf8');
const raw = readFileSync(new URL('./fixtures/local-map.overpass.json', import.meta.url));
const gpx =
  '<gpx><trk><trkseg><trkpt lat="38" lon="-122"/><trkpt lat="38" lon="-121.99"/></trkseg></trk></gpx>';
const course = createExtractCourse('fixture', gpx);
it('reduces lake, relation, river and three road classes exactly like Overpass', () => {
  const expected = parseReduced(reduceOverpass(raw));
  const actual = parseReduced(parseLocalMap(xml));
  expect(actual).toEqual(expected);
  const plane = makePlane(38, -122);
  const route = makeRoute([
    { lat: 38, lon: -122 },
    { lat: 38, lon: -121.99 },
  ]);
  expect(buildWater(route, plane, actual)).toEqual(buildWater(route, plane, expected));
  expect(buildRoads(route, plane, actual)).toEqual(buildRoads(route, plane, expected));
});
it('uses shared selectors and corridor distances, retaining complete selected geometry', () => {
  const layers = localMapLayers(xml, course);
  expect(parseReduced(layers.water!).map((e) => e.id)).toEqual([10, 12, 20]);
  expect(parseReduced(layers.roads!).map((e) => e.id)).toEqual([13]);
  expect(parseReduced(layers.sea!)).toEqual([]);
});
it.each([
  '',
  '   ',
  '<html>error</html>',
  '<osm version="0.6">',
  '<osm><way id="1"><nd ref="99"/><tag k="highway" v="primary"/></way></osm>',
])('rejects empty, malformed or incomplete input: %s', (s) => {
  expect(() => parseLocalMap(s)).toThrow(/local map/i);
});
it('encloses all shared map corridors including the 5 km coastline radius', () => {
  const [west, south, east, north] = mapBounds(course);
  expect(west).toBeLessThan(-122.05);
  expect(east).toBeGreaterThan(-121.94);
  expect(south).toBeLessThan(37.955);
  expect(north).toBeGreaterThan(38.045);
});

it('filters at source precision before the shared five-decimal reduction', () => {
  // 29.99 m north: inside roadsQuery even though five-decimal rounding moves it outside.
  const lat = ((29.99 / 6371000) * 180) / Math.PI;
  const input = `<osm><node id="1" lat="${lat}" lon="0"/><node id="2" lat="${lat}" lon="0.001"/><way id="1"><nd ref="1"/><nd ref="2"/><tag k="highway" v="primary"/></way></osm>`;
  const c = createExtractCourse(
    'precision',
    '<gpx><trk><trkpt lat="0" lon="0"/><trkpt lat="0" lon="0.001"/></trk></gpx>',
  );
  expect(parseReduced(localMapLayers(input, c).roads!).map((e) => e.id)).toEqual([1]);
});

it('accepts water relations with node and nested relation members without inventing polygon members', () => {
  const input = xml.replace(
    '<relation id="20">',
    '<relation id="21"><member type="way" ref="11" role="outer"/></relation><relation id="20"><member type="node" ref="1" role="label"/><member type="relation" ref="21" role="subarea"/>',
  );
  expect(parseLocalMap(input)).toEqual(parseLocalMap(xml));
});

it('accepts quoted XML attributes containing greater-than signs and numeric entities', () => {
  expect(
    parseReduced(parseLocalMap(xml.replace('Lake &amp; Pond', 'Lake > Pond &#38; Bay')))[0]!.tags[
      'name'
    ],
  ).toBe('Lake > Pond & Bay');
});

it('builds a real offline sheet and preserves complete prior non-map layers during recovery', async () => {
  const { buildSheet } = await import('./sheet');
  const { localMapResponses } = await import('./localMap');
  const responses = localMapResponses(xml, course);
  const input = {
    courseId: 'fixture',
    gpx,
    race: {
      date: '04-18',
      hours: [8, 12] as const,
      afternoon: [13, 18] as const,
      zone: 'America/Los_Angeles',
    },
    throughYear: 2025,
    previous: undefined,
    fetcher: {
      request: async (spec: { identity?: string }) => {
        const local = responses.get(spec.identity ?? '');
        if (local !== undefined) return local;
        throw new Error('offline and not cached');
      },
    },
  };
  const first = await buildSheet(input);
  expect(Array.isArray(first.water)).toBe(true);
  expect(first.roads).toEqual(
    expect.arrayContaining([expect.objectContaining({ highway: 'primary', matched: true })]),
  );
  const previous = {
    ...first,
    water: { unavailable: 'at capacity' },
    trees: { source: 'existing canopy', method: 'existing method' },
    byHand: { ...first.byHand, notes: ['keep me'] },
  };
  const recovered = await buildSheet({ ...input, previous, onlyMissing: true });
  expect(recovered.water).toEqual(first.water);
  expect(recovered.trees).toBe(previous.trees);
  expect(recovered.roads).toBe(previous.roads);
  expect(recovered.byHand).toEqual(previous.byHand);
  expect(recovered.points).toEqual(previous.points);
  expect(recovered.weather).toEqual({ unavailable: 'offline and not cached' });
});
