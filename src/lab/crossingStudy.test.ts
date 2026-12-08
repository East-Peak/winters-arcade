import { describe, expect, it } from 'vitest';
import { realRoots } from './overrides';
import {
  createCrossingWatcher,
  crossingRows,
  renderCrossingTable,
  rideCrossingJob,
  rideCrossingRace,
  type CrossingResult,
  type StepView,
} from './crossingStudy';

const DT = 0.1;
const watcher = () => createCrossingWatcher({ dt: DT, offenseTime: 0.5, motoRange: 60 });
const quiet: StepView = {
  racing: true,
  over: false,
  clear: true,
  lesson: false,
  motoDistance: 100,
  closeCall: false,
  bust: null,
};
/** `n` steps over the line, then `back` steps clear of it. */
function ride(
  w: ReturnType<typeof watcher>,
  parts: readonly (readonly [number, Partial<StepView>])[],
) {
  for (const [n, view] of parts) for (let i = 0; i < n; i++) w.step({ ...quiet, ...view });
  return w.finish();
}
const over = { over: true, clear: false };

describe('watching the line, one crossing at a time', () => {
  it('does not count a dip shorter than the offense time as a crossing', () => {
    const r = ride(watcher(), [
      [20, {}],
      [3, over],
      [20, {}],
    ]);
    expect(r.crossings).toEqual([]);
    expect(r.brief).toBe(1);
  });

  it('a ref in range busts on sight, and the ref distance is the one at that moment', () => {
    const r = ride(watcher(), [
      [5, { ...over, motoDistance: 30 }],
      [1, { ...over, motoDistance: -25, bust: 'offense' }],
      [9, { ...over, motoDistance: -10 }],
      [20, {}],
    ]);
    expect(r.crossings).toHaveLength(1);
    expect(r.crossings[0]).toMatchObject({ outcome: 'sight', motoDistance: -25 });
    expect(r.crossings[0]?.overSeconds).toBeCloseTo(1.5, 5);
    expect(r.busts).toBe(1);
  });

  it('a ref out of range gives a close call, and a second close call in the window a bust by count', () => {
    const r = ride(watcher(), [
      [5, { ...over, motoDistance: 90 }],
      [1, { ...over, motoDistance: 90, closeCall: true }],
      [5, over],
      [30, {}],
      [6, { ...over, motoDistance: 80 }],
      [1, { ...over, motoDistance: 80, closeCall: true, bust: 'repeat' }],
      [5, over],
      [20, {}],
    ]);
    expect(r.crossings.map((c) => c.outcome)).toEqual(['closeCall', 'count']);
    expect(r.crossings.map((c) => c.motoDistance)).toEqual([90, 80]);
    expect(r.busts).toBe(1);
  });

  it('a close call that turns into a bust when the ref arrives is an upgrade', () => {
    const r = ride(watcher(), [
      [6, { ...over, motoDistance: 90, closeCall: true }],
      [4, { ...over, motoDistance: 50, bust: 'offense' }],
      [20, {}],
    ]);
    expect(r.crossings.map((c) => c.outcome)).toEqual(['upgraded']);
  });

  it('a long excursion that no rule answered (the rider was already held) is a crossing with nothing', () => {
    const r = ride(watcher(), [
      [8, over],
      [20, {}],
    ]);
    expect(r.crossings.map((c) => c.outcome)).toEqual(['nothing']);
    expect(r.crossings[0]?.motoDistance).toBeNull();
  });

  it('a short step back over the line is the same crossing (the detector has not cleared)', () => {
    const r = ride(watcher(), [
      [4, over],
      [2, { over: false, clear: false }],
      [4, { ...over, closeCall: false }],
      [1, { ...over, motoDistance: 20, bust: 'offense' }],
      [20, {}],
    ]);
    expect(r.crossings).toHaveLength(1);
  });

  it('the free lesson is not a crossing, and the rider off the road is not watched', () => {
    const r = ride(watcher(), [
      [8, { ...over, lesson: true, closeCall: true }],
      [20, {}],
      [10, { ...over, racing: false }],
    ]);
    expect(r.crossings).toEqual([]);
    expect(r.raceSeconds).toBeCloseTo(2.8, 5);
  });

  it('counts the share of race time the ref is in range', () => {
    const r = ride(watcher(), [
      [30, { motoDistance: 60 }],
      [10, { motoDistance: -61 }],
      [60, { motoDistance: 20 }],
    ]);
    expect(r.inRangeSeconds / r.raceSeconds).toBeCloseTo(0.9, 5);
  });
});

const result = (over: Partial<CrossingResult> & { style: string }): CrossingResult => ({
  course: 'winters',
  index: 0,
  status: 'finished',
  place: 3,
  busts: 0,
  lineSec: 0,
  crossing: { crossings: [], brief: 0, busts: 0, raceSeconds: 100, inRangeSeconds: 90 },
  ...over,
});
const crossing = (
  outcome: 'sight' | 'closeCall' | 'count' | 'upgraded' | 'nothing',
  d: number,
) => ({
  at: 10,
  overSeconds: 1.5,
  outcome,
  motoDistance: d,
});

describe('the crossing table', () => {
  const results = [
    result({ style: 'honest', place: 2 }),
    result({ style: 'honest', index: 1, place: 4 }),
    result({
      style: 'occasional-crosser',
      place: 6,
      status: 'dq',
      busts: 3,
      crossing: {
        crossings: [crossing('sight', 20), crossing('closeCall', 90), crossing('nothing', 40)],
        brief: 2,
        busts: 3,
        raceSeconds: 100,
        inRangeSeconds: 50,
      },
    }),
    result({ style: 'occasional-crosser', index: 1, place: 1, busts: 0 }),
    result({ style: 'legal-rider', place: 5 }),
    result({ style: 'sly-line-crosser', place: 4 }),
  ];
  const rows = crossingRows(results);
  const row = rows.find((r) => r.style === 'occasional-crosser')!;

  it('has a row per course and style, in the order the styles first appear', () => {
    expect(rows.map((r) => r.style)).toEqual([
      'honest',
      'occasional-crosser',
      'legal-rider',
      'sly-line-crosser',
    ]);
  });

  it('says per crossing how it ended, and per race how it went', () => {
    expect(row).toMatchObject({ races: 2, crossings: 3, briefPerRace: 1 });
    expect(row.crossingsPerRace).toBeCloseTo(1.5, 5);
    expect(row.sightShare).toBeCloseTo(1 / 3, 5);
    expect(row.closeCallShare).toBeCloseTo(1 / 3, 5);
    expect(row.freeShare).toBeCloseTo(1 / 3, 5);
    expect(row.bustsPerRace).toBe(1.5);
    expect(row.dqRate).toBe(0.5);
    expect(row.refDistance).toBeCloseTo(50, 5);
    expect(row.inRangeShare).toBeCloseTo((0.5 + 0.9) / 2, 5);
  });

  it('compares with the honest rider on the same course', () => {
    expect(row.meanPlace).toBe(3.5);
    expect(row.placeVsHonest).toBe(0.5);
    expect(row.winRate).toBe(0.5);
    expect(row.winVsHonest).toBe(0.5);
  });

  it('and with the legal rider, the control for the plain bots', () => {
    const sly = rows.find((r) => r.style === 'sly-line-crosser')!;
    expect(sly.placeVsLegal).toBe(-1);
    expect(sly.winVsLegal).toBe(0);
    expect(rows.find((r) => r.style === 'honest')!.placeVsLegal).toBe(-2);
    expect(crossingRows(results.slice(0, 2))[0]!.placeVsLegal).toBeNull();
  });

  it('prints one table per course with the motoRange in its heading', () => {
    const text = renderCrossingTable('winters', 60, rows);
    expect(text).toContain('winters');
    expect(text).toContain('motoRange 60');
    expect(text).toContain('occasional-crosser');
    expect(text).toContain('sight %');
  });
});

describe('riding the real race', () => {
  const job = { course: 'slice', style: 'line-crosser', seed: 1, field: 12, laps: 1 } as const;

  it('keeps the same busts as the race record, and is the same for the same seed', () => {
    const a = rideCrossingRace(job, 0);
    expect(a.crossing.crossings.length).toBeGreaterThan(0);
    expect(a.crossing.busts).toBe(a.busts);
    expect(rideCrossingRace(job, 0)).toEqual(a);
  }, 30_000);

  it('finds nothing to count for the honest rider', () => {
    const r = rideCrossingRace({ ...job, style: 'honest' }, 0);
    expect(r.crossing.crossings).toEqual([]);
    expect(r.crossing.raceSeconds).toBeGreaterThan(30);
  }, 30_000);

  it('rides a job under a tuning and puts the tuning back', () => {
    const roots = realRoots();
    const tuning = roots.TUNING as { centerline: { motoRange: number } };
    const shipped = tuning.centerline.motoRange;
    expect(shipped).toBe(40);
    const rs = rideCrossingJob(
      { ...job, from: 0, to: 2, set: ['TUNING.centerline.motoRange=30'] },
      roots,
    );
    expect(rs.map((r) => r.index)).toEqual([0, 1]);
    expect(tuning.centerline.motoRange).toBe(shipped);
    const narrow = rs[0]!.crossing.inRangeSeconds / rs[0]!.crossing.raceSeconds;
    const wide = rideCrossingRace(job, 0).crossing;
    expect(narrow).toBeLessThan(wide.inRangeSeconds / wide.raceSeconds);
  }, 60_000);
});
