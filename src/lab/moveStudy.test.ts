import { describe, expect, it } from 'vitest';
import { GAME } from '../game/config';
import { rideMove, renderTable, studyWinds, summarize, type MoveRow } from './moveStudy';

const row = (over: Partial<MoveRow>): MoveRow => ({
  place: 'flats',
  wind: 'calm',
  seed: 1,
  helpOff: false,
  outcome: 'away',
  maxGap: 5,
  caughtAfter: null,
  ...over,
});

describe('the move study', () => {
  it('names calm and the three winds of the course', () => {
    expect(studyWinds().map((w) => w.name)).toEqual(['calm', 'prevailing', 'strong', 'northerly']);
  });

  it('counts outcomes per place, wind and arm', () => {
    const cells = summarize([
      row({ seed: 1, outcome: 'away' }),
      row({ seed: 2, outcome: 'caught', caughtAfter: 40 }),
      row({ seed: 3, outcome: 'caught', caughtAfter: 20 }),
      row({ seed: 4, outcome: 'noMove' }),
      row({ place: 'taper', seed: 1, outcome: 'away' }),
      row({ seed: 1, helpOff: true, outcome: 'away' }),
    ]);
    expect(cells).toHaveLength(3);
    const flats = cells.find((c) => c.place === 'flats' && !c.helpOff);
    expect(flats?.total).toBe(4);
    expect(flats?.counts).toMatchObject({ away: 1, caught: 2, noMove: 1, raceEnded: 0 });
    expect(flats?.meanCaughtAfter).toBe(30);
  });

  it('renders one table row per cell with the share that stayed away', () => {
    const text = renderTable(
      summarize([row({ outcome: 'away' }), row({ seed: 2, outcome: 'caught' })]),
    );
    expect(text).toContain('| flats | calm | 0 | 1 | 1 | 0 | 2 | 50 | - |');
  });

  it('rides a lone move to a verdict, the same for the same seed', () => {
    const wind = studyWinds()[0] as ReturnType<typeof studyWinds>[number];
    const a = rideMove(5, 'flats', wind);
    const b = rideMove(5, 'flats', wind);
    expect(a).toEqual(b);
    expect(['away', 'caught', 'noMove', 'raceEnded']).toContain(a.outcome);
  }, 60000);

  it('puts the catch-up help back after the help-off arm', () => {
    const wind = studyWinds()[0] as ReturnType<typeof studyWinds>[number];
    const bonus = GAME.chase.bonus;
    rideMove(5, 'pastKom', wind, true);
    expect(GAME.chase.bonus).toBe(bonus);
  }, 120000);
});
