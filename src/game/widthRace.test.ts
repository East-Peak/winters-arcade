import { describe, expect, it } from 'vitest';
import { buildCompiledCourse, type CompiledGame } from '../track/courses/compiled';
import game from '../../courses-src/cats-hill-classic/out/game.json';
import road from '../../courses-src/cats-hill-classic/out/road.json';
import type { Track } from '../track/types';
import { createRace, stepRace } from './race';
import { fieldPlan } from './field';
import { rosterFor } from './roster';
import { GAME } from './config';
import { widthLane, widthLanes, widthGrid, resolveWidthMotion, widthCornerCap } from './widthRace';

const base = buildCompiledCourse('cats-hill-classic', game as CompiledGame, road).build(1);
function track(width = 10): Track {
  return {
    ...base,
    widthProfile: {
      lengthM: base.length,
      mapping: [{ gameStart: 0, gameEnd: base.length, realStartM: 0, realEndM: base.length }],
      knots: [
        { atM: 0, widthM: width },
        { atM: base.length, widthM: width },
      ],
    },
  };
}
const riders = () => createRace(base).riders;
const overlap = (a: { s: number; d: number }, b: { s: number; d: number }) =>
  Math.abs(a.s - b.s) < GAME.bump.length - 1e-7 && Math.abs(a.d - b.d) < GAME.bump.width - 1e-7;

describe('width-aware race corridor', () => {
  it('has more usable lanes on wide roads and honors a one-sided offset', () => {
    expect(widthLanes(track(10), 0).length).toBeGreaterThan(widthLanes(track(7), 0).length);
    const t = track(4);
    t.widthProfile!.knots.forEach((k) => Object.assign(k, { offsetM: 2 }));
    expect(Math.min(...widthLanes(t, 0))).toBeGreaterThanOrEqual(0.25);
    expect(Math.max(...widthLanes(t, 0))).toBeLessThanOrEqual(3.75);
  });
  it('keeps preview lanes on the current road even when an offset corridor translates', () => {
    const t = track(2);
    Object.assign(t.widthProfile!, {
      knots: [
        { atM: 0, widthM: 2, offsetM: 0 },
        { atM: 40, widthM: 2, offsetM: 5 },
        { atM: t.length, widthM: 2, offsetM: 0 },
      ],
    });
    expect(widthLanes(t, 0, 40).every((d) => Math.abs(d) <= 0.75)).toBe(true);
  });
  it('allows a lateral escape when the next forward position meets a curb', () => {
    const t = track(3);
    Object.assign(t.widthProfile!, {
      knots: [
        { atM: 0, widthM: 10 },
        { atM: 60, widthM: 10 },
        { atM: 100, widthM: 3 },
        { atM: t.length, widthM: 10 },
      ],
    });
    const r = { ...riders()[0]!, s: 90, d: 1.796875 };
    const [after] = resolveWidthMotion(t, [r], [{ ...r, s: 95, d: 1.6 }]);
    expect(after!.d).toBeLessThan(r.d);
    expect(after!.s).toBeGreaterThanOrEqual(r.s);
  });
  it('keeps its nearest legal file instead of reshuffling slots as capacity changes', () => {
    const me = { ...riders()[0]!, s: 100, d: 3.2, profile: { ...riders()[0]!.profile, slot: 0 } };
    expect(Math.abs(widthLane(track(), me, [me]) - me.d)).toBeLessThanOrEqual(0.4 + 1e-8);
  });
  it('does not credit a future corner line through a narrowing curb or a stopped wheel', () => {
    const t = track();
    Object.assign(t.widthProfile!, {
      knots: [
        { atM: 0, widthM: 10 },
        { atM: 100, widthM: 10 },
        { atM: 120, widthM: 7 },
        { atM: t.length, widthM: 10 },
      ],
    });
    const bend = { ...t, samples: t.samples.map((s) => ({ ...s, curvature: 0.05 })) };
    expect(widthCornerCap(bend, 100, -4.4)).toBeLessThan(
      widthCornerCap({ ...bend, widthProfile: track().widthProfile! }, 100, -4.4),
    );
    const other = { ...riders()[0]!, s: 104, d: 0, v: 0 };
    expect(widthCornerCap(bend, 100, 0, [other])).toBeLessThan(widthCornerCap(bend, 100, 0));
  });
  it('fits every row of forty onto its local road without overlapping', () => {
    const t = track(2);
    const spots = Array.from({ length: 40 }, (_, i) => widthGrid(t, i));
    for (const a of spots) {
      expect(Math.abs(a.d)).toBeLessThanOrEqual(0.75);
      for (const b of spots) if (a !== b) expect(overlap(a, b)).toBe(false);
    }
  });
  it('prevents a swept side crossing even when the two endpoints are clear', () => {
    const [a, b] = riders();
    const before = [
      { ...a!, s: 100, d: -0.3 },
      { ...b!, s: 100, d: 0.3 },
    ];
    const wanted = before.map((r) => ({ ...r, s: r.s + 0.2, d: -r.d }));
    const after = resolveWidthMotion(track(), before, wanted);
    expect(after[0]!.d).toBeLessThan(after[1]!.d);
    expect(overlap(after[0]!, after[1]!)).toBe(false);
    expect(after.every((r, i) => r.s >= before[i]!.s)).toBe(true);
  });
  it('uses the occupied line radius, with faster outer lines on either turn direction', () => {
    const t = track();
    for (const sign of [-1, 1]) {
      const bend = { ...t, samples: t.samples.map((s) => ({ ...s, curvature: sign * 0.05 })) };
      expect(widthCornerCap(bend, 100, -sign * 4)).toBeGreaterThan(
        widthCornerCap(bend, 100, sign * 3),
      );
    }
    const straight = { ...t, samples: t.samples.map((s) => ({ ...s, curvature: 0 })) };
    expect(widthCornerCap(straight, 100, 0)).toBe(Infinity);
  });
  it('runs deterministic forty-rider narrowing without overlaps or lateral jumps', () => {
    const t = track();
    Object.assign(t.widthProfile!, {
      knots: [
        { atM: 0, widthM: 10 },
        { atM: 60, widthM: 10 },
        { atM: 100, widthM: 3 },
        { atM: 180, widthM: 3 },
        { atM: 220, widthM: 10 },
        { atM: t.length, widthM: 10 },
      ],
    });
    let race = createRace(t, rosterFor(t.course, fieldPlan(40, { megaPack: true })));
    let violation = false;
    for (let step = 0; step < 3600; step++) {
      const next = stepRace(race, { steer: 0, action: false }, t);
      if (step === 0) expect(next).toEqual(stepRace(race, { steer: 0, action: false }, t));
      for (let i = 0; i < next.riders.length; i++) {
        const r = next.riders[i]!;
        violation ||= r.s < race.riders[i]!.s;
        violation ||= Math.abs(r.d - race.riders[i]!.d) > GAME.steering.speed * GAME.dt + 1e-7;
        for (let j = 0; j < i; j++) violation ||= overlap(r, next.riders[j]!);
      }
      race = next;
      // Check every tick through the pinch and expansion, then another 20 m
      // beyond the 220 m exit for the last rider. Keep the cap so a stall fails.
      if (race.riders.every((r) => r.s > 240)) break;
    }
    expect(violation).toBe(false);
    expect(Math.min(...race.riders.map((r) => r.s))).toBeGreaterThan(240);
    // Single worker (2026-12-10): 1.33 s for the full field to clear the exit + 20 m.
  }, 6_000);
});

it('reserves the same physical road for riders separated by a lap', () => {
  const t = track(),
    [a, b] = riders();
  const before = [
    { ...a!, s: 100, d: 0 },
    { ...b!, s: t.length + 102.4, d: 0 },
  ];
  const next = resolveWidthMotion(t, before, [{ ...before[0]!, s: 101 }, { ...before[1]! }]);
  expect(next[0]!.s).toBeLessThanOrEqual(100.1 + 1e-7);
});

it('uses the actual negative lane on a closed road without spending a centerline cut budget', () => {
  const t = track();
  const bend = { ...t, samples: t.samples.map((s) => ({ ...s, curvature: 0.02 })) };
  const initial = createRace(bend, [riders()[0]!.profile]);
  const start = {
    ...initial,
    riders: [{ ...initial.riders[0]!, s: 100, d: -2, cut: { saved: 100, legalTime: 5 } }],
  };
  const after = stepRace(start, { steer: 0, action: false }, bend).riders[0]!;
  expect(after.cut).toEqual(start.riders[0]!.cut);
  expect(after.s - 100).toBeCloseTo((after.v * GAME.dt) / (1 - 0.02 * after.d), 10);
});
