import { expect, it } from 'vitest';
import { refDisplay } from './refDisplay';

it.each([
  [16, -0.5, 'APPROACHING'],
  [16.01, -0.5, 'CLEAR'],
  [-61, 0.5, 'APPROACHING'],
  [-61.01, 0.5, 'CLEAR'],
  [15, 0, 'WATCHING'],
  [-60, 0, 'WATCHING'],
  [20, 1, 'CLEAR'],
  [-65, -1, 'CLEAR'],
] as const)(
  'maps offset %s velocity %s to the two-second display %s',
  (offset, velocity, state) => {
    expect(refDisplay('gamble', offset, velocity, 0, 0)?.state).toBe(state);
  },
);
it('keeps classic off, lesson under 300m, and road danger only over paint while watched', () => {
  expect(refDisplay(undefined, 0, 0, -1, 0)).toBeUndefined();
  expect(refDisplay('classic', 0, 0, -1, 0)).toBeUndefined();
  expect(refDisplay('gamble', 0, 0, 0.22, 299.99)).toMatchObject({ danger: true, lesson: true });
  expect(refDisplay('gamble', 0, 0, 0.221, 300)).toMatchObject({ danger: false, lesson: false });
  expect(refDisplay('gamble', 20, -3, -1, 300)?.danger).toBe(false);
  expect(refDisplay('gamble', -20, 2, -0.1, 300)).toMatchObject({
    direction: 'BEHIND',
    motion: 'CLOSING',
    danger: true,
  });
});

it.each([-1, -0.221, -0.079, 0, 0.079, 0.221, 1])(
  'leaves paint yellow when tire d=%s is off both stripes',
  (d) => {
    expect(refDisplay('gamble', 0, 0, d, 500)?.danger).toBe(false);
  },
);
it.each([-0.22, -0.08, 0.08, 0.22])('tints either paint stripe at d=%s while watching', (d) => {
  expect(refDisplay('gamble', 0, 0, d, 500)?.danger).toBe(true);
});
