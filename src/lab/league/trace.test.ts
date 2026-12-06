import { describe, expect, it } from 'vitest';
import type { Race, RaceEvent, Rider } from '../../game/types';
import { finishLine } from '../../track/course';
import { courseTrack, playRace } from '../play';
import { createTracer, type RaceTrace } from './trace';

const IDS = ['you', 'diesel', 'feather'];

/** A hand-built moment of a race: where each rider is, how fast, and what just happened. */
function frame(
  time: number,
  at: readonly number[],
  events: readonly RaceEvent[] = [],
  finished: readonly (number | null)[] = [],
  v = 10,
): Race {
  const riders = at.map(
    (s, i) => ({ s, v, finishTime: finished[i] ?? null, profile: { id: IDS[i] } }) as Rider,
  );
  return { time, riders, events } as unknown as Race;
}

/** Rides hand-built frames every 0.1 s from 0 to `seconds`; `where(t)` places the riders. */
function ride(
  seconds: number,
  where: (t: number) => readonly number[],
  line = 2000,
  events: (t: number) => readonly RaceEvent[] = () => [],
  finished: (t: number) => readonly (number | null)[] = () => [],
): RaceTrace {
  const tracer = createTracer(line);
  let before = frame(0, where(0));
  for (let k = 1; k <= seconds * 10; k++) {
    const t = k / 10;
    const after = frame(t, where(t), events(t), finished(t));
    tracer.onStep(before, after);
    before = after;
  }
  return tracer.trace();
}

describe('the race trace', () => {
  it('names who led at the start and every time the lead was taken and held', () => {
    // Diesel leads; the player comes past at 10 s and stays there.
    const trace = ride(20, (t) => [t < 10 ? 90 + t : 110 + t * 2, 100 + t, 50]);
    expect(trace.ids).toEqual(IDS);
    expect(trace.opening).toBe(1);
    expect(trace.takes).toHaveLength(1);
    expect(trace.takes[0]).toMatchObject({ rider: 0 });
    // Counted once the front has been held for half a second.
    expect(trace.takes[0]!.t).toBeCloseTo(10.5, 1);
    expect(trace.takes[0]!.s).toBeCloseTo(131, 0);
  });

  it('does not count a rider who shows in front for less than half a second', () => {
    const trace = ride(20, (t) => [t >= 10 && t < 10.3 ? 500 : 0, 100 + t, 50]);
    expect(trace.takes).toEqual([]);
  });

  it('measures the gaps as the leader reaches the last kilometre', () => {
    // 10 m/s; the leader passes 1000 m to go at 50 s with the others 15 m and 400 m back.
    const trace = ride(60, (t) => [500 + 10 * t, 485 + 10 * t, 100 + 10 * t]);
    expect(trace.km?.toGo).toBe(1000);
    expect(trace.km?.t).toBeCloseTo(50, 1);
    expect(trace.km?.behind[0]).toBe(0);
    expect(trace.km?.behind[1]).toBeCloseTo(1.5, 2);
    expect(trace.km?.behind[2]).toBeCloseTo(40, 1);
  });

  it('checks a short race at its half-way point instead', () => {
    const trace = ride(60, (t) => [10 * t, 0, 0], 800);
    expect(trace.km?.toGo).toBe(400);
    expect(trace.km?.t).toBeCloseTo(40, 1);
  });

  it('keeps the moments that make a race: boosts, the KOM, busts and the finish order', () => {
    const trace = ride(
      30,
      (t) => [100 + 10 * t, 90 + 10 * t, 50],
      2000,
      (t) =>
        t === 5
          ? [{ type: 'attack', rider: 1 }]
          : t === 8
            ? [{ type: 'bust', busts: 1 }]
            : t === 12
              ? [{ type: 'kom', rider: 0, boost: true, occurrence: 'kom#0' }]
              : t === 20
                ? [{ type: 'finish', rider: 0, occurrence: 'finish#0' }]
                : [],
      (t) => (t >= 20 ? [20, null, null] : []),
    );
    expect(trace.moments.map((m) => [m.kind, m.rider, m.t])).toEqual([
      ['attack', 1, 5],
      ['bust', 0, 8],
      ['kom', 0, 12],
      ['finish', 0, 20],
    ]);
    // A moment is placed where its rider was.
    expect(trace.moments[0]!.s).toBeCloseTo(140, 5);
    expect(trace.firstAcross).toBe(0);
  });

  it('stops counting the lead once the first rider is across', () => {
    const trace = ride(
      30,
      (t) => [100 + 10 * t, t > 22 ? 5000 : 90 + 10 * t, 50],
      2000,
      () => [],
      (t) => (t >= 20 ? [20, null, null] : []),
    );
    expect(trace.takes).toEqual([]);
  });

  it('samples the front of the race every two seconds: who leads, by how much, and where the player is', () => {
    const trace = ride(10, (t) => [80 + 10 * t, 100 + 10 * t, 50 + 10 * t]);
    expect(trace.samples.map((s) => s.t)).toEqual([2, 4, 6, 8, 10]);
    const s = trace.samples[0]!;
    expect(s.leader).toBe(1);
    expect(s.place).toBe(2);
    // The player is 20 m behind at 10 m/s; the leader has those 2 s on the next rider.
    expect(s.gap).toBeCloseTo(2, 5);
    expect(s.clear).toBeCloseTo(2, 5);
  });
});

describe('the trace of a real race', () => {
  it('counts the lead as the lab does, and ends with the whole field across', () => {
    const track = courseTrack('slice');
    const tracer = createTracer(finishLine(track.course).at);
    const record = playRace({ seed: 5, persona: 'honest', onStep: tracer.onStep });
    const trace = tracer.trace();
    expect(trace.takes).toHaveLength(record.leadChanges);
    expect(trace.takes.map((t) => t.s)).toEqual(record.leadChangeS);
    expect(trace.moments.filter((m) => m.kind === 'finish')).toHaveLength(record.ids.length);
    expect(trace.km).not.toBeNull();
    expect(record.ids[trace.firstAcross as number]).toBeDefined();
  }, 60_000);
});
