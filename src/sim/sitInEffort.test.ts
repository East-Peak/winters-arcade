import { expect, it } from 'vitest';
import { sitInRate } from './sitInEffort';

it('refills sheltered tempo legs in the same order as legacy Ease (17 seconds)', () => {
  expect(1 / sitInRate(0.5)).toBeGreaterThan(12);
  expect(1 / sitInRate(0.5)).toBeLessThan(30);
  expect(sitInRate(1)).toBe(0);
});
it('charges slowly for tempo overload and today’s drain for deliberate Push', () => {
  expect(sitInRate(1.15)).toBeLessThan(0);
  expect(sitInRate(1.15)).toBeGreaterThan(-0.003);
  expect(sitInRate(1.35)).toBeCloseTo(-0.075);
  expect(sitInRate(1.35, 1.2)).toBeCloseTo(-0.075 / 1.2);
});
it('does not charge a second unbounded legs bill for already limited matches', () => {
  expect(sitInRate(2.8)).toBeCloseTo(sitInRate(1.35));
});

it('makes sustained hill tempo a small but measurable cost: three points per minute', () => {
  expect(sitInRate(1.05)).toBeCloseTo(-0.0005, 8);
});

it('retains today’s Push savings in full shelter', () => {
  expect(sitInRate(1.35, 1, 0.85)).toBeCloseTo(-0.045, 10);
});

it('keeps zero-power recovery near legacy Ease rather than rewarding repeated forced braking', () => {
  expect(sitInRate(0)).toBeCloseTo(0.065, 8);
});

it('refills in under 25 seconds at the small deficit of sheltered pack tempo', () => {
  expect(1 / sitInRate(0.98)).toBeLessThan(25);
});
