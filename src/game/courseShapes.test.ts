import { describe, expect, it } from 'vitest';
import { compileShape, type CourseShape } from '../test/courseShapes';
import { finishLine, lapNumber, occurrences, helpTaper } from '../track/course';
import { lapPosition, sampleAt, sectorAt } from '../track/query';
import { GAME } from './config';
import { clamp, holdLaneSteer } from './dynamics';
import { createRace, stepRace, settleRace } from './race';
import { raceReadout } from './readout';
import { sixRiders } from './testScene';

// Same headless createRace/stepRace loop as lab/play, without the lab's registered-course,
// mandatory KOM/kite and persona assumptions. No teleports and no altered simulation tuning.
describe.each([
  ['criterium', 10],
  ['criterium', 40],
  ['out-and-back', 1],
  ['point-to-point', 1],
] as const)('%s over %i laps', (shape: CourseShape, laps) => {
  it('rides to a real finish, counts every lap and keeps sectors and readouts finite', () => {
    const { track } = compileShape(shape, laps);
    const { course } = track;
    const finish = finishLine(course).at;
    let race = createRace(track, sixRiders(track));
    const seen = new Set<number>();
    const sectors = new Set<string>();
    let crossings = 0;
    let previousLap = 1;
    let bad = false;
    let earlyFinish = false;
    let prematurePhase = false;
    let finishCrossing = false;
    const cap = finish / 5 + 120;
    for (let i = 0; race.phase === 'racing' && i < cap / GAME.dt; i++) {
      const me = race.riders[0]!;
      const curvature = sampleAt(track, me.s).curvature;
      const before = race;
      race = stepRace(
        race,
        { steer: clamp((1.5 - me.d) * 2 + holdLaneSteer(me.v, curvature), -1, 1), action: false },
        track,
      );
      const next = race.riders[0]!;
      for (const [j, rider] of race.riders.entries()) {
        bad ||=
          ![rider.s, rider.v, rider.d, rider.lean, rider.effort.legs].every(Number.isFinite) ||
          rider.s < before.riders[j]!.s;
        earlyFinish ||= rider.finishTime !== null && rider.s < finish;
      }
      const lap = lapNumber(course, next.s);
      seen.add(lap);
      if (lap !== previousLap) {
        crossings++;
        previousLap = lap;
      }
      prematurePhase ||= race.phase === 'finished' && next.s < finish;
      if (me.s < finish && next.s >= finish) finishCrossing = true;
      if (i % 60 === 0) {
        const readout = raceReadout(race, track);
        bad ||= ![readout.s, readout.lap, readout.toFinish].every(Number.isFinite);
        sectors.add(sectorAt(track, next.s).name);
      }
    }
    expect(bad).toBe(false);
    expect(earlyFinish).toBe(false);
    expect(prematurePhase).toBe(false);
    expect(finishCrossing).toBe(true);
    expect(race.phase).toBe('finished');
    expect(race.riders[0]!.finishTime).not.toBeNull();
    expect([...seen]).toEqual(Array.from({ length: laps }, (_, i) => i + 1));
    expect(crossings).toBe(laps - 1);
    expect(sectors).toEqual(new Set(course.sectors.map((s) => s.name)));
    expect(occurrences(course, 'finish')).toHaveLength(1);
    expect(occurrences(course, 'feed')).toHaveLength(shape === 'criterium' ? 0 : laps);
    expect(lapPosition(track, laps * track.length)).toBe(track.length);
    const settled = settleRace(race, track);
    expect(settled.riders.every((r) => r.finishTime !== null)).toBe(true);
  }, 20000);
});

it('applies taper only on the final criterium lap, including lap 40', () => {
  const { course, track } = compileShape('criterium', 40);
  const tapered = {
    ...course,
    pieces: [
      ...course.pieces,
      { kind: 'prime' as const, id: 'taper-start', at: track.length * 0.75 },
    ],
    taper: { fullUntil: { piece: 'taper-start' }, zeroAt: { piece: 'finish' } },
  };
  expect(helpTaper(tapered, 38 * track.length + track.length * 0.9)).toBe(1);
  expect(helpTaper(tapered, 39 * track.length + track.length * 0.9)).toBeLessThan(1);
  expect(helpTaper(tapered, 40 * track.length)).toBeCloseTo(0, 12);
});

it('offers one traversal and no lap selector for a point-to-point event', () => {
  const { course, output } = compileShape('point-to-point');
  expect(course.laps).toBe(1);
  expect(output['report.md']).not.toMatch(/\| [23] laps \|/);
});

it('rejects repeated point-to-point passes at the production adapter', () => {
  expect(() => compileShape('point-to-point', 2)).toThrow(/one pass/);
});

it.each([1, 2, 40])('rings once when the leader starts the final lap of %i', (laps) => {
  const { track } = compileShape('criterium', laps);
  let race = createRace(track, sixRiders(track));
  const line = (laps - 1) * track.length;
  race = { ...race, riders: race.riders.map((r, i) => ({ ...r, s: line - 0.01 - i * 10 })) };
  race = stepRace(race, { steer: 0, action: false }, track);
  expect(race.events.filter((e) => e.type === 'finalLapBell')).toHaveLength(1);
  for (let i = 0; i < 120; i++) {
    race = stepRace(race, { steer: 0, action: false }, track);
    expect(race.events.filter((e) => e.type === 'finalLapBell')).toHaveLength(0);
  }
});
