import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CALM, type Wind } from '../sim';
import { courseDefinition } from '../track/courses';
import { decisionPoints, gapsBetween, lap, type Lap, type PointKind } from './decisions';

/**
 * Goal B3, "something to decide" (ruling 5): a gate with zero violations. On the competent
 * persona's lap in calm and each of the course's three winds, over several seeds, no gap between
 * two decision points, from the start to the finish (first and last gap included), may exceed 20 s.
 * The control: the same measure with the cups left out of the list, and again with the pads and
 * primes left out, must show a violation. With DECISIONS_REPORT set to a path the laps are
 * written there as JSON.
 */
const course = courseDefinition('winters');
const WINDS: readonly Wind[] = [CALM, ...course.winds.map((o) => o.wind)];
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
const LIMIT = 20;
const SLOW = 600_000;

const ridden = new Map<string, Lap[]>();
/** Every (wind, seed) lap for a measure; ridden once per measure. */
function laps(without: readonly PointKind[] = []): Lap[] {
  const key = without.join(',');
  let found = ridden.get(key);
  if (!found) {
    found = WINDS.flatMap((wind) => SEEDS.map((seed) => lap({ seed, wind, without })));
    ridden.set(key, found);
  }
  return found;
}
const violations = (all: readonly Lap[]): Lap[] => all.filter((l) => l.longest.seconds > LIMIT);

describe('the measure', () => {
  it('gaps run from the start to the first point and from the last point to the finish', () => {
    const gaps = gapsBetween(
      [
        { label: 'a', t: 4 },
        { label: 'b', t: 10 },
      ],
      31,
    );
    expect(gaps.map((g) => [g.from, g.to, g.seconds])).toEqual([
      ['start', 'a', 4],
      ['a', 'b', 6],
      ['b', 'finish', 21],
    ]);
  });

  it('lists every kind of decision point on the lap, in road order, and not the crosswind banner', () => {
    const points = decisionPoints('winters');
    const kinds = new Set(points.map((p) => p.kind));
    expect([...kinds].sort()).toEqual(
      ['bales', 'cup', 'feed', 'kite', 'kom', 'pad', 'prime', 'prime-bell'].sort(),
    );
    expect(points.map((p) => p.at)).toEqual([...points.map((p) => p.at)].sort((a, b) => a - b));
    expect(points.filter((p) => p.kind === 'prime-bell')).toHaveLength(2);
  });
});

describe('something to decide: no stretch of the competent rider’s lap longer than 20 s', () => {
  it(
    'zero violations over calm and the three winds, several seeds',
    () => {
      const all = laps();
      if (process.env.DECISIONS_REPORT)
        writeFileSync(process.env.DECISIONS_REPORT, JSON.stringify(all, null, 1));
      expect(all).toHaveLength(WINDS.length * SEEDS.length);
      expect(
        violations(all).map((l) => `${l.wind} seed ${l.seed}: ${JSON.stringify(l.longest)}`),
      ).toEqual([]);
    },
    SLOW,
  );

  it(
    'control: without the cups in the list the same laps have a gap over 20 s',
    () => {
      expect(violations(laps(['cup'])).length).toBeGreaterThan(0);
    },
    SLOW,
  );

  it(
    'control: without the pads and the primes in the list the same laps have a gap over 20 s',
    () => {
      expect(violations(laps(['pad', 'prime-bell', 'prime'])).length).toBeGreaterThan(0);
    },
    SLOW,
  );
});
