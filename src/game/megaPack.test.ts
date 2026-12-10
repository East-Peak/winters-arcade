import { courseDefinition } from '../track/courses';
const crit = {
  ...courseDefinition('winters'),
  id: 'cats-hill-classic',
  kind: 'criterium' as const,
};
import { AI } from './ai';
import { describe, expect, it } from 'vitest';
import { fieldPlan } from './field';
import { megaFieldSize, megaPack, packLanes, fieldBlurb } from './megaPack';
import { gridSpot } from './grid';

const desktop = { touch: false, width: 1280 };
describe('Cats Hill experimental mega pack', () => {
  it('accepts only explicit 30/40 on Cats Hill desktop, otherwise keeps the shipped field', () => {
    for (const size of [30, 40]) {
      const params = new URLSearchParams(`field=${size}`);
      expect(megaFieldSize(params, 'cats-hill-classic', desktop)).toBe(size);
      expect(megaFieldSize(params, 'winters', desktop)).toBe(12);
      expect(megaFieldSize(params, 'cats-hill-classic', { ...desktop, touch: true })).toBe(12);
      expect(megaFieldSize(params, 'cats-hill-classic', { ...desktop, width: 767 })).toBe(12);
    }
    expect(megaFieldSize(new URLSearchParams(), 'cats-hill-classic', desktop)).toBe(12);
    expect(megaFieldSize(new URLSearchParams('field=20'), 'winters', desktop)).toBe(20);
  });
  it('does not raise the ordinary field limit', () => {
    expect(() => fieldPlan(30)).toThrow();
    expect(() => fieldPlan(40)).toThrow();
    expect(() => fieldPlan(32, { megaPack: true })).toThrow();
  });
  it.each([30, 40])('generates %i deterministic unique bounded rivals and a full grid', (size) => {
    const original = JSON.stringify(fieldPlan(20));
    const field = fieldPlan(size, { megaPack: true });
    expect(field).toEqual(fieldPlan(size, { megaPack: true }));
    expect(field).toHaveLength(size);
    expect(field[0]?.id).toBe('you');
    expect(new Set(field.map((r) => r.id)).size).toBe(size);
    expect(new Set(field.map((r) => r.slot)).size).toBe(size);
    for (const [i, r] of field.slice(20).entries()) {
      expect(r.name).toBe(`Rider ${i + 21}`);
      expect(r.placeholder).toBe(true);
      expect(r.strength).toBeGreaterThanOrEqual(1.019);
      expect(r.strength).toBeLessThanOrEqual(1.097);
    }
    const extraSlots = field.slice(20).map((r) => r.slot);
    expect(Math.min(...extraSlots)).toBeLessThan(size / 3);
    expect(Math.max(...extraSlots)).toBeGreaterThan((size * 2) / 3);
    expect(JSON.stringify(fieldPlan(20))).toBe(original);
    const spots = field.map((r) => gridSpot(r.slot, size, { leaderS: 26, rowGap: 3 }, true));
    expect(new Set(spots.map((s) => s.d)).size).toBe(8);
    expect(Math.min(...spots.map((s) => s.s))).toBeGreaterThanOrEqual(0);
    expect(Math.min(...spots.map((s) => s.d))).toBe(-2.8);
    expect(Math.max(...spots.map((s) => s.d))).toBeCloseTo(2.8);
    for (const a of spots)
      for (const b of spots) {
        if (a !== b) expect(Math.abs(a.d - b.d) >= 0.5 || Math.abs(a.s - b.s) >= 2.3).toBe(true);
      }
    expect(megaPack('cats-hill-classic', size)).toBe(true);
    expect(packLanes(crit, size)).toEqual({ min: -2.8, max: 2.8 });
    expect(packLanes({ ...crit, id: 'winters' }, size)).toEqual({ min: 0.7, max: 3.3 });
  });
});

it('keeps the lab’s live lane overrides on the legacy path', () => {
  const before = AI.laneMin;
  try {
    Object.assign(AI, { laneMin: 0.9 });
    expect(packLanes(crit, 12).min).toBe(0.9);
  } finally {
    Object.assign(AI, { laneMin: before });
  }
});

it('labels experimental capacity honestly even if a new race falls back to twelve', () => {
  for (const size of [12, 40]) {
    expect(fieldBlurb('{riders} riders.', 'cats-hill-classic', size, 40)).toBe('Up to 40 riders.');
  }
  expect(fieldBlurb('{riders} riders.', 'winters', 12, 40)).toBe('Twelve riders.');
  expect(fieldBlurb('{riders} riders.', 'cats-hill-classic', 12, 12)).toBe('Twelve riders.');
});
