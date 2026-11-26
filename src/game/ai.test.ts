import { describe, expect, it } from 'vitest';
import { loadSliceTrack, sampleAt } from '../track';
import { AI } from './ai';
import { aiControl } from './brain';
import { clamp, holdLaneSteer } from './dynamics';
import { scene, type Spot } from './testScene';
import type { Race } from './types';

/*
 * The AI's lane is chosen in layers, each overriding the one before: the rider's own lane,
 * then following a wheel, then the bottle, then a cup, then passing. Attacking is a separate
 * channel. Every test reads the lane the rider is steering for, and only that.
 */

const track = loadSliceTrack();
const ME = 1;
// Inside the bottle approach (the hand-up is at 150), far from every attack point.
const S = 100;

/** The lane the rider at index 1 is steering for, read back from its steer. */
function laneOf(race: Race): number {
  const me = race.riders[ME];
  if (!me) throw new Error('no rider');
  const steer = aiControl(ME, race, track).steer;
  const hold = holdLaneSteer(me.v, sampleAt(track, me.s).curvature);
  // Only trustworthy off the clamp.
  expect(Math.abs(steer)).toBeLessThan(1);
  return me.d + (steer - hold) / AI.steerGain;
}

const player = { s: 0, d: 1.8 };
const rider = (extra: Partial<Spot> = {}, profile: Spot['profile'] = {}): Spot => ({
  s: S,
  d: 2.4,
  ...extra,
  profile: { lane: 2.0, drafts: false, takesBottle: false, attacksAt: [], ...profile },
});
const wheel = (gap: number, d: number): Spot => ({ s: S + gap, d, profile: { drafts: false } });
const cup = { s: S + 12, d: 2.0 };

describe('the AI lane', () => {
  it('is its own lane when nothing else asks', () => {
    expect(laneOf(scene([player, rider()]))).toBeCloseTo(2.0);
  });

  it('follows a wheel it is behind (and drafts), over its own lane', () => {
    const follower = rider({}, { drafts: true });
    expect(laneOf(scene([player, follower, wheel(6, 2.7)]))).toBeCloseTo(2.7);
    expect(laneOf(scene([player, rider(), wheel(6, 2.7)]))).toBeCloseTo(2.0);
  });

  it('goes for the bottle lane over the wheel it follows', () => {
    const both = scene([player, rider({}, { drafts: true, takesBottle: true }), wheel(6, 2.0)]);
    expect(laneOf(both)).toBeCloseTo(AI.bottleLane);
    const after = scene([player, rider({}, { drafts: true, takesBottle: false }), wheel(6, 2.0)]);
    expect(laneOf(after)).toBeCloseTo(2.0);
  });

  it('goes for a cup in reach over the bottle lane', () => {
    const bottle = rider({}, { takesBottle: true });
    expect(laneOf(scene([player, bottle], [cup]))).toBeCloseTo(cup.d);
    expect(laneOf(scene([player, bottle]))).toBeCloseTo(AI.bottleLane);
  });

  it('takes the first cup in reach, not the last', () => {
    const second = { s: S + 20, d: 2.7 };
    expect(laneOf(scene([player, rider()], [cup, second]))).toBeCloseTo(cup.d);
  });

  it('passes a wheel it is about to run up, over the cup', () => {
    // Dead behind a wheel in lane 2.0: it pulls out to the inside (the wheel is past 1.8 m).
    const dead = rider({ d: 2.0 }, { takesBottle: true });
    const behind = wheel(2, 2.0);
    expect(laneOf(scene([player, dead, behind], [cup]))).toBeCloseTo(2.0 - AI.passRoom);
    expect(laneOf(scene([player, dead], [cup]))).toBeCloseTo(cup.d);
  });

  it('keeps all of them inside its legal lane', () => {
    const wide = rider({ d: 3.2 }, { lane: 3.2 });
    const control = aiControl(ME, scene([player, wide, wheel(2, 3.2)]), track);
    const me = scene([player, wide, wheel(2, 3.2)]).riders[ME];
    const target = (me?.d ?? 0) + (control.steer - 0) / AI.steerGain;
    expect(target).toBeLessThanOrEqual(AI.laneMax + 0.5);
    expect(clamp(0, -1, 1)).toBe(0);
  });
});

describe('the AI attack', () => {
  // Its point (300) is behind it, wherever the rest of the field and the road put its lane.
  const at = 400;
  const attacker = (extra: Partial<Spot> = {}, profile: Spot['profile'] = {}): Spot =>
    rider({ s: at, ...extra }, { attacksAt: [300], ...profile });
  const layers: [string, Race][] = [
    ['alone', scene([player, attacker()])],
    [
      'following a wheel',
      scene([
        player,
        attacker({}, { drafts: true }),
        { s: at + 6, d: 2.7, profile: { drafts: false } },
      ]),
    ],
    ['going for a cup', scene([player, attacker()], [{ s: at + 12, d: 2.0 }])],
    [
      'passing',
      scene([player, attacker({ d: 2.0 }), { s: at + 2, d: 2.0, profile: { drafts: false } }]),
    ],
  ];

  it.each(layers)(
    'is pressed once its point is reached, whatever the lane layer (%s)',
    (_name, race) => {
      expect(aiControl(ME, race, track).action).toBe(true);
    },
  );

  it.each(layers)('does not change the lane it steers for (%s)', (_name, race) => {
    const quiet: Race = {
      ...race,
      riders: race.riders.map((r, i) =>
        i === ME ? { ...r, profile: { ...r.profile, attacksAt: [] } } : r,
      ),
    };
    expect(aiControl(ME, race, track).steer).toBe(aiControl(ME, quiet, track).steer);
    expect(aiControl(ME, quiet, track).action).toBe(false);
  });

  it('waits for its point, and takes the next once one is spent', () => {
    const early = scene([player, rider({ s: 250 }, { attacksAt: [300, 500] })]);
    expect(aiControl(ME, early, track).action).toBe(false);
    const spent = scene([player, rider({ s: 400 }, { attacksAt: [300, 500] })]);
    const afterOne = {
      ...spent,
      riders: spent.riders.map((r, i) => (i === ME ? { ...r, attacksUsed: 1 } : r)),
    };
    expect(aiControl(ME, spent, track).action).toBe(true);
    expect(aiControl(ME, afterOne, track).action).toBe(false);
  });
});
