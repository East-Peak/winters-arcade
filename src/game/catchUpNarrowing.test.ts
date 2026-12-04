import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import { allocate, NO_ALLOCATION } from './allocation';
import { GAME } from './config';
import type { MoveState } from './move';
import { NO_MOVE } from './move';
import { stepRace } from './race';
import { scene } from './testScene';
import type { Race } from './types';

/*
 * Ruling 13: on the full lap, while a move is live, the catch-up help does not reach a field rider
 * whose wheel ahead is a member of the move. It still helps a dropped rider back to the group it
 * fell from, and a member chasing another member. The slice keeps the help exactly.
 */

const winters = loadTrack('winters');
const slice = loadTrack('slice');
const still = { steer: 0, action: false } as const;

/** Diesel (1) is the move, 60 m up; the Limpet (4) is the rider whose wheel it is, 300 m back from the field; and so on. */
const spots = [
  { s: 700, d: 1.8, v: 20 }, // you, far back
  { s: 1100, d: 1.3, v: 20 }, // diesel: the move
  { s: 1000, d: 2.2, v: 20 }, // feather: front of the field, its wheel is the move
  { s: 995, d: 1.6, v: 20 }, // metronome: in the field, wheel is feather
  { s: 990, d: 1.8, v: 20 }, // limpet
  { s: 985, d: 2.4, v: 20 }, // rookie
];

const move = (ids: string[]): MoveState => ({
  tick: 5,
  move: { riders: ids, since: 2, gap: 5, trend: 0, streak: {} },
  ended: null,
});

function withMove(race: Race, ids: string[]): Race {
  // The allocation as the game makes it (members, and the front of the field's bunch); no one has a job.
  const made = allocate(NO_ALLOCATION, race.riders, move(ids), 0, 5);
  return {
    ...race,
    move: move(ids),
    allocation: { ...made, roles: race.riders.map(() => 'ride') },
  };
}

/** A rider's speed after one step, with the help as it is, and with the help switched off. */
function speeds(race: Race, rider: number, track = winters): { help: number; none: number } {
  const help = stepRace(race, still, track).riders[rider]!.v;
  const chase = GAME.chase as { bonus: number };
  const saved = chase.bonus;
  chase.bonus = 0;
  try {
    return { help, none: stepRace(race, still, track).riders[rider]!.v };
  } finally {
    chase.bonus = saved;
  }
}

describe('the catch-up help while a move is live (ruling 13)', () => {
  const base = scene(spots, [], winters);

  it('helps a field rider as it always did when there is no move', () => {
    const { help, none } = speeds({ ...base, move: NO_MOVE, allocation: NO_ALLOCATION }, 2);
    expect(help).toBeGreaterThan(none);
  });

  it('does not help a field rider whose wheel ahead is a member of the move', () => {
    const { help, none } = speeds(withMove(base, ['diesel']), 2);
    expect(help).toBe(none);
  });

  it('still helps a dropped rider back to the group it fell from', () => {
    const { help, none } = speeds(withMove(base, ['diesel']), 0);
    expect(help).toBeGreaterThan(none);
  });

  it('still helps a field rider whose wheel ahead is another field rider, further back in the bunch', () => {
    const gappy = scene(
      spots.map((s, i) => (i === 4 ? { ...s, s: 940 } : s)),
      [],
      winters,
    );
    const { help, none } = speeds(withMove(gappy, ['diesel']), 4);
    expect(help).toBeGreaterThan(none);
  });

  it('still helps a member chasing another member of the move', () => {
    const pair = scene(
      spots.map((s, i) => (i === 2 ? { ...s, s: 1000 } : i === 1 ? { ...s, s: 1100 } : s)),
      [],
      winters,
    );
    const { help, none } = speeds(withMove(pair, ['diesel', 'feather']), 2);
    expect(help).toBeGreaterThan(none);
  });

  it('is only on a course with tactics: the slice keeps the help exactly', () => {
    const onSlice = scene(spots, [], slice);
    const { help, none } = speeds(withMove(onSlice, ['diesel']), 2, slice);
    expect(help).toBeGreaterThan(none);
  });
});

describe('help across the breakaway gap (Astra review, finding 2)', () => {
  /** The bunch at 1,000 m, the player at 1,050 m (already ahead of it), the move at 1,100 m. */
  const ahead = (bridger: boolean) => {
    const r = scene(
      [
        { s: 1050, d: 1.8, v: 20 }, // you: ahead of the bunch
        { s: 1100, d: 1.3, v: 20 }, // diesel: the move
        { s: 1000, d: 2.2, v: 20 },
        { s: 995, d: 1.6, v: 20 },
        { s: 990, d: 1.8, v: 20 },
        { s: bridger ? 1080 : 985, d: 2.4, v: 20 }, // rookie: a bridger between you and the move, or in the bunch
      ],
      [],
      winters,
    );
    const live = withMove(r, ['diesel']);
    return live;
  };

  it('does not help a rider already ahead of the bunch, with no one between it and the move', () => {
    const { help, none } = speeds(ahead(false), 0);
    expect(help).toBe(none);
  });

  it('nor with a non-member bridger between it and the move: the bridger is no way across the gap', () => {
    const { help, none } = speeds(ahead(true), 0);
    expect(help).toBe(none);
  });

  it('the bridger itself, ahead of the bunch, has none either', () => {
    const { help, none } = speeds(ahead(true), 5);
    expect(help).toBe(none);
  });

  it('still helps a rider behind the bunch, to get back to it, whoever is between', () => {
    const r = ahead(true);
    const dropped = {
      ...r,
      riders: r.riders.map((x, i) => (i === 0 ? { ...x, s: 900 } : x)),
    };
    const { help, none } = speeds(dropped, 0);
    expect(help).toBeGreaterThan(none);
  });
});
