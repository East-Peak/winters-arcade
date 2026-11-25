import { describe, expect, it } from 'vitest';
import { bearing, movingAverage, projectPoints, wrapAngle } from './geometry';

describe('projectPoints', () => {
  it('maps two points ~100 m apart to ~100 m apart', () => {
    // 0.0009 deg of latitude is ~100.06 m.
    const p = projectPoints([
      { lat: 38.5, lon: -121.97 },
      { lat: 38.5009, lon: -121.97 },
    ]);
    const [a, b] = p as [(typeof p)[0], (typeof p)[0]];
    const d = Math.hypot(b.x - a.x, b.n - a.n);
    expect(d).toBeGreaterThan(98);
    expect(d).toBeLessThan(102);
    expect(b.n).toBeGreaterThan(a.n); // north is +n
  });

  it('scales east-west by cos(latitude)', () => {
    const p = projectPoints([
      { lat: 60, lon: 0 },
      { lat: 60, lon: 0.001 },
    ]);
    const [a, b] = p as [(typeof p)[0], (typeof p)[0]];
    // 0.001 deg lon at 60 deg lat ~ 55.6 m
    expect(b.x - a.x).toBeGreaterThan(55);
    expect(b.x - a.x).toBeLessThan(56.2);
  });

  it('maps the centroid to (0,0)', () => {
    const p = projectPoints([
      { lat: 38.0, lon: -121.0 },
      { lat: 38.002, lon: -121.002 },
      { lat: 37.998, lon: -120.998 },
    ]);
    const mx = p.reduce((s, q) => s + q.x, 0) / p.length;
    const mn = p.reduce((s, q) => s + q.n, 0) / p.length;
    expect(mx).toBeCloseTo(0, 6);
    expect(mn).toBeCloseTo(0, 6);
  });
});

describe('movingAverage', () => {
  it('leaves a constant series unchanged', () => {
    expect(movingAverage([3, 3, 3, 3, 3, 3], 5)).toEqual([3, 3, 3, 3, 3, 3]);
  });
  it('shrinks the window at the ends', () => {
    const out = movingAverage([0, 10, 20, 30, 40, 50, 60], 5);
    expect(out[0]).toBeCloseTo(10); // (0+10+20)/3
    expect(out[1]).toBeCloseTo(15); // (0+10+20+30)/4
    expect(out[3]).toBeCloseTo(30); // full window
    expect(out[5]).toBeCloseTo(45); // (30+40+50+60)/4
    expect(out[6]).toBeCloseTo(50); // (40+50+60)/3
  });
  it('preserves length and handles tiny arrays', () => {
    expect(movingAverage([], 5)).toEqual([]);
    expect(movingAverage([7], 5)).toEqual([7]);
  });
});

describe('wrapAngle', () => {
  it('wraps whole turns away', () => {
    expect(wrapAngle(0.3 + 2 * Math.PI)).toBeCloseTo(0.3, 9);
    expect(wrapAngle(0.3 - 4 * Math.PI)).toBeCloseTo(0.3, 9);
    expect(wrapAngle(1.5 * Math.PI)).toBeCloseTo(-0.5 * Math.PI, 9);
  });
  it('handles differences across +-pi', () => {
    const d = wrapAngle(-Math.PI + 0.1 - (Math.PI - 0.1));
    expect(d).toBeCloseTo(0.2, 9);
    expect(wrapAngle(Math.PI - 0.1 - (-Math.PI + 0.1))).toBeCloseTo(-0.2, 9);
  });
  it('maps pi to pi and -pi to pi', () => {
    expect(wrapAngle(Math.PI)).toBeCloseTo(Math.PI, 12);
    expect(wrapAngle(-Math.PI)).toBeCloseTo(Math.PI, 12);
  });
});

describe('bearing', () => {
  it('is 0 north, pi/2 east, pi south, 3pi/2 west', () => {
    expect(bearing(0, 0, 0, 1)).toBeCloseTo(0);
    expect(bearing(0, 0, 1, 0)).toBeCloseTo(Math.PI / 2);
    expect(bearing(0, 0, 0, -1)).toBeCloseTo(Math.PI);
    expect(bearing(0, 0, -1, 0)).toBeCloseTo((3 * Math.PI) / 2);
  });
});
