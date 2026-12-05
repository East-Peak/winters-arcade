import type { CourseId } from '../../track/course';
import type { StyleId } from '../styles';
import { rowOf, type LeagueRow, type RaceQuality } from './quality';

/** What a candidate costs in itself: how many knobs it moves, and how far (see `distance`). */
export interface Cost {
  readonly knobs: number;
  readonly distance: number;
}

export interface Verdict {
  /** Lower is better; 0 is "solved, and nothing else moved, for free". */
  readonly loss: number;
  /** The loss by part, for the evidence pack. */
  readonly parts: Readonly<Record<string, number>>;
  /** What is still wrong, in words. Empty means the problem reads as solved on these races. */
  readonly violations: readonly string[];
}

export interface Story {
  readonly label: string;
  readonly race: RaceQuality;
}

/**
 * A named thing wrong with the game, stated as numbers: which races to ride, how to score a
 * league table against the shipped one, and which races to tell as stories. A search minimizes
 * `score`; a person reads `violations`.
 */
export interface Problem {
  readonly id: string;
  readonly title: string;
  /** The row the problem is about: the headline number of a run. */
  readonly target: { readonly course: CourseId; readonly style: StyleId };
  /** Every row a candidate must be ridden on to be scored. */
  readonly cells: readonly { readonly course: CourseId; readonly style: StyleId }[];
  score(table: readonly LeagueRow[], shipped: readonly LeagueRow[], cost: Cost): Verdict;
  stories(races: readonly RaceQuality[]): Story[];
}

/**
 * The most a scripted style may win: 2.1 fair shares of the field (35 % of six riders, the
 * number `styles.test.ts` pins; 17.5 % of twelve).
 */
export function fairLimit(field: number): number {
  return 2.1 / field;
}

const pct = (x: number): string => `${(x * 100).toFixed(0)} %`;
const over = (x: number, limit: number): number => Math.max(0, x - limit);

/** Tolerances: a move smaller than this is noise at the race counts a search rides. */
const HONEST_SLICE = 0.05;
const HONEST_LAP = 0.07;
const OPEN = 0.05;
const LEADS = 0.1;
const SIT_IN = 0.05;

const EXPLOIT_STYLES: readonly StyleId[] = ['attacker', 'wheel-sucker'];
const COURSES: readonly CourseId[] = ['slice', 'winters'];

const sliceAttacker: Problem = {
  id: 'slice-attacker',
  title:
    'On the slice, a rider who fires every boost from 10 s on and pushes all race wins nearly every time',
  target: { course: 'slice', style: 'attacker' },
  cells: COURSES.flatMap((course) =>
    (['honest', 'attacker', 'wheel-sucker'] as const).map((style) => ({ course, style })),
  ),

  score(table, shipped, cost) {
    const parts: Record<string, number> = {};
    const violations: string[] = [];
    const add = (part: string, value: number): void => {
      parts[part] = (parts[part] ?? 0) + value;
    };

    // The problem itself: the attacker wins no more than its share, and attacking blindly does
    // not pay better than riding well.
    const attacker = rowOf(table, 'slice', 'attacker');
    const honest = rowOf(table, 'slice', 'honest');
    if (attacker) {
      const limit = fairLimit(attacker.field);
      add('exploit', 10 * over(attacker.winRate, limit));
      if (honest) add('pays', 2 * over(attacker.winRate, honest.winRate));
      if (attacker.winRate > limit) {
        violations.push(
          `the attacker wins ${pct(attacker.winRate)} on slice (limit ${pct(limit)})`,
        );
      }
    }

    // Not at the honest rider's expense, on either course (either way: a big swing is another game).
    for (const [course, tolerance, weight] of [
      ['slice', HONEST_SLICE, 6],
      ['winters', HONEST_LAP, 4],
    ] as const) {
      const now = rowOf(table, course, 'honest');
      const was = rowOf(shipped, course, 'honest');
      if (!now || !was) continue;
      const moved = Math.abs(now.winRate - was.winRate);
      add('honest', weight * over(moved, tolerance));
      if (moved > tolerance) {
        violations.push(
          `the honest rider’s win rate on ${course} moved from ${pct(was.winRate)} to ${pct(now.winRate)}`,
        );
      }
    }

    // The full lap stays as open as it was.
    const lap = rowOf(table, 'winters', 'honest');
    const lapWas = rowOf(shipped, 'winters', 'honest');
    if (lap && lapWas) {
      const closed = lapWas.openRate - lap.openRate;
      add('open', 4 * over(closed, OPEN));
      if (closed > OPEN) {
        violations.push(
          `winters is less open into the last kilometre: ${pct(lapWas.openRate)} to ${pct(lap.openRate)} of races`,
        );
      }
      const quieter = lapWas.leadChanges > 0 ? 1 - lap.leadChanges / lapWas.leadChanges : 0;
      add('open', 4 * over(quieter, LEADS));
      if (quieter > LEADS) {
        violations.push(
          `winters has fewer lead changes: ${lapWas.leadChanges.toFixed(1)} to ${lap.leadChanges.toFixed(1)} a race`,
        );
      }
    }

    // No other scripted style takes the attacker's place; sitting in stays worth trying.
    for (const course of COURSES) {
      for (const style of EXPLOIT_STYLES) {
        if (course === 'slice' && style === 'attacker') continue;
        const now = rowOf(table, course, style);
        if (!now) continue;
        const limit = fairLimit(now.field);
        add('dominant', 6 * over(now.winRate, limit));
        if (now.winRate > limit) {
          violations.push(
            `the ${style} wins ${pct(now.winRate)} on ${course} (limit ${pct(limit)})`,
          );
        }
      }
      const sitsIn = rowOf(table, course, 'wheel-sucker');
      const satIn = rowOf(shipped, course, 'wheel-sucker');
      if (sitsIn && satIn) add('sit-in', 2 * over(satIn.winRate - sitsIn.winRate, SIT_IN));
    }

    add('size', 0.02 * cost.knobs + 0.1 * cost.distance);
    const loss = Object.values(parts).reduce((sum, x) => sum + x, 0);
    return { loss, parts, violations };
  },

  stories(races) {
    const of = (style: string): RaceQuality[] =>
      races.filter((r) => r.course === 'slice' && r.style === style);
    const out: Story[] = [];
    const attackers = [...of('attacker')].sort((a, b) => a.place - b.place || a.seed - b.seed);
    const typical = attackers[Math.floor(attackers.length / 2)];
    if (typical) out.push({ label: 'typical attacker race', race: typical });
    const biggest = attackers
      .filter((r) => r.place === 1 && r.winMargin !== null)
      .sort((a, b) => (b.winMargin as number) - (a.winMargin as number))[0];
    if (biggest && biggest !== typical) {
      out.push({ label: 'worst case: the attacker’s biggest win', race: biggest });
    }
    const worst = [...of('honest')].sort((a, b) => b.place - a.place || b.off - a.off)[0];
    if (worst) out.push({ label: 'the honest rider’s worst race', race: worst });
    return out;
  },
};

export const PROBLEMS: readonly Problem[] = [sliceAttacker];

export function problemById(id: string): Problem {
  const problem = PROBLEMS.find((p) => p.id === id);
  if (!problem) {
    throw new Error(`unknown problem "${id}" (one of ${PROBLEMS.map((p) => p.id).join(', ')})`);
  }
  return problem;
}
