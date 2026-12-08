import { SLICE_MARKS } from '../test/sliceMarks';
import { describe, expect, it } from 'vitest';
import { DEFAULT_FIELD, fieldPlan, shippedRoster } from '../game/field';
import { GAME } from '../game/config';
import { courseDefinition, pieces } from '../track';
import { variedRoster } from './variation';

const FINISH = SLICE_MARKS.finish;
const SLICE = courseDefinition('slice');
/** The field the game ships: what a varied race starts from. */
const FIELD = fieldPlan();
const SHIPPED = shippedRoster(SLICE);

describe('variedRoster', () => {
  it('is the same for the same seed and different for another', () => {
    expect(variedRoster(5, SLICE)).toEqual(variedRoster(5, SLICE));
    expect(variedRoster(5, SLICE)).not.toEqual(variedRoster(6, SLICE));
  });

  it('keeps the player first and unchanged apart from the start slot', () => {
    for (let seed = 0; seed < 50; seed++) {
      const roster = variedRoster(seed, SLICE);
      expect(roster).toHaveLength(DEFAULT_FIELD);
      expect(roster.map((r) => r.id)).toEqual(FIELD.map((r) => r.id));
      const player = roster[0]!;
      expect(player.strength).toBe(1);
      expect(player.attacksAt).toEqual([]);
    }
  });

  it('jitters AI strength by at most 1.5%', () => {
    let moved = false;
    for (let seed = 0; seed < 100; seed++) {
      variedRoster(seed, SLICE).forEach((r, i) => {
        if (i === 0) return;
        const base = FIELD[i]!.strength;
        expect(Math.abs(r.strength / base - 1)).toBeLessThanOrEqual(0.015 + 1e-12);
        if (r.strength !== base) moved = true;
      });
    }
    expect(moved).toBe(true);
  });

  it('moves each attack point by at most 40 m, in order, with the sprint before the line', () => {
    for (let seed = 0; seed < 200; seed++) {
      variedRoster(seed, SLICE).forEach((r, i) => {
        const base = SHIPPED[i]!.attacksAt;
        expect(r.attacksAt).toHaveLength(base.length);
        r.attacksAt.forEach((at, k) => {
          expect(Math.abs(at - base[k]!)).toBeLessThanOrEqual(40 + 1e-9);
          if (k > 0) expect(at).toBeGreaterThan(r.attacksAt[k - 1]!);
        });
        if (r.attacksAt.length > 0) expect(r.attacksAt.at(-1)!).toBeLessThan(FINISH - 40);
      });
    }
  });

  it('always hands out each start slot exactly once, mostly near the usual order', () => {
    let player = 0;
    let identity = 0;
    const n = 400;
    for (let seed = 0; seed < n; seed++) {
      const roster = variedRoster(seed, SLICE);
      expect(roster.map((r) => r.slot).sort((a, b) => a - b)).toEqual(
        Array.from({ length: DEFAULT_FIELD }, (_, i) => i),
      );
      if (roster[0]!.slot === FIELD[0]!.slot) player++;
      if (roster.every((r, i) => r.slot === FIELD[i]!.slot)) identity++;
    }
    // Varied, but mostly small swaps: the player often keeps their slot, the grid rarely repeats.
    expect(player / n).toBeGreaterThan(0.25);
    expect(player / n).toBeLessThan(0.9);
    expect(identity / n).toBeLessThan(0.3);
  });
});

describe('variedRoster on a course with launch pads', () => {
  const winters = courseDefinition('winters');
  const pads = pieces(winters, 'pad');
  const target = (p: { from: number; to: number }): number =>
    (p.from + p.to) / 2 - GAME.pad.attackLead;

  it('keeps every attack in reach of a pad on that pad after the +/-40 m jitter', () => {
    let reaching = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const roster = variedRoster(seed, winters);
      const rookie = roster.find((r) => r.id === 'rookie')!;
      expect(rookie.attacksAt[0], `seed ${seed}`).toBe(target(pads[2]!));
      for (const rider of roster)
        for (const p of pads)
          for (const a of rider.attacksAt.filter((x) => x >= p.from - 150 && x <= p.to)) {
            reaching++;
            expect(a, `${rider.id} seed ${seed}`).toBe(target(p));
          }
    }
    expect(reaching).toBeGreaterThanOrEqual(300);
  });

  it('still jitters the attacks that no pad reaches, and keeps each script the same length', () => {
    const shipped = shippedRoster(winters);
    const roster = variedRoster(7, winters);
    roster.forEach((r, i) => expect(r.attacksAt).toHaveLength(shipped[i]!.attacksAt.length));
    const feather = roster.find((r) => r.id === 'feather')!;
    expect(feather.attacksAt).not.toEqual(shipped.find((r) => r.id === 'feather')!.attacksAt);
  });
});
