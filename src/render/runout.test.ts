import { describe, expect, it } from 'vitest';
import { loadTrack, sampleAt, toWorld } from '../track';
import { RUN_OUT, withRunOut } from './runout';

const circuit = loadTrack('winters');
/** A road that ends somewhere else than it began: the slice. */
const track = loadTrack('slice');

describe('a circuit', () => {
  it('has no run-out: the road past the end of the lap is the start of the lap', () => {
    expect(withRunOut(circuit)).toBe(circuit);
    const a = toWorld(circuit, 0, 0);
    const b = toWorld(circuit, circuit.length, 0);
    expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeLessThan(1e-6);
    expect(b.y).toBeCloseTo(a.y, 6);
  });
});

describe('the run-out past the line of a road that does not close (display only)', () => {
  const shown = withRunOut(track);
  const end = sampleAt(track, track.length);

  it('is a copy of the track 300 m longer, the lap itself untouched', () => {
    expect(RUN_OUT).toBeGreaterThanOrEqual(300);
    expect(shown.length).toBe(track.length + RUN_OUT);
    expect(shown.samples.length).toBe(track.samples.length + RUN_OUT / track.step);
    expect(track.length).toBe(2000);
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
