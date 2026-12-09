import { describe, expect, it } from 'vitest';
import { createRace, results, settleRace, stepRace } from '../game/race';
import { markAt } from '../game/roster';
import type { Race } from '../game/types';
import { finishLine, lapLength, loadTrack } from '../track';
import { makeBot } from './personas';
import { parseLeagueArgs } from './league/args';

it('accepts Pescadero explicitly in the league while keeping the established defaults', () => {
  expect(parseLeagueArgs(['measure', '--course', 'pescadero'])).toMatchObject({
    measure: { courses: ['pescadero'] },
  });
  expect(parseLeagueArgs(['measure'])).toMatchObject({
    measure: { courses: ['slice', 'winters'] },
  });
});

describe.each([1, 2, 3])('Pescadero over %i lap(s)', (laps) => {
  it('finishes with the full field and places decisive attacks at the final summit', () => {
    const track = loadTrack('pescadero', laps);
    const bot = makeBot('competent', 7);
    let race = createRace(track);
    const seen: Race[] = [race];
    for (let i = 0; i < laps * 900 * 60 && race.phase === 'racing'; i++) {
      const lagged = seen[Math.max(0, seen.length - 1 - bot.delaySteps)]!;
      race = stepRace(race, bot.act({ now: race, seen: lagged, track }), track);
      seen.push(race);
      if (seen.length > bot.delaySteps + 2) seen.shift();
    }
    expect(race.phase).toBe('finished');
    const choice = track.course.labels.choice;
    const duration = laps === 1 ? choice.length : choice.longer?.[laps];
    expect(Number(/\d+/.exec(duration ?? '')?.[0])).toBe(
      Math.round(race.riders[0]!.finishTime! / 60),
    );
    expect(race.riders).toHaveLength(12);
    const table = results(settleRace(race, track), track);
    expect(table).toHaveLength(12);
    expect(table.every((r) => r.status === 'finished' && r.totalTime !== null)).toBe(true);
    expect(markAt(track.course, 'kom')).toBe(markAt(track.course, 'line'));
    expect(finishLine(track.course).at).toBe((laps - 1) * lapLength(track.course) + 4430);
  });
});
