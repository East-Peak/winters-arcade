import { expect, it } from 'vitest';
import { calendar, validateCalendar } from './calendar';
import { racePresentation, bannerLayout } from './presentation';
import { ringFor } from '../courseRing/ringFor';

it('uses bring-it-back copy without inventing a promoter', () => {
  for (const race of calendar.filter((r) => r.group === 'bring-it-back')) {
    expect(race.promoter).not.toBe('Bring it back');
    expect(racePresentation(race, null).banner).toBe('BRING IT BACK');
    if (!race.promoter) expect(racePresentation(race, null).place).toBe(race.place ?? '');
  }
  expect(() => validateCalendar([{ ...calendar[0], promoter: 'Bring it back' }])).toThrow();
});
it('preserves the official Helen Pool name', () => {
  expect(calendar.find((r) => r.id === 'helen-pool-fourth-of-july-criterium')?.name).toBe(
    'Helen Pool 4th of July Criterium',
  );
});
it.each([
  ['cantua-creek-road-race', 'OUT AND BACK'],
  ['copper-valley-circuit-race', 'OUT AND BACK'],
  ['mount-hamilton-classic', 'POINT TO POINT'],
  ['pine-flat-road-race', 'POINT TO POINT'],
])('exposes the non-loop shape for %s beside its type', (id, tag) => {
  const race = calendar.find((r) => r.id === id)!;
  expect(racePresentation(race, ringFor(race.ringId!)).tags).toEqual([
    race.kind === 'criterium' ? 'CRIT' : race.kind!.toUpperCase(),
    tag,
  ]);
});
it.each([
  [296, 150],
  [366, 200],
  [350, 170],
  [500, 340],
])('bounds the rotated banner in the lower half of a %sx%s outline', (width, height) => {
  const b = bannerLayout(width!, height!);
  const halfH = (Math.abs(Math.sin(b.angle)) * b.width + Math.cos(b.angle) * b.height) / 2;
  const halfW = (Math.cos(b.angle) * b.width + Math.abs(Math.sin(b.angle)) * b.height) / 2;
  expect(b.y - halfH).toBeGreaterThanOrEqual(height! / 2);
  expect(b.y + halfH + 5).toBeLessThan(height!);
  expect(halfW + 2).toBeLessThan(width! / 2);
});
