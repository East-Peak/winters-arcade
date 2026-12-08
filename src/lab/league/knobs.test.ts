import { describe, expect, it } from 'vitest';
import { realRoots, type OverrideRoots } from '../overrides';
import {
  KNOBS,
  baseValues,
  distance,
  feasible,
  grid,
  readKnob,
  toSpecs,
  withOverrides,
  type Knob,
} from './knobs';

const standIn = (): OverrideRoots => ({
  GAME: { chase: { bonus: 1.1, from: 0.8, full: 1.4 }, name: 'x' },
  TUNING: { effort: { attackPower: 1.6 } },
  ROSTER: [],
});
const knob = (path: string, lo: number, hi: number, step: number): Knob => ({
  path,
  lo,
  hi,
  step,
  what: '',
});

describe('reading a knob', () => {
  it('finds a rider of the roster by its id, as `--set` does', () => {
    const roots = { ...standIn(), ROSTER: [{ id: 'sprocket', strength: 1.055 }] };
    expect(readKnob('ROSTER.sprocket.strength', roots)).toBe(1.055);
    expect(() => readKnob('ROSTER.nobody.strength', roots)).toThrow(/nobody/);
  });

  it('follows the same paths `--set` writes', () => {
    expect(readKnob('GAME.chase.bonus', standIn())).toBe(1.1);
    expect(readKnob('TUNING.effort.attackPower', standIn())).toBe(1.6);
  });

  it('stops on a path that is not there, or is not a number', () => {
    expect(() => readKnob('GAME.chase.bogus', standIn())).toThrow(/GAME\.chase\.bogus/);
    expect(() => readKnob('GAME.name', standIn())).toThrow(/number/);
    expect(() => readKnob('NOPE.x', standIn())).toThrow(/NOPE/);
  });
});

describe('the knob list', () => {
  it('names real numbers of the game, each shipped inside its safe range and on its grid', () => {
    const roots = realRoots();
    expect(KNOBS.length).toBeGreaterThanOrEqual(8);
    for (const k of KNOBS) {
      const shipped = readKnob(k.path, roots);
      expect(shipped, k.path).toBeGreaterThanOrEqual(k.lo);
      expect(shipped, k.path).toBeLessThanOrEqual(k.hi);
      expect(grid(k), k.path).toContain(shipped);
      expect(k.what.length, k.path).toBeGreaterThan(10);
    }
    expect(new Set(KNOBS.map((k) => k.path)).size).toBe(KNOBS.length);
  });

  it('covers the levers the league was asked to start with', () => {
    const paths = KNOBS.map((k) => k.path);
    expect(paths).toContain('GAME.hesitate.share');
    expect(paths).toContain('GAME.chase.bonus');
    expect(paths).toContain('TUNING.effort.cruiseRecovery');
    expect(paths).toContain('GAME.block.floor');
    expect(paths).toContain('GAME.pickups.respawn');
    expect(paths).toContain('LAB.attackSitUntil');
  });

  it('holds the riders’ abilities: the switch (0 or 1) and the spread (0 to 2), shipped off', () => {
    const roots = realRoots();
    const on = KNOBS.find((k) => k.path === 'GAME.abilities.on');
    const spread = KNOBS.find((k) => k.path === 'GAME.abilities.spread');
    expect([on?.lo, on?.hi, on?.step]).toEqual([0, 1, 1]);
    expect([spread?.lo, spread?.hi]).toEqual([0, 2]);
    expect(readKnob('GAME.abilities.on', roots)).toBe(0);
    expect(readKnob('GAME.abilities.spread', roots)).toBe(1);
    const shift = KNOBS.find((k) => k.path === 'GAME.abilities.shift');
    expect([shift?.lo, shift?.hi, shift?.step]).toEqual([-0.12, 0.04, 0.02]);
    expect(readKnob('GAME.abilities.shift', roots)).toBe(0);
  });

  it('leaves out what the owner has ruled on: a boost costs no Legs', () => {
    expect(KNOBS.map((k) => k.path)).not.toContain('TUNING.effort.attackMatchCost');
  });

  it('holds the lab’s own switches beside the game’s numbers: the riders’ policy and the slice’s tactics', () => {
    const paths = KNOBS.map((k) => k.path);
    expect(paths).toContain('LAB.reserve');
    expect(paths).toContain('LAB.slice.care');
    expect(paths).toContain('LAB.slice.willing');
    expect(paths).toContain('LAB.attackFirst');
    expect(paths.filter((p) => p.includes('surcharge'))).toEqual([]);
  });

  it('reads the shipped values as the base of a search', () => {
    expect(baseValues([knob('GAME.chase.bonus', 0, 2, 0.1)], standIn())).toEqual({
      'GAME.chase.bonus': 1.1,
    });
  });
});

describe('a knob’s grid', () => {
  it('runs from the low end to the high end in whole steps, without float dust', () => {
    expect(grid(knob('x', 0.7, 1, 0.1))).toEqual([0.7, 0.8, 0.9, 1]);
    expect(grid(knob('x', 0, 0.06, 0.02))).toEqual([0, 0.02, 0.04, 0.06]);
  });
});

describe('a candidate’s values', () => {
  it('become `--set` specs in a fixed order', () => {
    expect(toSpecs({ 'TUNING.effort.attackPower': 1.5, 'GAME.chase.bonus': 0.9 })).toEqual([
      'GAME.chase.bonus=0.9',
      'TUNING.effort.attackPower=1.5',
    ]);
  });

  it('must keep the catch-up help rising: it starts before it is full', () => {
    expect(feasible({ 'GAME.chase.from': 0.8, 'GAME.chase.full': 1.4 })).toBe(true);
    expect(feasible({ 'GAME.chase.from': 1.2, 'GAME.chase.full': 1.2 })).toBe(false);
    expect(feasible({ 'GAME.chase.from': 1.2, 'GAME.chase.full': 1.0 })).toBe(false);
    expect(feasible({})).toBe(true);
  });

  it('are measured from the shipped ones as a share of each knob’s range', () => {
    const knobs = [knob('a', 0, 10, 1), knob('b', 1, 2, 0.1)];
    expect(distance(knobs, { a: 5, b: 1.5 }, { a: 7 })).toBeCloseTo(0.2, 9);
    expect(distance(knobs, { a: 5, b: 1.5 }, { a: 7, b: 1 })).toBeCloseTo(0.7, 9);
    expect(distance(knobs, { a: 5, b: 1.5 }, {})).toBe(0);
  });
});

describe('riding with overrides', () => {
  it('sets them for the ride and puts every number back after', () => {
    const roots = standIn();
    const seen = withOverrides(['GAME.chase.bonus=0.5', 'TUNING.effort.attackPower=2'], roots, () =>
      [readKnob('GAME.chase.bonus', roots), readKnob('TUNING.effort.attackPower', roots)].join(),
    );
    expect(seen).toBe('0.5,2');
    expect(roots).toEqual(standIn());
  });

  it('puts them back when the ride throws', () => {
    const roots = standIn();
    expect(() =>
      withOverrides(['GAME.chase.bonus=0.5'], roots, () => {
        throw new Error('fell off');
      }),
    ).toThrow('fell off');
    expect(roots).toEqual(standIn());
  });

  it('changes nothing if one spec is wrong', () => {
    const roots = standIn();
    expect(() => withOverrides(['GAME.chase.bonus=0.5', 'GAME.nope=1'], roots, () => 0)).toThrow(
      /nope/,
    );
    expect(roots).toEqual(standIn());
  });
});
