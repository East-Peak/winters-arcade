import { describe, expect, it } from 'vitest';
import type { Allocation, Role } from '../game/allocation';
import { createTacticsCounter } from './tacticsCount';
import {
  allyViolations,
  chaseCost,
  FRESH,
  PINNED,
  playerAllyOff,
  pushSecondsLeft,
  rollingMinuteMax,
  scanRace,
  strategyRace,
} from './b4Proofs';
import { studyWinds } from './moveStudy';
import { INTENTS } from '../game/brain';
import { newEffort } from '../sim';

const wind = studyWinds()[0] as ReturnType<typeof studyWinds>[number];

describe('the seed sets', () => {
  it('are 1 to 40 (the margins are pinned on them) and 41 to 80 (they are validated on fresh ones)', () => {
    expect(PINNED).toHaveLength(40);
    expect(PINNED[0]).toBe(1);
    expect(PINNED[39]).toBe(40);
    expect(FRESH).toHaveLength(40);
    expect(FRESH[0]).toBe(41);
    expect(FRESH[39]).toBe(80);
  });
});

describe('the flicker detector', () => {
  const at = (tick: number, roles: Role[]): Allocation => ({
    tick,
    roles,
    since: roles.map(() => 0),
    rest: roles.map(() => 0),
    passed: roles.map(() => 0),
    sitUp: -1,
    bunchS: -1,
    members: roles.map(() => false),
  });

  it('passes a rider who goes to work every ten seconds (six in a minute) and fails one who goes every nine', () => {
    const run = (every: number): number => {
      const counter = createTacticsCounter();
      counter.update(at(0, ['ride']));
      for (let t = 1; t <= 120; t++) counter.update(at(t, [t % every === 0 ? 'chase' : 'ride']));
      return rollingMinuteMax(counter.result());
    };
    expect(run(10)).toBeLessThanOrEqual(6);
    expect(run(9)).toBeGreaterThan(6);
  });
});

describe('the allies-do-not-chase-allies detector', () => {
  it('flags a rider in a chase with an ally in the move, and no one else', () => {
    const race = {
      move: { move: { riders: ['diesel'] } },
      riders: [
        { profile: { id: 'you', ally: 'rose' }, brain: { intent: 'ride' } },
        { profile: { id: 'diesel', ally: 'teal' }, brain: { intent: 'ride' } },
        { profile: { id: 'limpet', ally: 'teal' }, brain: { intent: 'chase' } },
        { profile: { id: 'feather', ally: 'amber' }, brain: { intent: 'chase' } },
      ],
    } as never;
    expect(allyViolations(race, race)).toEqual(['limpet']);
  });
});

describe('the push left in a rider', () => {
  it('is seconds of pushing from these Legs, less for tired Legs, and none at the floor', () => {
    const fresh = pushSecondsLeft(newEffort(3));
    const tired = pushSecondsLeft({ ...newEffort(3), legs: 0.5 });
    expect(fresh).toBeGreaterThan(5);
    expect(tired).toBeLessThan(fresh);
    expect(pushSecondsLeft({ ...newEffort(3), legs: 0 })).toBe(0);
  });
});

describe('the player’s ally off', () => {
  it('keeps every intent of the table, and changes only what an ally of the player does in a block', () => {
    const table = playerAllyOff();
    expect(Object.keys(table).sort()).toEqual(Object.keys(INTENTS).sort());
    expect(table.block).not.toBe(INTENTS.block);
    expect(table.chase).toBe(INTENTS.chase);
  });
});

describe('one race of each kind, and the same twice', () => {
  it('a scanned race reports its flicker and its ally violations', () => {
    const a = scanRace('competent', 2, wind, 40);
    expect(a.violations).toEqual([]);
    expect(a.maxPerMinute).toBeLessThanOrEqual(6);
    expect(scanRace('competent', 2, wind, 40)).toEqual(a);
  }, 120000);

  it('a strategy race reports where the lab rider finished, paired seeds being the same race', () => {
    const a = strategyRace('competent', true, 2, wind);
    expect(a.place).toBeGreaterThanOrEqual(1);
    expect(a.place).toBeLessThanOrEqual(6);
    expect(strategyRace('competent', true, 2, wind)).toEqual(a);
  }, 120000);

  it('a chase costs the chaser Legs: from one state, the rider who works has fewer than the one who sits in', () => {
    const results = PINNED.slice(0, 6)
      .map((seed) => chaseCost(seed, wind))
      .filter((r) => r !== null);
    expect(results.length).toBeGreaterThan(0);
    for (const r of results) {
      expect(r!.legs.work).toBeLessThan(r!.legs.sit);
      expect(r!.pushLeft.work).toBeLessThan(r!.pushLeft.sit);
    }
  }, 240000);
});
