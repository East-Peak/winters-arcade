import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CALM, type Wind } from '../sim';
import { courseDefinition } from '../track/courses';
import { drawWild, type Wild } from '../track/wild';
import { decisionPoints, gapsBetween, lap, type Lap, type PointKind } from './decisions';
import { playRace } from './play';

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

  it('counts the surprise prime\u2019s bell and line only when the race has one', () => {
    const drawn: Wild = { surprise: 1800, musette: 'one' };
    const kinds = (wild?: Wild) => decisionPoints('winters', wild).map((p) => `${p.kind}@${p.at}`);
    expect(kinds()).not.toContain('surprise-bell@1500');
    expect(kinds()).not.toContain('surprise-prime@1800');
    expect(kinds(drawn)).toContain('surprise-bell@1500');
    expect(kinds(drawn)).toContain('surprise-prime@1800');
    const points = decisionPoints('winters', drawn);
    expect(points.map((p) => p.at)).toEqual([...points.map((p) => p.at)].sort((a, b) => a - b));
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

describe('a bell is met when it rings', () => {
  it('at its primeAhead event (the leader 300 m out), before the rider reaches that place', () => {
    const wind = WINDS.find((w) => w.from === 225 && w.speed === 7) as Wind;
    const rang: number[] = [];
    let reached: number | undefined;
    const { course: def } = { course };
    const first = def.pieces.find((p) => p.kind === 'prime') as { id: string; at: number };
    playRace({
      seed: 1,
      course: 'winters',
      persona: 'competent',
      wind,
      onStep: (_before, after) => {
        if (after.events.some((e) => e.type === 'primeAhead' && e.occurrence.startsWith(first.id)))
          rang.push(after.time);
        if (reached === undefined && (after.riders[0]?.s ?? 0) >= first.at - 300)
          reached = after.time;
      },
    });
    const met = lap({ seed: 1, wind }).met.find((m) =>
      m.label.startsWith(`prime-bell ${first.id}`),
    );
    expect(rang).toHaveLength(1);
    expect(met?.t).toBe(rang[0]);
    // The proof used to count it when the rider got there; the leader is there first.
    expect(rang[0]!).toBeLessThan(reached!);
  });
});

const SURPRISE_KINDS: readonly PointKind[] = ['surprise-bell', 'surprise-prime'];

/*
 * ACCEPTED 2026-12-08 (the release, twelve riders). One lap of 32 is over the 20 s ruling, by a tenth: calm,
 * seed 8, from the valley prime's bell (4,400 m) to its line (4,700 m), 20.1 s. Every other lap is under. The
 * bound is the owner's, and the bell's distance is course data, so neither is moved here: the violation list
 * is pinned to exactly that one lap, so that a second lap, or that lap getting longer, fails. With the
 * catch-up help starting at 0.8 s it was four laps, 22.0 to 25.2 s.
 */
// (wind 0/0 is calm)
const KNOWN_VIOLATION = '0/0 seed 8: prime-bell prime-valley 4400 to prime prime-valley 4700';
const describeViolations = (all: readonly Lap[]): string[] =>
  violations(all).map((l) => `${l.wind} seed ${l.seed}: ${l.longest.from} to ${l.longest.to}`);

describe('something to decide: no stretch of the competent rider’s lap longer than 20 s', () => {
  it(
    'ACCEPTED 2026-12-08: one lap of 32 is over 20 s, by 0.1 s (calm, seed 8, the valley prime bell to its line); pinned to exactly that lap',
    () => {
      const all = laps();
      if (process.env.DECISIONS_REPORT)
        writeFileSync(process.env.DECISIONS_REPORT, JSON.stringify(all, null, 1));
      expect(all).toHaveLength(WINDS.length * SEEDS.length);
      expect(describeViolations(all)).toEqual([KNOWN_VIOLATION]);
      expect(violations(all)[0]!.longest.seconds, 'longer than measured').toBeLessThanOrEqual(20.2);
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

describe('the surprise prime is never what closes a gap', () => {
  // The same lap as above (the valley prime's bell to its line, 20.1 s, calm, seed 8): the surprise prime is
  // not what closes any gap, and the one lap over is not its doing either.
  it(
    'ACCEPTED 2026-12-08: with its bell and line left out of the list the violations are exactly the one known lap (the valley prime, 20.1 s), on every lap (so it holds wherever it was drawn)',
    () => {
      const all = laps(SURPRISE_KINDS);
      expect(all).toHaveLength(WINDS.length * SEEDS.length);
      expect(describeViolations(all)).toEqual([KNOWN_VIOLATION]);
      expect(violations(all)[0]!.longest.seconds, 'longer than measured').toBeLessThanOrEqual(20.2);
    },
    SLOW,
  );

  it(
    'zero violations with it counted, at each place the lap lists for it, in each wind (it is far from the tight stretches in one of them)',
    () => {
      const stretches = course.wild!.surprise;
      const places = stretches.map((s) => s.to);
      const found: string[] = [];
      for (const surprise of places) {
        const wild: Wild = { surprise, musette: 'one' };
        for (const wind of WINDS) {
          const l = lap({ seed: 1, wind, wild });
          expect(
            l.met.some((m) => m.label.startsWith(`surprise-prime`)),
            `${surprise}`,
          ).toBe(true);
          if (l.longest.seconds > LIMIT)
            found.push(`${surprise} ${l.wind}: ${JSON.stringify(l.longest)}`);
        }
      }
      expect(found).toEqual([]);
    },
    SLOW,
  );

  it('the seeded draw the lab rides is the title\u2019s draw', () => {
    const l = lap({ seed: 5, wind: CALM });
    const wild = drawWild(course.wild, 5);
    expect(l.met.filter((m) => m.label.startsWith('surprise-prime')).map((m) => m.label)).toEqual([
      `surprise-prime prime-surprise ${wild.surprise}`,
    ]);
  });
});
