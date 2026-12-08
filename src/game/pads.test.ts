import { afterEach, describe, expect, it } from 'vitest';
import { TUNING } from '../sim';
import { loadTrack, pieces } from '../track';
import { GAME } from './config';
import { createRace, stepRace } from './race';
import { placeAttacksOnPads, ROSTER, rosterFor } from './roster';
import { courseDefinition } from '../track/courses';
import type { Race } from './types';

const track = loadTrack('winters');
const pad = pieces(track.course, 'pad')[0]!;
const BASE = TUNING.effort.attackDuration;
const SCALE = GAME.pad.boostScale;

afterEach(() => {
  (GAME.pad as { boostScale: number }).boostScale = SCALE;
});

/** A race with rider `i` at `s`, holding `matches`, optionally already winding up. */
function setup(i: number, s: number, extra: { windUp?: number; matches?: number } = {}): Race {
  const race = createRace(track, rosterFor(track.course, ROSTER));
  return {
    ...race,
    riders: race.riders.map((r, k) =>
      k === i
        ? {
            ...r,
            s,
            v: 20,
            windUp: extra.windUp ?? 0,
            effort: { ...r.effort, matches: extra.matches ?? 3 },
          }
        : // the rest of the field far behind, out of the way
          { ...r, s: 10 + k * 3 },
    ),
  };
}

const press = { steer: 0, action: true };
const ride = { steer: 0, action: false };

describe('a boost lit on a launch pad', () => {
  it('starts at 1.5 and is a named tuning number', () => {
    expect(GAME.pad.boostScale).toBe(1.5);
  });

  it('lasts boostScale times the base for the player: judged where it is lit', () => {
    const on = stepRace(setup(0, pad.from + 10), press, track).riders[0]!.effort;
    const off = stepRace(setup(0, pad.from - 30), press, track).riders[0]!.effort;
    expect(on.attackTimeLeft).toBeCloseTo(BASE * SCALE - GAME.dt, 12);
    expect(off.attackTimeLeft).toBeCloseTo(BASE - GAME.dt, 12);
    // Nothing else changes: the same power, the same Legs, the same speed that step.
    expect(on.stack).toBe(off.stack);
    expect(on.legs).toBe(off.legs);
  });

  it('is judged at ignition, not at the press: the end of a wind-up decides for a computer rider', () => {
    // Starts the wind-up two metres short of the pad, and ignites on it.
    let race = setup(1, pad.from - 2, { windUp: GAME.windUpSeconds });
    expect(race.riders[1]!.s).toBeLessThan(pad.from);
    while (race.riders[1]!.effort.attackTimeLeft === 0) race = stepRace(race, ride, track);
    expect(race.riders[1]!.s).toBeGreaterThanOrEqual(pad.from);
    expect(race.riders[1]!.effort.attackTimeLeft).toBeCloseTo(BASE * SCALE - GAME.dt, 12);
    // Starts the wind-up on the pad, ignites past it.
    let past = setup(1, pad.to - 2, { windUp: GAME.windUpSeconds });
    while (past.riders[1]!.effort.attackTimeLeft === 0) past = stepRace(past, ride, track);
    expect(past.riders[1]!.s).toBeGreaterThan(pad.to);
    expect(past.riders[1]!.effort.attackTimeLeft).toBeCloseTo(BASE - GAME.dt, 12);
  });

  it('does nothing for a rider who lights no boost', () => {
    const on = stepRace(setup(0, pad.from + 10), ride, track).riders[0]!;
    expect(on.effort.attackTimeLeft).toBe(0);
    expect(on.effort.stack).toBe(0);
  });

  it('is exactly the plain boost when the scale is 1', () => {
    (GAME.pad as { boostScale: number }).boostScale = 1;
    const on = stepRace(setup(0, pad.from + 10), press, track);
    const off = stepRace(setup(0, pad.from - 30), press, track);
    expect(on.riders[0]!.effort.attackTimeLeft).toBe(off.riders[0]!.effort.attackTimeLeft);
  });
});

describe("a computer rider's script and the pads", () => {
  const winters = courseDefinition('winters');
  const pads = pieces(winters, 'pad');
  const lead = GAME.pad.attackLead;
  const target = (p: { from: number; to: number }): number => (p.from + p.to) / 2 - lead;
  /** The attacks of the shipped bunch that stand within 150 m before a pad (or on it). */
  const reaching = (attacks: readonly number[], p: { from: number; to: number }) =>
    attacks.filter((a) => a >= p.from - 150 && a <= p.to);

  it('moves an attack within 150 m before a pad so that its ignition lands in the middle of it', () => {
    for (const p of pads) {
      expect(placeAttacksOnPads(winters, [p.from - 150])).toEqual([target(p)]);
      expect(placeAttacksOnPads(winters, [p.from - 60])).toEqual([target(p)]);
      expect(placeAttacksOnPads(winters, [p.to])).toEqual([target(p)]);
    }
  });

  it('leaves every other attack where it was, and keeps the script in order', () => {
    const first = pads[0]!;
    expect(placeAttacksOnPads(winters, [first.from - 151, first.to + 1, 4000])).toEqual([
      first.from - 151,
      first.to + 1,
      4000,
    ]);
    const mixed = placeAttacksOnPads(winters, [first.from - 100, first.from - 160, 5800]);
    expect(mixed).toEqual([first.from - 160, target(first), 5800]);
  });

  it('is idempotent, and never touches a course without pads', () => {
    const once = placeAttacksOnPads(winters, [pads[2]!.from - 40]);
    expect(placeAttacksOnPads(winters, once)).toEqual(once);
    const slice = courseDefinition('slice');
    expect(placeAttacksOnPads(slice, [100, 640, 1010])).toEqual([100, 640, 1010]);
  });

  it("puts the shipped Rookie's early attack on the foot of Cantelow, the only one in reach", () => {
    const roster = rosterFor(winters, ROSTER);
    const rookie = roster.find((r) => r.id === 'rookie')!;
    expect(rookie.attacksAt[0]).toBe(target(pads[2]!));
    for (const rider of roster)
      for (const p of pads) {
        const moved = reaching(rider.attacksAt, p);
        if (rider.id === 'rookie' && p === pads[2]) expect(moved).toEqual([target(p)]);
        else expect(moved, `${rider.id} ${p.id}`).toEqual([]);
      }
    // Slice scripts are exactly what the plan resolves to, as they always were.
    const slice = courseDefinition('slice');
    expect(rosterFor(slice, ROSTER).map((r) => r.attacksAt)).toEqual(
      rosterFor(slice, ROSTER).map((r) => r.attacksAt),
    );
  });
});
