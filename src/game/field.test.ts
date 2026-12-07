import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import { courseDefinition } from '../track/courses';
import { createRace } from './race';
import {
  DEFAULT_FIELD,
  fieldPlan,
  FIELD_SIZES,
  MAX_FIELD,
  MIN_FIELD,
  parseField,
  shippedRoster,
  bestsKey,
  riderCount,
} from './field';
import { PLAYER_ID, ROSTER, rosterFor } from './roster';

describe('the field', () => {
  it('is twelve riders by default', () => {
    expect(DEFAULT_FIELD).toBe(12);
    expect(fieldPlan()).toEqual(fieldPlan(12));
    expect(fieldPlan()).toHaveLength(12);
  });

  it('is what a race is ridden with unless it is given a roster', () => {
    const track = loadTrack('slice');
    expect(shippedRoster(track.course).map((r) => r.id)).toEqual(fieldPlan(12).map((r) => r.id));
    expect(createRace(track).riders).toHaveLength(12);
  });

  it('keeps the six of the roster as the smallest field, untouched', () => {
    expect(MIN_FIELD).toBe(ROSTER.length);
    expect(fieldPlan(MIN_FIELD)).toBe(ROSTER);
  });

  it.each([8, 12, 20])(
    'has %i riders, the six first and the player at the head of the list',
    (n) => {
      const plan = fieldPlan(n);
      expect(plan).toHaveLength(n);
      expect(plan[0]?.id).toBe(PLAYER_ID);
      expect(plan.slice(0, 6).map((r) => r.id)).toEqual(ROSTER.map((r) => r.id));
    },
  );

  it('goes up to twenty, two at a time', () => {
    expect(MAX_FIELD).toBe(20);
    expect(() => fieldPlan(22)).toThrow(RangeError);
    expect(() => fieldPlan(7)).toThrow(RangeError);
    expect(() => fieldPlan(4)).toThrow(RangeError);
  });

  it.each([12, 20])('gives each of %i riders their own id, name and start slot', (n) => {
    const plan = fieldPlan(n);
    expect(new Set(plan.map((r) => r.id)).size).toBe(n);
    expect(new Set(plan.map((r) => r.name)).size).toBe(n);
    expect([...plan.map((r) => r.slot)].sort((a, b) => a - b)).toEqual(
      Array.from({ length: n }, (_, i) => i),
    );
  });

  it.each([12, 20])('starts the player in the middle of %i', (n) => {
    const you = fieldPlan(n)[0]!.slot;
    expect(you).toBeGreaterThanOrEqual(Math.floor(n * 0.4));
    expect(you).toBeLessThanOrEqual(Math.ceil(n * 0.7));
  });

  it('lines the riders up in the order of their own `start`, front to back, whatever the size', () => {
    for (const n of [8, 12, 20]) {
      const plan = fieldPlan(n);
      const byStart = [...plan].sort((a, b) => (a.start ?? NaN) - (b.start ?? NaN));
      const bySlot = [...plan].sort((a, b) => a.slot - b.slot);
      expect(
        bySlot.map((r) => r.id),
        String(n),
      ).toEqual(byStart.map((r) => r.id));
    }
  });

  it('gives every rider a start between 0 and 1 that no other rider shares', () => {
    const starts = fieldPlan(MAX_FIELD).map((r) => r.start);
    for (const start of starts) {
      expect(start).toBeGreaterThan(0);
      expect(start).toBeLessThan(1);
    }
    expect(new Set(starts).size).toBe(MAX_FIELD);
  });

  it('leaves the six exactly as they ride alone: the start is for a bigger field only', () => {
    expect(fieldPlan(MIN_FIELD).map((r) => r.slot)).toEqual(ROSTER.map((r) => r.slot));
    expect([...ROSTER].map((r) => r.slot).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('keeps the new riders inside the six’s range of strength, each with a plan and a sprint', () => {
    const strengths = ROSTER.slice(1).map((r) => r.strength);
    for (const rider of fieldPlan(MAX_FIELD).slice(6)) {
      expect(rider.strength, rider.id).toBeGreaterThanOrEqual(Math.min(...strengths));
      expect(rider.strength, rider.id).toBeLessThanOrEqual(Math.max(...strengths));
      expect(rider.lane, rider.id).toBeGreaterThanOrEqual(0.7);
      expect(rider.lane, rider.id).toBeLessThanOrEqual(3.3);
      expect(rider.tactics, rider.id).toBeDefined();
      expect(rider.attackFrom.at(-1), rider.id).toBe('line');
      expect(rider.attackFrom, rider.id).toHaveLength(rider.attackBy.length);
      expect(rider.name.length, rider.id).toBeLessThanOrEqual(13);
    }
  });

  it.each([12, 20])('pairs every one of %i riders with exactly one ally', (n) => {
    const plan = fieldPlan(n);
    for (const rider of plan) {
      expect(rider.ally, rider.id).toBeDefined();
      expect(
        plan.filter((r) => r.ally === rider.ally),
        rider.id,
      ).toHaveLength(2);
    }
  });

  it('rides any course: attacks placed in order, short of the line', () => {
    for (const id of ['winters', 'slice'] as const) {
      const course = courseDefinition(id);
      for (const rider of rosterFor(course, fieldPlan(MAX_FIELD))) {
        const sorted = [...rider.attacksAt].sort((a, b) => a - b);
        expect(rider.attacksAt, rider.id).toEqual(sorted);
      }
    }
  });
});

describe('how a course says how many ride', () => {
  it('fills the count into a blurb, in words, for any size of field', () => {
    expect(riderCount('Ninety seconds. {riders} riders. One referee.', 12)).toBe(
      'Ninety seconds. Twelve riders. One referee.',
    );
    expect(riderCount('{riders} riders.', 6)).toBe('Six riders.');
    expect(riderCount('{riders} riders.', 20)).toBe('Twenty riders.');
    expect(FIELD_SIZES.map((n) => riderCount('{riders}', n))).toEqual(['Six', 'Twelve', 'Twenty']);
  });

  it('is what every course of the game says, so no blurb carries a number of its own', () => {
    for (const id of ['winters', 'slice'] as const) {
      const { blurb } = courseDefinition(id).labels;
      expect(blurb, id).toContain('{riders} riders');
      expect(riderCount(blurb, DEFAULT_FIELD), id).toContain('Twelve riders');
    }
  });
});

describe('the best times of a field', () => {
  it("keep the six's own store, as ever, and a store apart for every other size", () => {
    expect(bestsKey(6)).toBe('winters-arcade.bests');
    expect(bestsKey(12)).toBe('winters-arcade.bests.field12');
    expect(bestsKey(20)).toBe('winters-arcade.bests.field20');
  });
});

describe('?field=', () => {
  const field = (query: string): number => parseField(new URLSearchParams(query));

  it('is twelve unless asked', () => {
    expect(field('')).toBe(12);
    expect(field('field=')).toBe(12);
    expect(field('field=lots')).toBe(12);
  });

  it('takes the sizes on offer', () => {
    expect(FIELD_SIZES).toEqual([6, 12, 20]);
    expect(field('field=6')).toBe(6);
    expect(field('field=12')).toBe(12);
    expect(field('field=20')).toBe(20);
  });

  it('takes the nearest size on offer for anything else', () => {
    expect(field('field=13')).toBe(12);
    expect(field('field=99')).toBe(20);
    expect(field('field=1')).toBe(6);
  });
});
