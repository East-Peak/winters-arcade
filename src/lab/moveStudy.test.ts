import { describe, expect, it } from 'vitest';
import { GAME } from '../game/config';
import { rideMove, renderTable, studyWinds, summarize, type MoveRow } from './moveStudy';

const row = (over: Partial<MoveRow>): MoveRow => ({
  place: 'flats',
  wind: 'calm',
  seed: 1,
  helpOff: false,
  willingness: 'set',
  share: 0.9,
  outcome: 'away',
  maxGap: 5,
  caughtAfter: null,
  entries: 0,
  chases: 0,
  bridges: 0,
  blocks: 0,
  workSeconds: 0,
  maxPerMinute: 0,
  firstJobAfter: null,
  formedAfter: 0,
  workAfter: null,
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

  it('averages the work done and finds how often the field hesitated', () => {
    const [cell] = summarize([
      row({ entries: 2, workSeconds: 20, maxPerMinute: 2, firstJobAfter: 3 }),
      row({ seed: 2, entries: 0, workSeconds: 0, firstJobAfter: null }),
      row({ seed: 3, entries: 4, workSeconds: 40, maxPerMinute: 4, firstJobAfter: 9 }),
      row({ seed: 4, entries: 0, workSeconds: 0, firstJobAfter: null }),
    ]);
    expect(cell?.meanEntries).toBe(1.5);
    expect(cell?.meanWorkSeconds).toBe(15);
    expect(cell?.maxPerMinute).toBe(4);
    // no first job inside five seconds: the two that never had one, and the one at nine
    expect(cell?.noJobIn5).toBe(3);
    expect(cell?.jobIn15).toBe(2);
  });

  it('counts, among races in which the game’s move formed, how often nobody worked for 5 s, and how often work began inside 15 s', () => {
    const [cell] = summarize([
      row({ workAfter: 2 }),
      row({ seed: 2, workAfter: 7 }),
      row({ seed: 3, workAfter: null }),
      row({ seed: 4, workAfter: 14 }),
      row({ seed: 5, formedAfter: null, workAfter: null }),
    ]);
    expect(cell?.moveFormed).toBe(4);
    expect(cell?.noWorkIn5).toBe(3);
    expect(cell?.workIn15).toBe(3);
  });

  it('keeps the arms apart: the same cell with another willingness is its own row', () => {
    const cells = summarize([row({}), row({ willingness: 'zero' }), row({ willingness: 'all' })]);
    expect(cells.map((c) => c.willingness).sort()).toEqual(['all', 'set', 'zero']);
  });

  it('renders one table row per cell with the share that stayed away', () => {
    const text = renderTable(
      summarize([row({ outcome: 'away' }), row({ seed: 2, outcome: 'caught' })]),
    );
    expect(text).toContain(
      '| flats | calm | 0 | 1 | 1 | 0 | 2 | 50 | - | 0.0 | 0.0 | 0.0 | 0.0 | 0 | 100 |',
    );
  });

  it('rides a lone move to a verdict, the same for the same seed', () => {
    const wind = studyWinds()[0] as ReturnType<typeof studyWinds>[number];
    const a = rideMove(5, 'flats', wind);
    const b = rideMove(5, 'flats', wind);
    expect(a).toEqual(b);
    expect(['away', 'caught', 'noMove', 'raceEnded']).toContain(a.outcome);
  }, 60000);

  it('sweeps the hesitation share for one race and puts it back', () => {
    const wind = studyWinds()[0] as ReturnType<typeof studyWinds>[number];
    const share = GAME.hesitate.share;
    const row = rideMove(5, 'taper', wind, false, 'zero', 0.85);
    expect(GAME.hesitate.share).toBe(share);
    expect(row.share).toBe(0.85);
    expect(rideMove(5, 'taper', wind).share).toBe(share);
  }, 120000);

  it('puts the catch-up help back after the help-off arm', () => {
    const wind = studyWinds()[0] as ReturnType<typeof studyWinds>[number];
    const bonus = GAME.chase.bonus;
    rideMove(5, 'pastKom', wind, true);
    expect(GAME.chase.bonus).toBe(bonus);
  }, 120000);
});
