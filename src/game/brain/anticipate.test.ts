import { describe, expect, it } from 'vitest';
import { loadSliceTrack } from '../../track';
import { AI } from '../ai';
import { ceilingBehind } from '../brake';
import { scene, type Spot } from '../testScene';
import type { Race } from '../types';
import { aiControl } from '.';

/*
 * Anticipation: an AI rider sitting on a wheel brakes for a slower one in its line, early and
 * within AI.brakeDecel. It is a channel of its own beside steering and attacking: it asks for a
 * speed ceiling (Control.cap) and the sim lets the speed come down to it no faster than the limit.
 */

const track = loadSliceTrack();
const ME = 1;
const player = { s: 0, d: 1.8 };
// Time 5 s: the rider at index 1 is well outside its turn at the front of the rotation.
const AT = 5;

const sitter = (extra: Partial<Spot> = {}, profile: Spot['profile'] = {}): Spot => ({
  s: 100,
  d: 2.0,
  v: 20,
  ...extra,
  profile: { lane: 2.0, drafts: true, takesBottle: false, attacksAt: [], ...profile },
});
const wheel = (gap: number, v: number, d = 2.0, profile: Spot['profile'] = {}): Spot => ({
  s: 100 + gap,
  d,
  v,
  profile: { drafts: false, ...profile },
});
const at = (race: Race, time = AT): Race => ({ ...race, time });
const capOf = (race: Race): number | undefined => aiControl(ME, race, track).cap;

describe('an AI rider looking ahead', () => {
  it('asks for the ceiling that gets it down to a slower wheel in its line, at its own limit', () => {
    const race = at(scene([player, sitter(), wheel(20, 6)]));
    const cap = capOf(race);
    expect(cap).toBeCloseTo(ceilingBehind(race.riders[ME]!, race.riders, AI.brakeDecel) as number);
    expect(cap).toBeLessThan(20);
    expect(cap).toBeGreaterThan(6);
  });

  it('asks for nothing while the wheel is out of range, faster, or out of its line', () => {
    expect(capOf(at(scene([player, sitter(), wheel(AI.brakeRange + 5, 6)])))).toBeUndefined();
    expect(capOf(at(scene([player, sitter(), wheel(20, 25)])))).toBeUndefined();
    expect(capOf(at(scene([player, sitter(), wheel(20, 6, 3.0)])))).toBeUndefined();
    expect(capOf(at(scene([player, sitter()])))).toBeUndefined();
  });

  it('asks for nothing once the ceiling is above its speed (plenty of room)', () => {
    expect(capOf(at(scene([player, sitter({ v: 8 }), wheel(38, 6)])))).toBeUndefined();
  });

  // The wheel is 8 m up the road, where a sitter must slow (the ceiling is well under 20 m/s): so
  // each "does not brake" below can fail if the rule is dropped. The first test is the control.
  const sits = (extra: Partial<Spot> = {}, profile: Spot['profile'] = {}) =>
    at(scene([player, sitter(extra, profile), wheel(8, 6)]));

  it('does brake for that wheel when nothing excuses it (the control for the cases below)', () => {
    expect(capOf(sits())).toBeLessThan(15);
  });

  it('does not brake for a wheel it is coming through on: a rider with no wheel to sit on', () => {
    expect(capOf(sits({}, { drafts: false }))).toBeUndefined();
  });

  it('does not brake for a wheel it is coming through on: its turn at the front, or an attack', () => {
    // 12 s rotation, 3.5 s turn, staggered 2.3 s per index: at 0.5 s index 1 is in its turn.
    expect(capOf({ ...sits(), time: 0.5 })).toBeUndefined();
    const attacking = sits();
    const burning = {
      ...attacking,
      riders: attacking.riders.map((r, i) =>
        i === ME ? { ...r, effort: { ...r.effort, attackTimeLeft: 2 } } : r,
      ),
    };
    expect(capOf(burning)).toBeUndefined();
  });

  it('does not brake for a wheel the player rides or the ref holds: it goes round them', () => {
    const playerWheel = at(scene([{ s: 108, d: 2.0, v: 6 }, sitter()]));
    expect(capOf(playerWheel)).toBeUndefined();
    const held = sits();
    const refHeld = {
      ...held,
      riders: held.riders.map((r, i) =>
        i === 2 ? { ...r, penalty: { ...r.penalty, holdTimeLeft: 3 }, holdCap: 6 } : r,
      ),
    };
    expect(capOf(refHeld)).toBeUndefined();
  });

  it('does not brake for a wheel in its line now when it is steering for another lane (a bottle)', () => {
    // At 40 m the bottle-taker is inside the bottle approach and heads for the lane at 3.0 m.
    const bottle = { takesBottle: true, lane: 2.0 };
    const line = (taker: boolean): Race =>
      at(
        scene([
          player,
          sitter({ s: 40 }, taker ? bottle : {}),
          { s: 60, d: 2.0, v: 6, profile: { drafts: false } },
        ]),
      );
    expect(capOf(line(false))).toBeDefined();
    expect(capOf(line(true))).toBeUndefined();
  });

  it('keeps steering and attacking exactly as before: braking is a channel of its own', () => {
    const braking = at(scene([player, sitter(), wheel(20, 6)]));
    const { steer, action } = aiControl(ME, braking, track);
    const rest = { steer, action };
    const alone = at(scene([player, sitter(), { ...wheel(20, 6), d: 2.0 }]));
    expect(rest).toEqual({ steer: expect.any(Number), action: false });
    expect(rest.steer).toBe(aiControl(ME, alone, track).steer);
  });

  it('obeys the lab: a different AI.brakeDecel changes the ceiling', () => {
    const race = at(scene([player, sitter(), wheel(20, 6)]));
    const was = AI.brakeDecel;
    const gentle = capOf(race) as number;
    try {
      (AI as { brakeDecel: number }).brakeDecel = was * 1.1;
      expect(capOf(race) as number).toBeGreaterThan(gentle);
    } finally {
      (AI as { brakeDecel: number }).brakeDecel = was;
    }
  });
});
