import { describe, expect, it } from 'vitest';
import { loadTrack, type Track } from '../../track';
import type { Allocation } from '../allocation';
import { GAME } from '../config';
import { stepRace } from '../race';
import { scene, type Spot } from '../testScene';
import type { Race } from '../types';
import { fieldPace } from './pace';
import { think } from '.';
import { viewOf, type BrainView } from './view';

/*
 * Ruling 18: while a move is live and nobody is chasing or bridging, the field's front rider sits up:
 * it eases (the player's own control, never a speed ceiling) down to GAME.hesitate.share of the pace
 * the field would ride, so a rider up the road is not simply ridden down by a cruising bunch.
 */

const full = loadTrack('winters');
const track: Track = {
  ...full,
  samples: full.samples.map((s) => ({ ...s, curvature: 0, grade: 0 })),
};
const FRONT = 2;

const allocation = (sitUp: number): Allocation => ({
  tick: 5,
  roles: ['ride', 'ride', 'ride', 'ride', 'ride', 'ride'],
  since: [0, 0, 0, 0, 0, 0],
  rest: [0, 0, 0, 0, 0, 0],
  passed: [0, 0, 0, 0, 0, 0],
  sitUp,
  bunchS: -1,
  members: [false, true, false, false, false, false],
});

function field(sitUp = FRONT, me: Partial<Spot> = {}): Race {
  const spots: Spot[] = [
    { s: 900, d: 1.8, v: 20 },
    { s: 1200, d: 1.3, v: 20 },
    { s: 1030, d: 1.2, v: 20, ...me },
    { s: 1000, d: 2.4, v: 20 },
    { s: 990, d: 1.8, v: 20 },
    { s: 960, d: 1.9, v: 20 },
  ];
  const race = scene(spots, [], track);
  return {
    ...race,
    move: {
      tick: 5,
      move: { riders: ['diesel'], since: 2, gap: 8, trend: 0, streak: {} },
      ended: null,
    },
    allocation: allocation(sitUp),
  };
}

const paceOf = (race: Race, i: number): number =>
  fieldPace(viewOf(i, race, track) as BrainView) as number;
const at = (race: Race, i: number, v: number): Race => ({
  ...race,
  riders: race.riders.map((r, k) => (k === i ? { ...r, v } : r)),
});

describe('the rider who sits up', () => {
  const share = GAME.hesitate.share;
  const race = field();
  const pace = paceOf(race, FRONT);

  it('is a share of the free pace, a number in GAME (above 1: a bunch rides above clear-air pace in its own wake)', () => {
    expect(share).toBeGreaterThan(0.85);
    expect(share).toBeLessThanOrEqual(1.2);
  });

  it('eases while it is faster than that share, and with no ceiling', () => {
    const { control } = think(FRONT, at(race, FRONT, share * pace + 1), track);
    expect(control.ease).toBe(true);
    expect(control.cap).toBeUndefined();
    expect(control.push).toBeFalsy();
  });

  it('stops easing once it is down to the share', () => {
    expect(think(FRONT, at(race, FRONT, share * pace), track).control.ease).toBeFalsy();
  });

  it('is the only one: the rest of the field rides as it did', () => {
    for (const i of [3, 4, 5]) expect(think(i, race, track).control.ease).toBeFalsy();
  });

  it('is nobody when the allocation names nobody', () => {
    const none = field(-1);
    expect(think(FRONT, at(none, FRONT, share * pace + 1), track).control.ease).toBeFalsy();
  });

  it('does not ease through its own attack: a boost burning or a wind-up under way', () => {
    const burning: Race = {
      ...race,
      riders: race.riders.map((r, i) =>
        i === FRONT ? { ...r, v: share * pace + 1, effort: { ...r.effort, attackTimeLeft: 2 } } : r,
      ),
    };
    expect(think(FRONT, burning, track).control.ease).toBeFalsy();
    const winding: Race = {
      ...race,
      riders: race.riders.map((r, i) =>
        i === FRONT ? { ...r, v: share * pace + 1, windUp: 0.5 } : r,
      ),
    };
    expect(think(FRONT, winding, track).control.ease).toBeFalsy();
  });

  it('slows the front of the field in a race, and lets the move go: its gap grows', () => {
    const run = (value: number): { gap: number; front: number } => {
      const saved = GAME.hesitate.share;
      (GAME.hesitate as { share: number }).share = value;
      try {
        let r: Race = field(-1);
        // nobody works: every willingness is zero
        r = {
          ...r,
          riders: r.riders.map((x) =>
            x.profile.tactics
              ? { ...x, profile: { ...x.profile, tactics: { ...x.profile.tactics, willing: 0 } } }
              : x,
          ),
        };
        for (let i = 0; i < 60 * 30; i++) r = stepRace(r, { steer: 0, action: false }, track);
        const front = r.riders.slice(2).reduce((m, x) => Math.max(m, x.s), 0);
        return { gap: r.move.move?.gap ?? 0, front };
      } finally {
        (GAME.hesitate as { share: number }).share = saved;
      }
    };
    const off = run(1);
    const sitting = run(0.85);
    expect(sitting.front).toBeLessThan(off.front - 40);
    expect(sitting.gap).toBeGreaterThan(off.gap + 2);
  });
});
