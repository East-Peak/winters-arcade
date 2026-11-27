import { describe, expect, it } from 'vitest';
import { bearing, movingAverage, projectPoints, wrapAngle } from './geometry';
import profile from '../data/course-profile.json';
import {
  DEFAULT_TRACK_CONFIG,
  buildTrack,
  loadTrack,
  sampleAt,
  sectorAt,
  type CoursePoint,
  type SectorConfig,
  type Track,
  type TrackConfig,
} from './index';

const R = 6_371_000;
const DEG = Math.PI / 180;

/** Walk a synthetic course: segment i (vertex i -> i+1) has bearing/grade from the callbacks. */
function course(
  bearingOf: (i: number) => number,
  gradeOf: (i: number) => number,
  count = 402,
): CoursePoint[] {
  const lat0 = 38.5;
  const lon0 = -121.9;
  let x = 0;
  let n = 0;
  let ele = 100;
  const pts: CoursePoint[] = [];
  for (let i = 0; i < count; i++) {
    pts.push({
      lat: lat0 + n / R / DEG,
      lon: lon0 + x / (R * Math.cos(lat0 * DEG)) / DEG,
      m: i * 100,
      ele,
    });
    const b = bearingOf(i);
    x += 100 * Math.sin(b);
    n += 100 * Math.cos(b);
    ele += 100 * gradeOf(i);
  }
  return pts;
}

const DESCENT_C = (24140 - 22531) / 900;
const sOfRealM = (m: number) => 1100 + (m - 22531) / DESCENT_C;

describe('real-metre alignment of bends and grades', () => {
  it('places a 90 degree left bend at real m 23300 at the matching game s', () => {
    const t = buildTrack(
      course(
        (i) => (i < 233 ? 0 : -Math.PI / 2),
        () => 0,
      ),
    );
    const h0 = t.samples[0]!.heading;
    const k = t.samples.findIndex((s) => s.heading - h0 <= -Math.PI / 4);
    const a = t.samples[k - 1]!;
    const b = t.samples[k]!;
    const f = (-Math.PI / 4 - (a.heading - h0)) / (b.heading - a.heading);
    const sHalf = a.s + f * 5;
    expect(Math.abs(sHalf - sOfRealM(23300))).toBeLessThanOrEqual(5);
    // pins world geometry to heading: a left bend sends the road west (x decreases)
    expect(t.samples[400]!.x).toBeLessThan(-100);
  });

  it('places the centroid of a symmetric grade bump at its real position', () => {
    const bump = (i: number) => Math.max(0, 0.02 * (1 - Math.abs((i + 0.5) * 100 - 23300) / 600));
    const t = buildTrack(course(() => 0, bump));
    let sum = 0;
    let weighted = 0;
    for (const s of t.samples) {
      sum += s.grade;
      weighted += s.grade * s.s;
    }
    expect(Math.abs(weighted / sum - sOfRealM(23300))).toBeLessThanOrEqual(5);
  });
});

describe('world geometry follows heading', () => {
  const check = (t: Track) => {
    for (let i = 1; i < t.samples.length; i++) {
      const a = t.samples[i - 1]!;
      const b = t.samples[i]!;
      const h = (a.heading + b.heading) / 2;
      expect(b.x - a.x).toBeCloseTo(5 * Math.sin(h), 6);
      expect(b.z - a.z).toBeCloseTo(-5 * Math.cos(h), 6);
    }
  };
  it('holds on the slice track', () => check(loadTrack('slice')));
  it('holds on a synthetic bend', () =>
    check(
      buildTrack(
        course(
          (i) => (i < 233 ? 0 : -Math.PI / 2),
          () => 0,
        ),
      ),
    ));
});

describe('start heading', () => {
  it('matches the real smoothed bearing at the feed start', () => {
    const pts = profile.points as CoursePoint[];
    const local = projectPoints(pts);
    const x = movingAverage(
      local.map((p) => p.x),
      5,
    );
    const n = movingAverage(
      local.map((p) => p.n),
      5,
    );
    const k = Math.floor(DEFAULT_TRACK_CONFIG.course.sectors[0]!.realStartM / 100);
    const expected = bearing(x[k]!, n[k]!, x[k + 1]!, n[k + 1]!);
    const t = loadTrack('slice');
    expect(Math.abs(wrapAngle(t.samples[0]!.heading - expected))).toBeLessThan(DEG);
    expect(Math.abs(wrapAngle(t.samples[0]!.heading - 270.6 * DEG))).toBeLessThan(DEG);
  });

  it.each([950, 1000, 1025])(
    'interpolates across north at real m %i without the long way round',
    (start) => {
      const pts = course(
        (i) => (i < 10 ? -10 * DEG : 10 * DEG),
        () => 0,
        40,
      );
      const cfg: TrackConfig = {
        ...DEFAULT_TRACK_CONFIG,
        course: {
          ...DEFAULT_TRACK_CONFIG.course,
          laps: 1,
          pieces: [{ kind: 'finish', id: 'finish', at: 390 }],
          sectors: [
            {
              ...DEFAULT_TRACK_CONFIG.course.sectors[0]!,
              gameEnd: 400,
              realStartM: start,
              realEndM: start + 1000,
            },
          ],
        },
      };
      const t = buildTrack(pts, cfg);
      expect(Math.abs(wrapAngle(t.samples[0]!.heading))).toBeLessThan(10 * DEG);
    },
  );
});

describe('sampleAt', () => {
  it('interpolates off the midpoint with t measured from the lower sample', () => {
    const t = loadTrack('slice');
    const a = t.samples[10]!;
    const b = t.samples[11]!;
    const m = sampleAt(t, 51);
    expect(m.x).toBeCloseTo(a.x + 0.2 * (b.x - a.x), 9);
    expect(m.z).toBeCloseTo(a.z + 0.2 * (b.z - a.z), 9);
    expect(m.heading).toBeCloseTo(a.heading + 0.2 * (b.heading - a.heading), 9);
  });
  it('rejects NaN with a RangeError', () => {
    expect(() => sampleAt(loadTrack('slice'), NaN)).toThrow(RangeError);
    expect(() => sampleAt(loadTrack('slice'), NaN)).toThrow(/finite|NaN/);
  });
});

describe('scales and caps', () => {
  const sector = (over: Partial<SectorConfig>): TrackConfig => ({
    step: 5,
    roadWidth: 7,
    course: {
      ...DEFAULT_TRACK_CONFIG.course,
      laps: 1,
      pieces: [{ kind: 'finish', id: 'finish', at: 390 }],
      sectors: [
        {
          name: 'feed',
          gameStart: 0,
          gameEnd: 400,
          realStartM: 500,
          realEndM: 2500,
          turnScale: 1,
          maxCurvature: 1 / 60,
          gradeScale: 1.5,
          maxGrade: 0.06,
          musicLift: 0,
          ...over,
        },
      ],
    },
  });

  it('applies gradeScale to a constant real grade', () => {
    const t = buildTrack(
      course(
        () => 0,
        () => 0.03,
      ),
      sector({}),
    );
    expect(t.samples[40]!.grade).toBeCloseTo(0.045, 9);
  });
  it('caps grade at maxGrade exactly', () => {
    const t = buildTrack(
      course(
        () => 0,
        () => 0.05,
      ),
      sector({}),
    );
    expect(t.samples[40]!.grade).toBeCloseTo(0.06, 12);
    expect(Math.max(...t.samples.map((s) => Math.abs(s.grade)))).toBeLessThanOrEqual(0.06 + 1e-12);
  });
  it('caps a hairpin at exactly +-maxCurvature', () => {
    const turn = 100 / 150; // radians per 100 m step: a 150 m radius circle
    for (const sign of [1, -1]) {
      const t = buildTrack(
        course(
          (i) => sign * turn * i,
          () => 0,
          60,
        ),
        sector({ realEndM: 4500, gameEnd: 400 }),
      );
      const k = t.samples.map((s) => s.curvature);
      expect(sign * k[40]!).toBeCloseTo(1 / 60, 12);
      expect(Math.max(...k.map(Math.abs))).toBeLessThanOrEqual(1 / 60 + 1e-12);
    }
  });
});

describe('immutability and validation', () => {
  it('does not expose the default config for mutation', () => {
    const t = loadTrack('slice');
    const { course } = DEFAULT_TRACK_CONFIG;
    expect(Object.isFrozen(course)).toBe(true);
    expect(Object.isFrozen(course.sectors[0])).toBe(true);
    expect(Object.isFrozen(course.pieces[0])).toBe(true);
    expect(t.course).toBe(course);
  });
  it('sectorAt is the single lookup used by the builder', () => {
    expect(sectorAt(loadTrack('slice'), 1100).name).toBe('descent');
  });

  const pts = course(
    () => 0,
    () => 0,
  );
  const withSectors = (sectors: SectorConfig[]): TrackConfig => ({
    ...DEFAULT_TRACK_CONFIG,
    course: { ...DEFAULT_TRACK_CONFIG.course, sectors },
  });
  const [f, c, d] = DEFAULT_TRACK_CONFIG.course.sectors as [
    SectorConfig,
    SectorConfig,
    SectorConfig,
  ];
  it('rejects too few points', () => {
    expect(() => buildTrack(pts.slice(0, 1))).toThrow(/at least 2/);
  });
  it('rejects non-increasing real distance', () => {
    expect(() => buildTrack([pts[0]!, pts[0]!])).toThrow(/increasing/);
  });
  it('rejects empty sectors', () => {
    expect(() => buildTrack(pts, withSectors([]))).toThrow(/sector/);
  });
  it('rejects gapped sectors', () => {
    expect(() => buildTrack(pts, withSectors([f, { ...c, gameStart: 310 }, d]))).toThrow(
      /contiguous/,
    );
  });
  it('rejects overlapping sectors', () => {
    expect(() => buildTrack(pts, withSectors([f, { ...c, gameStart: 290 }, d]))).toThrow(
      /contiguous/,
    );
  });
  it('rejects a length that is not a multiple of step', () => {
    expect(() => buildTrack(pts, { ...DEFAULT_TRACK_CONFIG, step: 7 })).toThrow(/multiple of step/);
  });
});
