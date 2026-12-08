import { describe, expect, it } from 'vitest';
import { createRace, results, settleRace, stepRace } from '../game/race';
import { markAt, ROSTER, rosterFor } from '../game/roster';
import type { Race, RaceEvent } from '../game/types';
import { finishLine, lapLength, loadTrack, occurrences } from '../track';
import { makeBot } from './personas';

/*
 * Berkeley Hills raced over one, two and three laps by a human-like bot against the full field
 * (twelve riders), in calm air. Its labels' times are pinned here to what the bot rides, the way
 * the full lap's are (wintersLaps.test.ts): 2:46, 6:24 and 10:00.
 */

function ride(laps: number) {
  const track = loadTrack('berkeley', laps);
  const bot = makeBot('competent', 7);
  let race: Race = createRace(track);
  const seen: Race[] = [race];
  const events: { event: RaceEvent; riderS: readonly number[] }[] = [];
  for (let i = 0; i < laps * 900 * 60 && race.phase === 'racing'; i++) {
    const lagged = seen[Math.max(0, seen.length - 1 - bot.delaySteps)] as Race;
    race = stepRace(race, bot.act({ now: race, seen: lagged, track }), track);
    for (const event of race.events) events.push({ event, riderS: race.riders.map((r) => r.s) });
    seen.push(race);
    if (seen.length > bot.delaySteps + 2) seen.shift();
  }
  return { race, events, track };
}

describe.each([1, 2, 3])('Berkeley Hills over %i lap(s)', (laps) => {
  const { race, events, track } = ride(laps);
  const line = finishLine(track.course).at;

  it('is ridden to the line by the player, and by every rider of the field once settled', () => {
    expect(race.phase).toBe('finished');
    expect(race.riders).toHaveLength(12);
    const table = results(settleRace(race, track), track);
    expect(table).toHaveLength(12);
    expect(table.every((r) => r.status === 'finished' && r.totalTime !== null)).toBe(true);
  });

  it('takes the time its label says, to the minute', () => {
    const { longer, length } = track.course.labels.choice;
    const words = laps === 1 ? length : (longer?.[laps] ?? '');
    const minutes = Number(/\d+/.exec(words)?.[0]);
    expect(Math.round(race.riders[0]!.finishTime! / 60)).toBe(minutes);
  });

  it('climbs the decisive climb once a lap and ends on its top, short of the lap line', () => {
    expect(line).toBe((laps - 1) * lapLength(track.course) + 3870);
    const finishes = events.filter((e) => e.event.type === 'finish');
    expect(finishes).toHaveLength(1);
    expect(occurrences(track.course, 'kom')).toHaveLength(laps);
    expect(events.filter((e) => e.event.type === 'kom')).toHaveLength(laps);
    expect(race.riders[0]!.s).toBeGreaterThanOrEqual(line);
  });

  it('has the scripted attacks of the last lap on Papa Bear, none of them stuck at the start', () => {
    const last = (laps - 1) * lapLength(track.course);
    const climbFoot = last + 3370;
    const winds = events
      .filter((e) => e.event.type === 'windUp')
      .map((e) => e.riderS[(e.event as { rider: number }).rider]!);
    const onClimb = winds.filter((s) => s >= climbFoot - 200 && s <= line);
    expect(onClimb.length).toBeGreaterThanOrEqual(8);
  });
});

describe('the riders scripts on Berkeley Hills', () => {
  it('place the decisive attacks against the finish at the top of Papa Bear', () => {
    const course = loadTrack('berkeley', 2).course;
    expect(markAt(course, 'kom')).toBe(markAt(course, 'line'));
    const metronome = rosterFor(course, ROSTER).find((r) => r.id === 'metronome')!;
    expect(metronome.attacksAt.every((s) => s > lapLength(course) + 3300)).toBe(true);
  });
});
