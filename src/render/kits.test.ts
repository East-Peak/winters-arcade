import { describe, expect, it } from 'vitest';
import { fieldPlan, MAX_FIELD } from '../game/field';
import { ROSTER } from '../game/roster';
import { colorDistance, kitsFor, TEAM_JERSEYS } from './kits';
import { KITS } from './palette';

const field = fieldPlan(MAX_FIELD);
const kits = kitsFor(field);

describe('kits for a field', () => {
  it('are the six kits for the six, as they were', () => {
    expect(kitsFor(ROSTER)).toEqual(KITS);
    expect(kits.slice(0, 6)).toEqual(KITS);
    expect(kitsFor(fieldPlan(12)).slice(0, 6)).toEqual(KITS);
  });

  it('are one for every rider', () => {
    expect(kits).toHaveLength(MAX_FIELD);
    expect(kitsFor(fieldPlan(12))).toHaveLength(12);
  });

  it('are one jersey color for each alliance, and a different one for each other alliance', () => {
    field.forEach((a, i) => {
      field.forEach((b, j) => {
        if (i === j) return;
        expect(kits[i]!.jersey === kits[j]!.jersey, `${a.id} and ${b.id}`).toBe(a.ally === b.ally);
      });
    });
  });

  it('give a rider the same kit in a field of twelve as in a field of twenty', () => {
    expect(kitsFor(fieldPlan(12))).toEqual(kits.slice(0, 12));
  });

  it('keep two allies tellable apart by helmet and shorts', () => {
    field.forEach((a, i) => {
      field.forEach((b, j) => {
        if (i >= j || a.ally !== b.ally) return;
        expect(colorDistance(kits[i]!.helmet, kits[j]!.helmet), `${a.id}, ${b.id}`).toBeGreaterThan(
          30,
        );
        expect(kits[i]!.shorts, `${a.id}, ${b.id}`).not.toBe(kits[j]!.shorts);
      });
    });
  });

  it('are twenty different looks', () => {
    const look = (k: (typeof kits)[number]): string => `${k.jersey}/${k.shorts}/${k.helmet}`;
    expect(new Set(kits.map(look)).size).toBe(MAX_FIELD);
  });

  it('keep every jersey readable apart from every other jersey, and off the tarmac', () => {
    const jerseys = [...new Set(kits.map((k) => k.jersey))];
    expect(jerseys).toHaveLength(MAX_FIELD / 2);
    jerseys.forEach((a, i) => {
      // The road is what a rider is seen against.
      expect(colorDistance(a, 0x58545a), a.toString(16)).toBeGreaterThan(40);
      jerseys.forEach((b, j) => {
        if (i < j) {
          expect(colorDistance(a, b), `${a.toString(16)} ${b.toString(16)}`).toBeGreaterThan(40);
        }
      });
    });
  });

  it('set every helmet off from its own jersey (the race panel draws one under the other)', () => {
    kits.slice(6).forEach((kit, i) => {
      expect(colorDistance(kit.helmet, kit.jersey), field[i + 6]!.id).toBeGreaterThan(30);
    });
  });

  it('name a jersey for every alliance a reserve rides in', () => {
    for (const rider of field.slice(6)) expect(TEAM_JERSEYS[rider.ally!], rider.id).toBeDefined();
  });

  it('dress a rider with no alliance in the kit of their place, as before', () => {
    const loners: { ally?: string }[] = ROSTER.map(() => ({}));
    expect(kitsFor(loners)).toEqual(KITS);
  });
});
