import { expect, it } from 'vitest';
import { buildRequestedRoute } from './routeRequest';
const points = [
  { lat: 0, lon: 0 },
  { lat: 0, lon: 0.001 },
  { lat: 0.001, lon: 0.001 },
  { lat: 0.001, lon: 0 },
];
const xml = `<osm>${points.map((p, i) => `<node id="${i + 1}" lat="${p.lat}" lon="${p.lon}"/>`).join('')}${points.map((_, i) => `<way id="${i + 10}"><nd ref="${i + 1}"/><nd ref="${((i + 1) % 4) + 1}"/><tag k="highway" v="residential"/><tag k="name" v="Road ${i}"/></way>`).join('')}</osm>`;
const request = () => ({
  schema: 1,
  source: { url: 'https://example.org/flyer', date: '2026-12-10' },
  startFinish: points[0],
  direction: 'counterclockwise',
  lapCountHint: 10,
  citedLengthM: 445,
  toleranceFraction: 0.05,
  legs: points.map((_, i) => ({ road: `Road ${i}` })),
});
it('traces ordered named roads from local OSM and reports every mapped segment and junction', () => {
  const r = buildRequestedRoute(request(), xml);
  expect(r.points).toEqual([...points, points[0]]);
  expect(r.lengthM).toBeCloseTo(444.78, 1);
  expect(r.segments.map((s) => s.wayId)).toEqual([10, 11, 12, 13]);
  expect(r.junctions).toHaveLength(4);
});
it('accepts explicit waypoints with road constraints', () => {
  const r = request();
  r.legs = r.legs.map((l, i) => ({ ...l, via: points[(i + 1) % 4] }));
  expect(buildRequestedRoute(r, xml).points).toHaveLength(5);
});
it.each([
  ['source', { source: null }],
  ['length', { citedLengthM: 200 }],
  ['direction', { direction: 'clockwise' }],
  ['allowed', { allowedClasses: ['motorway'] }],
  ['coordinates', { startFinish: { lat: 95, lon: 0 } }],
])('refuses invalid %s evidence', (_, change) => {
  expect(() => buildRequestedRoute({ ...request(), ...change }, xml)).toThrow();
});
it('refuses disconnected roads instead of drawing a diagonal', () => {
  expect(() =>
    buildRequestedRoute(
      request(),
      xml.replace('<nd ref="2"/><nd ref="3"/>', '<nd ref="1"/><nd ref="3"/>'),
    ),
  ).toThrow();
});
it('refuses out-and-back tails and ambiguous waypoint-only routes', () => {
  expect(() =>
    buildRequestedRoute({ ...request(), legs: [{ via: points[1] }, { via: points[0] }] }, xml),
  ).toThrow(/ambiguous|tail/);
});
it('never connects coincident nodes with different OSM identities', () => {
  const broken = xml
    .replace('<way id="10">', '<node id="99" lat="0" lon="0.001"/><way id="10">')
    .replace('<way id="11"><nd ref="2"/>', '<way id="11"><nd ref="99"/>');
  expect(() => buildRequestedRoute(request(), broken)).toThrow();
});
