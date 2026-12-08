import { describe, expect, it } from 'vitest';
import { distanceM, resample } from './resample';

// 0.002 degrees of latitude is 222.4 m of road; height climbs 10 m over it.
const LINE = [
  { lat: 37.0, lon: -122.0, ele: 100 },
  { lat: 37.001, lon: -122.0, ele: 105 },
  { lat: 37.002, lon: -122.0, ele: 110 },
];

describe('distanceM', () => {
  it('is 111.2 m for a thousandth of a degree of latitude', () => {
    expect(distanceM(LINE[0]!, LINE[1]!)).toBeCloseTo(111.195, 2);
  });

  it('shrinks east-west distance by the cosine of the latitude', () => {
    const a = { lat: 60, lon: 0 };
    const b = { lat: 60, lon: 0.001 };
    expect(distanceM(a, b)).toBeCloseTo(111.195 / 2, 1);
  });
});

describe('resample', () => {
  it('lays a point every step from the start, and records the length', () => {
    const road = resample(LINE, 100);
    expect(road.step_m).toBe(100);
    expect(road.length_m).toBe(222);
    expect(road.points.map((p) => p.m)).toEqual([0, 100, 200]);
  });

  it('interpolates position and height between the recorded points', () => {
    const p = resample(LINE, 100).points[1]!;
    expect(p.lat).toBeCloseTo(37.000899, 5);
    expect(p.ele).toBe(104.5);
  });

  it('rounds the way the shipped road file does: six places and a tenth of a metre', () => {
    const p = resample(LINE, 100).points[1]!;
    expect(String(p.lat).split('.')[1]!.length).toBeLessThanOrEqual(6);
    expect(Number.isInteger(p.ele * 10)).toBe(true);
  });

  it('gives the same bytes every time', () => {
    expect(JSON.stringify(resample(LINE, 100))).toBe(JSON.stringify(resample(LINE, 100)));
  });

  it('ignores a repeated point', () => {
    const doubled = [LINE[0]!, LINE[0]!, LINE[1]!, LINE[2]!];
    expect(resample(doubled, 100)).toEqual(resample(LINE, 100));
  });

  it('refuses a route with fewer than two distinct points', () => {
    expect(() => resample([LINE[0]!, LINE[0]!], 100)).toThrow(/two/);
  });
});
