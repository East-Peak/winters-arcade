import { expect, it } from 'vitest';
import { cooperationSpeed } from './cooperationSpeed';
it('makes sharing the wind sustainably faster than solo riding', () => {
  const solo = cooperationSpeed(1, 'cruise');
  const rows = [1, 2, 3, 4, 6, 8].map((n) => cooperationSpeed(n));
  const fixed = cooperationSpeed(4, 'fixed');

  expect(rows[3]!.speed).toBeGreaterThan(solo.speed + 1);
  expect(rows[3]!.pullers).toBe(4);
  expect(rows[1]!.speed).toBeGreaterThan(solo.speed);
  for (const row of rows) {
    expect(row.finished).toBe(false);
    expect(row.spread).toBeLessThan(30);
    expect(row.splitSeconds).toBe(0);
  }
  expect(rows[3]!.speed).toBeGreaterThan(rows[1]!.speed + 0.5);
  expect(rows[5]!.pullers).toBe(8);
  expect(fixed.fixedFrontShare).toBeGreaterThan(0.99);
  expect(rows[3]!.speed).toBeGreaterThan(fixed.speed + 0.5);
}, 20000);
