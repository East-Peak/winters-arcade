import { describe, expect, it } from 'vitest';
import { loadTrack, sampleAt, toWorld } from '../track';
import { RUN_OUT, withRunOut } from './runout';

const track = loadTrack('winters');

describe('where the lap ends and begins', () => {
  it('does not close: the end is about 2 km and 42 m of height from the start, turned 135 degrees', () => {
    const a = toWorld(track, 0, 0);
    const b = toWorld(track, track.length, 0);
    expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeGreaterThan(2000);
    expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeLessThan(2050);
    expect(a.y - b.y).toBeGreaterThan(41);
    expect(a.y - b.y).toBeLessThan(42);
    const turn = ((((b.heading - a.heading) * 180) / Math.PI) % 360) - 360;
    expect(turn).toBeGreaterThan(-136);
    expect(turn).toBeLessThan(-134);
  });
});

describe('the run-out past the line (display only)', () => {
  const shown = withRunOut(track);
  const end = sampleAt(track, track.length);

  it('is a copy of the track 300 m longer, the lap itself untouched', () => {
    expect(RUN_OUT).toBeGreaterThanOrEqual(300);
    expect(shown.length).toBe(track.length + RUN_OUT);
    expect(shown.samples.length).toBe(track.samples.length + RUN_OUT / track.step);
    expect(track.length).toBe(6000);
    expect(shown.samples.slice(0, track.samples.length)).toEqual(track.samples);
  });

  it('carries straight on from the end of the lap: same heading, no turn, the grade it ended on', () => {
    for (const d of [5, 100, 299]) {
      const p = sampleAt(shown, track.length + d);
      expect(p.heading).toBeCloseTo(end.heading, 9);
      expect(p.curvature).toBe(0);
      const ahead = { x: Math.sin(end.heading) * d, z: -Math.cos(end.heading) * d };
      expect(p.x - end.x).toBeCloseTo(ahead.x, 6);
      expect(p.z - end.z).toBeCloseTo(ahead.z, 6);
      expect(p.y - end.y).toBeCloseTo(end.grade * d, 6);
    }
  });

  it('joins the lap with no step in position at the end', () => {
    const a = sampleAt(shown, track.length - 0.01);
    const b = sampleAt(shown, track.length + 0.01);
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(0.1);
    expect(Math.abs(a.y - b.y)).toBeLessThan(0.1);
  });
});
