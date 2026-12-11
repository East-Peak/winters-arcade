import { describe, expect, it } from 'vitest';
import { haversineM } from '../courseSheet/geo';
import { rideConfidence, roadsFromMap, snapToRoads } from './lapSnap';

const pt = (x: number, y: number) => ({ lat: y / 111195, lon: x / 111195, ele: 5 });
/** A mapped rectangle road, 300 m by 200 m, as a flat OSM extract. */
const osm = (highway = 'residential', origin = [3, 3]) => {
  const c = [
    [0, 0],
    [300, 0],
    [300, 200],
    [0, 200],
  ].map(([x, y]) => pt(x! + origin[0]!, y! + origin[1]!));
  return `<osm version="0.6">${c.map((p, i) => `<node id="${i + 1}" lat="${p.lat}" lon="${p.lon}"/>`).join('')}<way id="9"><nd ref="1"/><nd ref="2"/><nd ref="3"/><nd ref="4"/><nd ref="1"/><tag k="highway" v="${highway}"/><tag k="name" v="Test Loop"/></way></osm>`;
};
const ride = () =>
  Array.from({ length: 100 }, (_, i) => {
    const s = (i / 100) * 1000;
    const [x, y] =
      s < 300
        ? [s, 0]
        : s < 500
          ? [300, s - 300]
          : s < 800
            ? [300 - (s - 500), 200]
            : [0, 200 - (s - 800)];
    return pt(x! + Math.sin(i) * 1.5, y! + Math.cos(i * 2) * 1.5);
  });

describe('snapToRoads', () => {
  it('moves a noisy ride onto the mapped road and reports how much was snapped', () => {
    const roads = roadsFromMap(osm());
    const snapped = snapToRoads(ride(), roads);
    expect(snapped.snappedFraction).toBe(1);
    expect(snapped.points).toHaveLength(100);
    // every snapped vertex lies on the mapped rectangle (within a decimeter)
    const onRoad = (p: { lat: number; lon: number }) => {
      const x = p.lon * 111195 - 3,
        y = p.lat * 111195 - 3;
      return Math.min(Math.abs(y), Math.abs(y - 200), Math.abs(x), Math.abs(x - 300)) < 0.1;
    };
    expect(snapped.points.every(onRoad)).toBe(true);
    expect(snapped.meanOffsetM).toBeLessThan(5);
    expect(snapped.ways).toEqual([{ id: 9, name: 'Test Loop', highway: 'residential' }]);
  });
  it('leaves vertices alone when no mapped road is within reach, and says so', () => {
    const roads = roadsFromMap(osm('residential', [60, 60]));
    const original = ride().map((p) => ({ ...p, lat: p.lat - 0.004 }));
    const snapped = snapToRoads(original, roads);
    expect(snapped.snappedFraction).toBe(0);
    expect(haversineM(snapped.points[5]!, original[5]!)).toBe(0);
  });
  it('ignores non-road ways such as footpaths, buildings and water', () => {
    expect(roadsFromMap(osm('footway'))).toHaveLength(0);
    expect(roadsFromMap(osm('motorway'))).toHaveLength(0);
  });
  it('keeps a closed loop closed', () => {
    const line = [...ride(), ride()[0]!];
    const snapped = snapToRoads(line, roadsFromMap(osm()));
    expect(snapped.points[0]).toEqual(snapped.points.at(-1));
  });
});

describe('rideConfidence', () => {
  const base = {
    lapLengthsM: Array(8)
      .fill(1000)
      .map((m, i) => m + i),
    closureGapM: 2,
    snappedFraction: 0.97,
  };
  it('is high for many consistent laps snapped to the map', () => {
    expect(rideConfidence(base).level).toBe('high');
  });
  it('is capped at medium when no map was available', () => {
    const r = rideConfidence({ ...base, snappedFraction: undefined });
    expect(r.level).toBe('medium');
    expect(r.reasons.join(' ')).toMatch(/no mapped roads/i);
  });
  it('is low for a single lap, ragged laps, a wide seam or poor snapping', () => {
    expect(rideConfidence({ ...base, lapLengthsM: [1000] }).level).toBe('low');
    expect(rideConfidence({ ...base, lapLengthsM: [900, 1000, 1100, 1000, 1000] }).level).toBe(
      'low',
    );
    expect(rideConfidence({ ...base, closureGapM: 25 }).level).toBe('low');
    expect(rideConfidence({ ...base, snappedFraction: 0.4 }).level).toBe('low');
  });
});
