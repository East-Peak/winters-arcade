import { SLICE_MARKS } from '../test/sliceMarks';
import { describe, expect, it } from 'vitest';
import profile from '../data/course-profile.json';
import {
  DEFAULT_TRACK_CONFIG,
  buildTrack,
  loadSliceTrack,
  sampleAt,
  sectorAt,
  toWorld,
  type Track,
} from './index';

const track = loadSliceTrack();
const DEG = 180 / Math.PI;

function sectorOfSample(t: Track, s: number) {
  return sectorAt(t, s);
}

describe('buildTrack structure', () => {
  it('has 401 samples, 5 m apart, 2000 m long', () => {
    expect(track.samples).toHaveLength(401);
    expect(track.length).toBe(2000);
    expect(track.step).toBe(5);
    expect(track.roadWidth).toBe(7);
    track.samples.forEach((smp, i) => expect(smp.s).toBe(i * 5));
  });

  it('starts at the world origin', () => {
    const first = track.samples[0]!;
    expect(first.x).toBe(0);
    expect(first.z).toBe(0);
  });

  it('keeps consecutive samples ~5 m apart horizontally', () => {
    for (let i = 1; i < track.samples.length; i++) {
      const a = track.samples[i - 1]!;
      const b = track.samples[i]!;
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      expect(d).toBeGreaterThan(4.95);
      expect(d).toBeLessThan(5.05);
    }
  });

  it('is deterministic', () => {
    expect(buildTrack(profile.points)).toEqual(buildTrack(profile.points));
  });

  it('is built from the default config', () => {
    expect(track.course).toEqual(DEFAULT_TRACK_CONFIG.course);
  });
});

describe('limits and continuity', () => {
  it('never exceeds per-sector maxCurvature or maxGrade', () => {
    for (const smp of track.samples) {
      const sec = sectorOfSample(track, smp.s);
      expect(Math.abs(smp.curvature)).toBeLessThanOrEqual(sec.maxCurvature + 1e-12);
      expect(Math.abs(smp.grade)).toBeLessThanOrEqual(sec.maxGrade + 1e-12);
    }
  });

  it('has no step jumps in curvature or grade between adjacent samples', () => {
    for (let i = 1; i < track.samples.length; i++) {
      const a = track.samples[i - 1]!;
      const b = track.samples[i]!;
      expect(Math.abs(b.curvature - a.curvature)).toBeLessThan(0.005);
      expect(Math.abs(b.grade - a.grade)).toBeLessThan(0.035);
    }
  });

  it('is continuous across sector boundaries', () => {
    const diffs = (i: number) => {
      const a = track.samples[i - 1]!;
      const b = track.samples[i]!;
      return [Math.abs(b.curvature - a.curvature), Math.abs(b.grade - a.grade)] as const;
    };
    // Feed -> climb seam is a genuine non-event.
    for (const i of [59, 60, 61]) {
      const [dk, dg] = diffs(i);
      expect(dk).toBeLessThan(0.002);
      expect(dg).toBeLessThan(0.005);
    }
    // Climb -> descent seam is the summit crest: the real road tips from ~14% up to
    // downhill here, so grade legitimately swings fastest (<= ~3% per 5 m after smoothing).
    for (const i of [219, 220, 221]) {
      const [dk, dg] = diffs(i);
      expect(dk).toBeLessThan(0.005);
      expect(dg).toBeLessThan(0.035);
    }
  });
});

describe('landmarks and elevation', () => {
  it('keeps landmark order and exact values', () => {
    const l = SLICE_MARKS;
    expect([l.feedStart, l.feedHandUp, l.feedEnd, l.summit, l.finish]).toEqual([
      0, 150, 300, 1100, 1985,
    ]);
    expect(track.course.sectors.map((s) => s.name)).toEqual(['feed', 'climb', 'descent']);
  });

  it('puts the highest point within 60 m of the summit', () => {
    let best = track.samples[0]!;
    for (const smp of track.samples) if (smp.y > best.y) best = smp;
    expect(Math.abs(best.s - SLICE_MARKS.summit)).toBeLessThanOrEqual(60);
  });

  it('gains on the climb and loses at least 60 m on the descent', () => {
    const y = (s: number) => sampleAt(track, s).y;
    expect(y(1100) - y(300)).toBeGreaterThan(0);
    expect(y(1100) - y(2000)).toBeGreaterThanOrEqual(60);
  });
});

describe('descent sweeps', () => {
  it('contains a sustained left sweep of at least 60 degrees', () => {
    const run = longestRun(-1);
    expect(run.deg).toBeLessThanOrEqual(-60);
  });
  it('is followed by a right sweep', () => {
    const left = longestRun(-1);
    const right = longestRun(1, left.endS);
    expect(right.deg).toBeGreaterThan(30);
  });
});

/** Longest-total-heading contiguous run of same-sign curvature within the descent. */
function longestRun(sign: 1 | -1, fromS = 1100) {
  let best = { startS: 0, endS: 0, deg: 0 };
  let i = 0;
  const smp = track.samples;
  while (i < smp.length) {
    const a = smp[i]!;
    if (a.s < fromS || a.s > 2000 || a.curvature * sign <= 0) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < smp.length && smp[j + 1]!.curvature * sign > 0) j++;
    const deg = (smp[j]!.heading - smp[i]!.heading) * DEG;
    if (Math.abs(deg) > Math.abs(best.deg)) best = { startS: a.s, endS: smp[j]!.s, deg };
    i = j + 1;
  }
  return best;
}

describe('sampleAt', () => {
  it('interpolates linearly between samples', () => {
    const a = track.samples[10]!;
    const b = track.samples[11]!;
    const m = sampleAt(track, 52.5);
    expect(m.x).toBeCloseTo((a.x + b.x) / 2, 9);
    expect(m.y).toBeCloseTo((a.y + b.y) / 2, 9);
    expect(m.heading).toBeCloseTo((a.heading + b.heading) / 2, 9);
    expect(m.s).toBe(52.5);
  });
  it('returns exact samples on the grid and clamps outside', () => {
    expect(sampleAt(track, 100)).toEqual(track.samples[20]);
    expect(sampleAt(track, -50)).toEqual(track.samples[0]);
    expect(sampleAt(track, 9999)).toEqual(track.samples[400]);
  });
  it('interpolates heading across a 2pi seam without a wrap jump', () => {
    const fake: Track = {
      ...track,
      samples: [
        { s: 0, x: 0, y: 0, z: 0, heading: 2 * Math.PI - 0.05, curvature: 0, grade: 0 },
        { s: 5, x: 0, y: 0, z: -5, heading: 2 * Math.PI + 0.05, curvature: 0, grade: 0 },
      ],
      length: 5,
    };
    expect(sampleAt(fake, 2.5).heading).toBeCloseTo(2 * Math.PI, 9);
  });
});

describe('toWorld', () => {
  it('offsets +3 m to the right of the centerline', () => {
    for (const s of [0, 137, 700, 1500]) {
      const c = sampleAt(track, s);
      const w = toWorld(track, s, 3);
      const rx = Math.cos(c.heading);
      const rz = Math.sin(c.heading);
      const dx = w.x - c.x;
      const dz = w.z - c.z;
      expect(dx * rx + dz * rz).toBeCloseTo(3, 9);
      expect(Math.abs(dx * -rz + dz * rx)).toBeLessThan(1e-9); // purely lateral
      expect(w.y).toBeCloseTo(c.y, 9);
      expect(w.heading).toBeCloseTo(c.heading, 9);
    }
  });
  it('right of a north-heading road is east', () => {
    const t: Track = {
      ...track,
      samples: [
        { s: 0, x: 0, y: 0, z: 0, heading: 0, curvature: 0, grade: 0 },
        { s: 5, x: 0, y: 0, z: -5, heading: 0, curvature: 0, grade: 0 },
      ],
      length: 5,
    };
    const w = toWorld(t, 0, 3);
    expect(w.x).toBeCloseTo(3);
    expect(w.z).toBeCloseTo(0);
  });
});

describe('sectorAt', () => {
  it('maps s to sectors, with the end belonging to descent', () => {
    expect(sectorAt(track, 0).name).toBe('feed');
    expect(sectorAt(track, 299).name).toBe('feed');
    expect(sectorAt(track, 300).name).toBe('climb');
    expect(sectorAt(track, 1100).name).toBe('descent');
    expect(sectorAt(track, 2000).name).toBe('descent');
    expect(sectorAt(track, -5).name).toBe('feed');
  });
});
