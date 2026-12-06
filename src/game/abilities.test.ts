import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import { abilityFactor, enduranceScale, SPRINT_ZONE } from './abilities';
import { GAME } from './config';
import { fieldPlan, FIELD_SIZES } from './field';
import { createRace, stepRace } from './race';
import { PLAYER_ID, ROSTER, rosterFor, type RiderProfile } from './roster';

const base: RiderProfile = {
  id: 'x',
  name: 'X',
  strength: 1.05,
  lane: 2,
  drafts: true,
  attacksAt: [],
  takesBottle: false,
  slot: 1,
};
const climber: RiderProfile = {
  ...base,
  abilities: { climb: 1.1, flat: 0.94, sprint: 0.96, endurance: 1 },
};
const sprinter: RiderProfile = {
  ...base,
  abilities: { climb: 1, flat: 1, sprint: 1.1, endurance: 1 },
};
const ctx = (grade: number, sprinting = false, on = 1, spread = 1) => ({
  grade,
  sprinting,
  on,
  spread,
});

describe('the shipped switch', () => {
  it('is off, at full spread', () => {
    expect(GAME.abilities).toEqual({ on: 0, spread: 1, shift: 0 });
  });
});

describe('abilityFactor', () => {
  it('is exactly 1 when the switch is off, whatever the rider holds', () => {
    for (const grade of [-0.03, 0, 0.025, 0.08]) {
      expect(abilityFactor(climber, ctx(grade, true, 0))).toBe(1);
    }
  });

  it('is exactly 1 for a rider with no abilities (the player)', () => {
    for (const grade of [-0.03, 0, 0.025, 0.08]) {
      expect(abilityFactor(base, ctx(grade, true))).toBe(1);
    }
  });

  it('is pure flat at +1 % or less, descents included', () => {
    expect(abilityFactor(climber, ctx(-0.03))).toBeCloseTo(0.94, 12);
    expect(abilityFactor(climber, ctx(0))).toBeCloseTo(0.94, 12);
    expect(abilityFactor(climber, ctx(0.01))).toBeCloseTo(0.94, 12);
  });

  it('blends linearly between +1 % and +4 %', () => {
    expect(abilityFactor(climber, ctx(0.025))).toBeCloseTo(1.02, 12);
  });

  it('is pure climb at +4 % or more', () => {
    expect(abilityFactor(climber, ctx(0.04))).toBeCloseTo(1.1, 12);
    expect(abilityFactor(climber, ctx(0.08))).toBeCloseTo(1.1, 12);
  });

  it('applies the sprint only while sprinting', () => {
    expect(abilityFactor(sprinter, ctx(0, false))).toBe(1);
    expect(abilityFactor(sprinter, ctx(0, true))).toBeCloseTo(1.1, 12);
    expect(abilityFactor(climber, ctx(0.08, true))).toBeCloseTo(1.1 * 0.96, 12);
  });

  it('shrinks every ability toward 1 by the spread; spread 0 equals off', () => {
    expect(abilityFactor(climber, ctx(0.08, false, 1, 0.5))).toBeCloseTo(1.05, 12);
    expect(abilityFactor(climber, ctx(0.08, false, 1, 2))).toBeCloseTo(1.2, 12);
    for (const grade of [-0.03, 0.025, 0.08]) {
      expect(abilityFactor(climber, ctx(grade, true, 1, 0))).toBe(1);
    }
  });
});

describe('shift', () => {
  const shifted = (grade: number, shift: number, sprinting = false, on = 1, spread = 1) => ({
    ...ctx(grade, sprinting, on, spread),
    shift,
  });
  it('at 0 is the same as no shift', () => {
    for (const grade of [-0.03, 0.025, 0.08]) {
      expect(abilityFactor(climber, shifted(grade, 0, true))).toBe(
        abilityFactor(climber, ctx(grade, true)),
      );
    }
  });
  it('lowers each terrain ability, so a 1.10 climber at -0.08 is 1.02 up and 0.86 on the flat', () => {
    expect(abilityFactor(climber, shifted(0.08, -0.08))).toBeCloseTo(1.02, 12);
    expect(abilityFactor(climber, shifted(0, -0.08))).toBeCloseTo(0.86, 12);
  });
  it('applies to the sprint too', () => {
    expect(abilityFactor(sprinter, shifted(0, -0.08, true))).toBeCloseTo(0.92 * 1.02, 12);
  });
  it('applies to endurance, through enduranceScale', () => {
    const tough: RiderProfile = {
      ...base,
      abilities: { climb: 1, flat: 1, sprint: 1, endurance: 1.08 },
    };
    expect(enduranceScale(tough, 1, 1, 0)).toBeCloseTo(1.08, 12);
    expect(enduranceScale(tough, 1, 1, -0.08)).toBeCloseTo(1, 12);
    expect(enduranceScale(tough, 1, 0, -0.08)).toBeCloseTo(0.92, 12);
  });
  it('is ignored when off, and for a rider with no abilities', () => {
    expect(abilityFactor(climber, shifted(0.08, -0.08, true, 0))).toBe(1);
    expect(abilityFactor(base, shifted(0.08, -0.08, true))).toBe(1);
    expect(enduranceScale(base, 1, 1, -0.08)).toBe(1);
  });
  it('with spread 0 gives 1 + shift for a rider with abilities', () => {
    expect(abilityFactor(climber, shifted(0.08, -0.05, false, 1, 0))).toBeCloseTo(0.95, 12);
    expect(abilityFactor(climber, shifted(0, -0.05, true, 1, 0))).toBeCloseTo(0.95 * 0.95, 12);
  });
});

describe('enduranceScale', () => {
  const tough: RiderProfile = {
    ...base,
    abilities: { climb: 1, flat: 1, sprint: 1, endurance: 1.08 },
  };
  it('is exactly 1 when off, with no abilities, and at spread 0', () => {
    expect(enduranceScale(tough, 0, 1)).toBe(1);
    expect(enduranceScale(base, 1, 1)).toBe(1);
    expect(enduranceScale(tough, 1, 0)).toBe(1);
  });
  it('is the rider’s endurance through the spread', () => {
    expect(enduranceScale(tough, 1, 1)).toBeCloseTo(1.08, 12);
    expect(enduranceScale(tough, 1, 2)).toBeCloseTo(1.16, 12);
  });
});

describe('the sprint zone', () => {
  it('is the last 400 m', () => {
    expect(SPRINT_ZONE).toBe(400);
  });
});

describe('the rosters', () => {
  const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
  const computer = (size: number) => fieldPlan(size).filter((r) => r.id !== PLAYER_ID);

  it('gives the player no abilities at all', () => {
    for (const size of FIELD_SIZES) {
      expect(fieldPlan(size).find((r) => r.id === PLAYER_ID)?.abilities).toBeUndefined();
    }
  });

  it.each([...FIELD_SIZES])('gives every computer rider of %i abilities in range', (size) => {
    for (const r of computer(size)) {
      expect(r.abilities, r.id).toBeDefined();
      for (const v of Object.values(r.abilities!)) {
        expect(v, r.id).toBeGreaterThanOrEqual(0.9);
        expect(v, r.id).toBeLessThanOrEqual(1.12);
      }
    }
  });

  it.each([...FIELD_SIZES])('balances each ability across the computer riders of %i', (size) => {
    const field = computer(size);
    for (const key of ['climb', 'flat', 'sprint', 'endurance'] as const) {
      expect(Math.abs(mean(field.map((r) => r.abilities![key])) - 1), key).toBeLessThanOrEqual(
        0.01 + 1e-9,
      );
    }
  });

  it.each([...FIELD_SIZES])('leaves no rider of %i simply better', (size) => {
    for (const r of computer(size)) {
      expect(Math.abs(mean(Object.values(r.abilities!)) - 1), r.id).toBeLessThanOrEqual(
        0.02 + 1e-9,
      );
    }
  });

  it('carries the abilities through rosterFor', () => {
    const rider = rosterFor(loadTrack('slice').course, ROSTER).find((r) => r.id === 'feather');
    expect(rider?.abilities).toBe(ROSTER.find((r) => r.id === 'feather')?.abilities);
  });

  it('makes feather a climber, diesel a flat-road rider, limpet a sprinter', () => {
    const by = (id: string) => ROSTER.find((r) => r.id === id)!.abilities!;
    expect(by('feather').climb).toBeGreaterThan(by('feather').flat);
    expect(by('diesel').flat).toBeGreaterThan(by('diesel').climb);
    expect(by('limpet').sprint).toBeGreaterThan(by('limpet').flat);
  });
});

describe('in a race', () => {
  const track = loadTrack('slice');
  const ride = (profiles: readonly RiderProfile[], steps: number) => {
    let race = createRace(track, profiles);
    for (let i = 0; i < steps; i++) race = stepRace(race, { steer: 0, action: false }, track);
    return race.riders.map((r) => [r.s, r.v, r.effort.legs]);
  };
  const withAbilities = rosterFor(track.course, ROSTER);
  const without = withAbilities.map((r) => {
    const copy: { abilities?: unknown } = { ...r };
    delete copy.abilities;
    return copy as RiderProfile;
  });

  it('rides identically with the switch off, abilities or none', () => {
    expect(ride(withAbilities, 600)).toEqual(ride(without, 600));
  });

  it('rides differently with the switch on', () => {
    const shipped = GAME.abilities as { on: number };
    shipped.on = 1;
    try {
      expect(ride(withAbilities, 600)).not.toEqual(ride(without, 600));
    } finally {
      shipped.on = 0;
    }
  });
});
