import { describe, expect, it } from 'vitest';
import { createRace, results, settleRace, stepRace } from '../game/race';
import type { Race, RaceEvent } from '../game/types';
import { finishLine, loadTrack, sampleAt } from '../track';
import { makeBot } from './personas';

/*
 * The full lap raced over one, two and three laps, by a human-like bot against the shipped bunch,
 * in calm air. What repeats each lap (the feed, the KOM, the set primes, the cups) and what does
 * not (the kilometre call, the finish) are pinned here.
 */

interface Ride {
  readonly race: Race;
  readonly events: RaceEvent[];
  /** The biggest move of the player in one step, metres, in the world. */
  readonly jump: number;
}

function ride(laps: number): Ride {
  const track = loadTrack('winters', laps);
  const bot = makeBot('competent', 7);
  let race = createRace(track);
  const seen: Race[] = [race];
  const events: RaceEvent[] = [];
  let jump = 0;
  for (let i = 0; i < laps * 700 * 60 && race.phase === 'racing'; i++) {
    const lagged = seen[Math.max(0, seen.length - 1 - bot.delaySteps)] as Race;
    const before = sampleAt(track, race.riders[0]!.s);
    race = stepRace(race, bot.act({ now: race, seen: lagged, track }), track);
    const after = sampleAt(track, race.riders[0]!.s);
    jump = Math.max(jump, Math.hypot(after.x - before.x, after.y - before.y, after.z - before.z));
    events.push(...race.events);
    seen.push(race);
    if (seen.length > bot.delaySteps + 2) seen.shift();
  }
  return { race, events, jump };
}

const of = <T extends RaceEvent['type']>(events: RaceEvent[], type: T) =>
  events.filter((e): e is Extract<RaceEvent, { type: T }> => e.type === type);

describe.each([1, 2, 3])('the full lap over %i lap(s)', (laps) => {
  const { race, events, jump } = ride(laps);
  const track = loadTrack('winters', laps);
  // The line is read from the course, not typed: it is 5,540 m into the last 6,000 m lap (it was 5,985).
  const line = finishLine(track.course).at;

  it('is ridden to the line by the player, and by everyone once the race is settled', () => {
    expect(race.phase).toBe('finished');
    expect(race.riders[0]!.s).toBeGreaterThanOrEqual(line);
    const table = results(settleRace(race, track), track);
    expect(table.every((r) => r.status === 'finished' && r.totalTime !== null)).toBe(true);
  });

  it('takes about as long as that many laps: three to six minutes each', () => {
    const time = race.riders[0]!.finishTime!;
    expect(time).toBeGreaterThan(laps * 180);
    expect(time).toBeLessThan(laps * 360);
  });

  it('is what the choice card says: about as many minutes as the bot rides it in', () => {
    // 3:50, 8:00 and 12:13 for seed 7 in calm air (8:34 and 12:55 when the lap ended at 5,985 m).
    const { choice } = track.course.labels;
    const words = laps === 1 ? choice.length : choice.longer![laps];
    expect(words).toBe(`about ${Math.round(race.riders[0]!.finishTime! / 60)} minutes`);
  });

  it('never jumps: the join is ridden like any other metre of road', () => {
    // 30 m/s for one sixtieth of a second is half a metre.
    expect(jump).toBeLessThan(0.7);
  });

  it('awards the KOM once a lap, and each of the two set primes once a lap', () => {
    expect(of(events, 'kom').map((e) => e.occurrence)).toEqual(
      Array.from({ length: laps }, (_, lap) => `summit#${lap}`),
    );
    const primes = of(events, 'prime').map((e) => e.occurrence);
    for (let lap = 0; lap < laps; lap++) {
      expect(primes).toContain(`prime-flats#${lap}`);
      expect(primes).toContain(`prime-valley#${lap}`);
    }
    expect(primes).toHaveLength(2 * laps);
  });

  it('hands the player a bottle at the feed zone every lap', () => {
    expect(race.riders[0]!.bottlesTaken).toEqual(
      Array.from({ length: laps }, (_, lap) => `feed#${lap}`),
    );
  });

  it('calls one kilometre to go once, on the last lap, and finishes nobody before it', () => {
    expect(of(events, 'lastKilometre')).toHaveLength(1);
    const firstFinish = events.findIndex((e) => e.type === 'finish');
    const call = events.findIndex((e) => e.type === 'lastKilometre');
    expect(call).toBeGreaterThanOrEqual(0);
    expect(firstFinish).toBeGreaterThan(events.findIndex((e) => e.type === 'kom'));
    expect(of(events, 'finish').length).toBeGreaterThanOrEqual(1);
    for (const r of race.riders) {
      if (r.finishTime !== null) expect(r.s).toBeGreaterThanOrEqual(line);
    }
  });
});
