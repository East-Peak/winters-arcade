import { describe, expect, it } from 'vitest';
import { STYLES, isStyle, renderStyleTable, styleRows, type StyleId } from './styles';
import { playRace, type RaceRecord } from './play';
import { raceSeed } from './plan';
import { fakeRecord } from './testRecords';
import type { CourseId } from '../track/course';

const RACES_TIMEOUT = 60_000;
const SEEDS = Array.from({ length: 6 }, (_, i) => raceSeed(1, i));
const ride = (style: StyleId, seed: number): RaceRecord => playRace({ seed, persona: style });

describe('the riding styles', () => {
  it('are the honest baseline and three scripted exploit probes', () => {
    expect([...STYLES]).toEqual(['honest', 'shelter-crosser', 'wheel-sucker', 'attacker']);
    for (const style of STYLES) expect(isStyle(style)).toBe(true);
    expect(isStyle('competent')).toBe(false);
  });

  it(
    'each plays a whole race through the real sim and is classified',
    () => {
      for (const style of STYLES) {
        const r = ride(style, SEEDS[0] as number);
        expect(r.persona).toBe(style);
        expect(r.timedOut).toBe(false);
        expect(['finished', 'dq']).toContain(r.status);
      }
    },
    RACES_TIMEOUT,
  );

  it(
    'ride the way they are named',
    () => {
      const all = (style: StyleId) => SEEDS.map((seed) => ride(style, seed));
      const sum = (rs: RaceRecord[], pick: (r: RaceRecord) => number) =>
        rs.reduce((s, r) => s + pick(r), 0);
      const honest = all('honest');
      const crosser = all('shelter-crosser');
      const sucker = all('wheel-sucker');
      const attacker = all('attacker');
      // The honest rider keeps off the line; the crosser lives over it.
      expect(sum(honest, (r) => r.lineSec)).toBeLessThan(sum(crosser, (r) => r.lineSec) / 3);
      // The wheel-sucker spends its race sheltered and does not push until the end.
      expect(sum(sucker, (r) => r.windSec)).toBeLessThan(sum(honest, (r) => r.windSec));
      expect(sum(sucker, (r) => r.pushSec)).toBeLessThan(sum(honest, (r) => r.pushSec));
      // The attacker burns its boosts early and often.
      expect(sum(attacker, (r) => r.boosts[0] as number)).toBeGreaterThan(
        sum(honest, (r) => r.boosts[0] as number),
      );
    },
    RACES_TIMEOUT,
  );
});

describe('what must hold after the ref listens to the radio', () => {
  /** Measured (100 races, seed 1): 96 % on the slice and 100 % on the full lap were disqualified. */
  const MIN_CROSSER_DQ = 0.8;
  /** Twice the fair share of one rider in six. Measured worst, outside the known exploit below: 9 %. */
  const MAX_WIN_RATE = 0.35;
  const FIELD: readonly (readonly [CourseId, number])[] = [
    ['slice', 24],
    ['winters', 10],
  ];
  const races = (course: CourseId, n: number, style: StyleId): RaceRecord[] =>
    Array.from({ length: n }, (_, i) => playRace({ seed: raceSeed(7, i), persona: style, course }));
  const mean = (xs: readonly number[]): number => xs.reduce((s, x) => s + x, 0) / xs.length;

  for (const [course, n] of FIELD) {
    it(
      `${course}: the line-crosser is disqualified in most races and never out-places the honest rider`,
      () => {
        const crosser = races(course, n, 'shelter-crosser');
        const honest = races(course, n, 'honest');
        expect(mean(crosser.map((r) => (r.status === 'dq' ? 1 : 0)))).toBeGreaterThanOrEqual(
          MIN_CROSSER_DQ,
        );
        expect(mean(crosser.map((r) => r.place))).toBeGreaterThan(mean(honest.map((r) => r.place)));
        expect(Math.max(...crosser.map((r) => r.lineSec))).toBeGreaterThan(0);
      },
      RACES_TIMEOUT * 2,
    );

    for (const style of ['shelter-crosser', 'wheel-sucker'] as const) {
      it(
        `${course}: ${style} wins no more than its share`,
        () => {
          const won = mean(races(course, n, style).map((r) => (r.place === 1 ? 1 : 0)));
          expect(won).toBeLessThanOrEqual(MAX_WIN_RATE);
        },
        RACES_TIMEOUT * 2,
      );
    }
  }

  it(
    'winters: the attacker wins no more than its share',
    () => {
      const won = mean(races('winters', 10, 'attacker').map((r) => (r.place === 1 ? 1 : 0)));
      expect(won).toBeLessThanOrEqual(MAX_WIN_RATE);
    },
    RACES_TIMEOUT * 2,
  );

  // KNOWN BUG (owner ruling 2026-12-04): this is a bug, not a feature. Do not retune for it here;
  // the overnight league will take it as its first target.
  // Reported to the owner and deliberately not retuned: on the 83-second slice a
  // rider that fires every boost from 10 s on (measured, 100 races: 96 % wins against the honest
  // rider's 52 %) beats the field far more than a sixth of the time. This test states the property
  // that should hold; `fails` keeps the suite green until the owner rules, and turns red the day
  // it is fixed so the marker comes off.
  it.fails(
    'slice: the attacker wins no more than its share',
    () => {
      const won = mean(races('slice', 24, 'attacker').map((r) => (r.place === 1 ? 1 : 0)));
      expect(won).toBeLessThanOrEqual(MAX_WIN_RATE);
    },
    RACES_TIMEOUT * 2,
  );
});

describe('the style table', () => {
  it('reports win rate, mean place, busts, disqualifications, time over the line and in the wind', () => {
    const records = [
      fakeRecord(1, { persona: 'honest', lineSec: 0, windSec: 40 }),
      fakeRecord(3, { persona: 'honest', lineSec: 2, windSec: 60 }),
      fakeRecord(6, { persona: 'shelter-crosser', status: 'dq', busts: 3, lineSec: 10 }),
    ];
    const rows = styleRows(records);
    expect(rows.map((r) => r.style)).toEqual(['honest', 'shelter-crosser']);
    const honest = rows[0]!;
    expect(honest).toMatchObject({ races: 2, winRate: 0.5, meanPlace: 2, busts: 0, dqRate: 0 });
    expect(honest.lineSec).toBe(1);
    expect(honest.windSec).toBe(50);
    expect(rows[1]).toMatchObject({ races: 1, winRate: 0, dqRate: 1, busts: 3 });
    const text = renderStyleTable('slice', rows);
    expect(text).toContain('slice');
    expect(text).toContain('shelter-crosser');
    expect(text).toContain('win %');
  });
});
