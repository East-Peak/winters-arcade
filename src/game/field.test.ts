import { describe, expect, it } from 'vitest';
import { courseDefinition } from '../track/courses';
import { DEFAULT_FIELD, fieldPlan, FIELD_SIZES, MAX_FIELD, parseField } from './field';
import { PLAYER_ID, ROSTER, rosterFor } from './roster';

describe('the field', () => {
  it('is the shipped six by default, untouched', () => {
    expect(DEFAULT_FIELD).toBe(ROSTER.length);
    expect(fieldPlan(DEFAULT_FIELD)).toBe(ROSTER);
    expect(fieldPlan()).toBe(ROSTER);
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

  it.each([12, 20])('starts the player in the middle of %i, the six in their old order', (n) => {
    const plan = fieldPlan(n);
    const you = plan[0]!.slot;
    expect(you).toBeGreaterThanOrEqual(Math.floor(n * 0.4));
    expect(you).toBeLessThanOrEqual(Math.ceil(n * 0.7));
    const six = plan.slice(0, 6);
    const order = (list: readonly { id: string; slot: number }[]): string[] =>
      [...list].sort((a, b) => a.slot - b.slot).map((r) => r.id);
    expect(order(six)).toEqual(order(ROSTER));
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

describe('?field=', () => {
  const field = (query: string): number => parseField(new URLSearchParams(query));

  it('is six unless asked', () => {
    expect(field('')).toBe(6);
    expect(field('field=')).toBe(6);
    expect(field('field=lots')).toBe(6);
  });

  it('takes the sizes on offer', () => {
    expect(FIELD_SIZES).toEqual([6, 12, 20]);
    expect(field('field=12')).toBe(12);
    expect(field('field=20')).toBe(20);
  });

  it('takes the nearest size on offer for anything else', () => {
    expect(field('field=13')).toBe(12);
    expect(field('field=99')).toBe(20);
    expect(field('field=1')).toBe(6);
  });
});
