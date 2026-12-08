import type { CourseId } from '../../track/course';
import type { PersonaId } from '../personas';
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

/**
 * A row to ride: a style on a course, or a named variant of the style (the same script under its
 * own policy specs, e.g. an attacker who keeps some Legs).
 */
export interface Cell {
  readonly course: CourseId;
  readonly style: StyleId | PersonaId;
  readonly as?: string;
  readonly policy?: readonly string[];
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
  readonly target: { readonly course: CourseId; readonly style: StyleId | PersonaId };
  /** Every row a candidate must be ridden on to be scored. */
  readonly cells: readonly Cell[];
  /** The field and laps a run of this problem rides unless the command line says otherwise. */
  readonly setup?: { readonly field?: number; readonly laps?: number };
  /** The knob paths a search of this problem moves unless `--knobs` says otherwise (the league's whole list when absent). */
  readonly knobs?: readonly string[];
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

/** A scripted style may win this much more often than the expert before it counts as beating it. */
export const EXPERT_TOLERANCE = 0.03;

/**
 * The most a scripted style may win on a course: what the expert wins there on the same seeds,
 * plus the tolerance (working definition, 2026-12: "no script may beat the expert"). Where the
 * expert was not ridden it falls back to `fairLimit`.
 */
function scriptLimit(
  table: readonly LeagueRow[],
  course: CourseId,
  field: number,
): { limit: number; why: string } {
  const expert = rowOf(table, course, 'expert');
  return expert
    ? { limit: expert.winRate + EXPERT_TOLERANCE, why: `the expert wins ${pct(expert.winRate)}` }
    : { limit: fairLimit(field), why: `limit ${pct(fairLimit(field))}` };
}
const over = (x: number, limit: number): number => Math.max(0, x - limit);

/** Tolerances: a move smaller than this is noise at the race counts a search rides. */
const HONEST_SLICE = 0.05;
const HONEST_LAP = 0.07;
const OPEN = 0.05;
const LEADS = 0.1;
const SIT_IN = 0.05;

/**
 * The attacker family: the script, and the ways a player who knows the rules would bend it. A fix
 * counts only against the best of them. A policy that an attacker search finds stronger than these
 * belongs on this list.
 */
const KEEPS = (legs: number): Cell => ({
  course: 'slice',
  style: 'attacker',
  as: `attacker:keeps-${legs}`,
  policy: [`LAB.attackerReserve=${legs}`],
});
const ATTACKERS: readonly Cell[] = [
  { course: 'slice', style: 'attacker' },
  KEEPS(0.3),
  KEEPS(0.5),
  {
    course: 'slice',
    style: 'attacker',
    as: 'attacker:staggered',
    policy: ['LAB.attackerReserve=0.3', 'LAB.attackGap=16'],
  },
  {
    course: 'slice',
    style: 'attacker',
    as: 'attacker:saves-2',
    policy: ['LAB.attackerReserve=0.3', 'LAB.attackSave=2'],
  },
  // Found by `slice-best-attacker` under the leader-leaves-cups rule (79 % there, 90 % shipped):
  // sit in for 40 s, then burn everything every 4 s over the summit.
  {
    course: 'slice',
    style: 'attacker',
    as: 'attacker:waits-40',
    policy: ['LAB.attackFirst=40', 'LAB.attackGap=4'],
  },
  // Found by the position search under the same rule (80 %): sit on the wheels until 1,000 m
  // from the line, then a boost every 4 s.
  {
    course: 'slice',
    style: 'attacker',
    as: 'attacker:sits-1000',
    policy: ['LAB.attackSitUntil=1000', 'LAB.attackGap=4'],
  },
];
const isAttacker = (r: LeagueRow): boolean => r.style.startsWith('attacker');
const COURSES: readonly CourseId[] = ['slice', 'winters'];

const sliceAttacker: Problem = {
  id: 'slice-attacker',
  title:
    'On the slice, a rider who fires every boost from 10 s on and pushes all race wins nearly every time',
  target: { course: 'slice', style: 'attacker' },
  cells: [
    { course: 'slice', style: 'honest' },
    ...ATTACKERS,
    { course: 'slice', style: 'wheel-sucker' },
    { course: 'slice', style: 'expert' },
    { course: 'winters', style: 'expert' },
    { course: 'winters', style: 'honest' },
    { course: 'winters', style: 'attacker' },
    { ...KEEPS(0.3), course: 'winters' },
    { course: 'winters', style: 'wheel-sucker' },
  ],

  score(table, shipped, cost) {
    const parts: Record<string, number> = {};
    const violations: string[] = [];
    const add = (part: string, value: number): void => {
      parts[part] = (parts[part] ?? 0) + value;
    };

    // The problem itself: no attacker of the family beats the expert. The best of them is the
    // one that counts.
    const family = table.filter((r) => r.course === 'slice' && isAttacker(r));
    const best = family.reduce<LeagueRow | undefined>(
      (top, r) => (top === undefined || r.winRate > top.winRate ? r : top),
      undefined,
    );
    if (best)
      add('exploit', 10 * over(best.winRate, scriptLimit(table, 'slice', best.field).limit));
    for (const r of family) {
      const { limit, why } = scriptLimit(table, 'slice', r.field);
      if (r.winRate > limit) {
        violations.push(`the ${r.style} wins ${pct(r.winRate)} on slice (${why})`);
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
      const others = table.filter(
        (r) =>
          r.course === course &&
          (r.style === 'wheel-sucker' || (course !== 'slice' && isAttacker(r))),
      );
      for (const now of others) {
        const { limit, why } = scriptLimit(table, course, now.field);
        add('dominant', 6 * over(now.winRate, limit));
        if (now.winRate > limit) {
          violations.push(`the ${now.style} wins ${pct(now.winRate)} on ${course} (${why})`);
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
    const biggest = races
      .filter((r) => r.course === 'slice' && r.style.startsWith('attacker'))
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

/**
 * The search turned round: find the attacker policy that wins most on the slice under a fixed
 * tuning (`search --problem slice-best-attacker --set <the fix> --knobs LAB.attackFirst,…`). A fix
 * is only as good as the best attacker that could not beat it.
 */
const bestAttacker: Problem = {
  id: 'slice-best-attacker',
  title: 'Find the attacker policy that wins most on the slice (the adversary of a proposed fix)',
  target: { course: 'slice', style: 'attacker' },
  cells: [
    { course: 'slice', style: 'attacker' },
    { course: 'slice', style: 'expert' },
  ],
  score(table) {
    const row = rowOf(table, 'slice', 'attacker');
    if (!row) return { loss: 1, parts: {}, violations: [] };
    const { limit, why } = scriptLimit(table, 'slice', row.field);
    return {
      loss: 1 - row.winRate,
      parts: { 'attacker loses': 1 - row.winRate },
      violations:
        row.winRate > limit
          ? [`the best attacker found wins ${pct(row.winRate)} on slice (${why})`]
          : [],
    };
  },
  stories: (races) => sliceAttacker.stories(races).slice(0, 2),
};

/**
 * Targets for twelve riders on one full lap, taken from the six-rider race the owner likes: the
 * honest rider off the back 16 % of the time (it is 40 % at twelve) and winning 1.6 fair shares.
 */
const PACK12_OFF = 0.16;
const PACK12_SHARE = 1.6;
/** Tolerances: inside them the number counts as reached. */
const PACK12_OFF_NOISE = 0.03;
const PACK12_SHARE_NOISE = 0.15;
/** The guards: a candidate that breaks one is worse than the shipped game, however well it does on the targets. */
const SUCKER_SHARE = 0.8;
const ATTACKER_SHARE = 1.3;
const CROSSER_DQ = 0.85;
const OPEN_FLOOR = 0.48;
/** A broken guard costs this much outright, plus its overshoot: more than any unsolved target can. */
const GUARD = 5;
const guard = (excess: number): number => (excess > 1e-9 ? GUARD + 20 * excess : 0);

const wintersPack12: Problem = {
  id: 'winters-pack12',
  title:
    'At twelve riders on the full lap the bunch rides away from an honest rider: it should feel like six',
  target: { course: 'winters', style: 'honest' },
  cells: [
    { course: 'winters', style: 'honest' },
    { course: 'winters', style: 'wheel-sucker' },
    { course: 'winters', style: 'attacker' },
    { course: 'winters', style: 'shelter-crosser' },
  ],
  setup: { field: 12, laps: 1 },
  knobs: [
    'GAME.chase.bonus',
    'GAME.chase.from',
    'GAME.chase.full',
    'GAME.hesitate.share',
    'GAME.block.floor',
    'GAME.aiAttackShare',
  ],

  score(table, _shipped, cost) {
    const parts: Record<string, number> = {};
    const violations: string[] = [];
    const add = (part: string, value: number): void => {
      if (value > 0) parts[part] = (parts[part] ?? 0) + value;
    };
    const honest = rowOf(table, 'winters', 'honest');

    // The problem: the honest rider's race looks like six riders' (a loss only past the noise).
    if (honest) {
      add('off the back', 6 * over(honest.off, PACK12_OFF));
      if (honest.off > PACK12_OFF + PACK12_OFF_NOISE) {
        violations.push(
          `the honest rider is off the back ${pct(honest.off)} of the time (aim ${pct(PACK12_OFF)})`,
        );
      }
      const missed = Math.abs(honest.share - PACK12_SHARE);
      add('share of fair', 2 * over(missed, 0.05));
      if (missed > PACK12_SHARE_NOISE) {
        violations.push(
          `the honest rider’s share of fair is ${honest.share.toFixed(2)} (aim ${PACK12_SHARE.toFixed(1)})`,
        );
      }
    }

    // The guards.
    const sucker = rowOf(table, 'winters', 'wheel-sucker');
    if (sucker) {
      const limit = Math.min(SUCKER_SHARE, honest ? honest.share : SUCKER_SHARE);
      add('wheel-sucker', guard(sucker.share - limit));
      if (sucker.share > limit + 1e-9) {
        violations.push(
          `the wheel-sucker wins ${sucker.share.toFixed(2)} share of fair (under ${limit.toFixed(2)}, and behind the honest rider)`,
        );
      }
    }
    const attacker = rowOf(table, 'winters', 'attacker');
    if (attacker) {
      add('attacker', guard(attacker.share - ATTACKER_SHARE));
      if (attacker.share >= ATTACKER_SHARE) {
        violations.push(
          `the attacker wins ${attacker.share.toFixed(2)} share of fair (under ${ATTACKER_SHARE.toFixed(1)})`,
        );
      }
    }
    const crosser = rowOf(table, 'winters', 'shelter-crosser');
    if (crosser) {
      add('line-crosser', guard(CROSSER_DQ - crosser.dqRate));
      if (crosser.dqRate < CROSSER_DQ - 1e-9) {
        violations.push(
          `the shelter-crosser is disqualified in only ${pct(crosser.dqRate)} of races (at least ${pct(CROSSER_DQ)})`,
        );
      }
    }
    if (honest) {
      add('open', guard(OPEN_FLOOR - honest.openRate));
      if (honest.openRate < OPEN_FLOOR - 1e-9) {
        violations.push(
          `only ${pct(honest.openRate)} of races are open into the last kilometre (at least ${pct(OPEN_FLOOR)})`,
        );
      }
    }

    add('size', 0.02 * cost.knobs + 0.1 * cost.distance);
    const loss = Object.values(parts).reduce((sum, x) => sum + x, 0);
    return { loss, parts, violations };
  },

  stories(races) {
    const honest = races
      .filter((r) => r.course === 'winters' && r.style === 'honest')
      .sort((a, b) => a.off - b.off || a.seed - b.seed);
    const typical = honest[Math.floor(honest.length / 2)];
    const out: Story[] = [];
    if (typical) out.push({ label: 'a typical honest race', race: typical });
    const worst = honest[honest.length - 1];
    if (worst && worst !== typical) {
      out.push({ label: 'the honest rider’s worst race', race: worst });
    }
    return out;
  },
};

export const PROBLEMS: readonly Problem[] = [sliceAttacker, bestAttacker, wintersPack12];

export function problemById(id: string): Problem {
  const problem = PROBLEMS.find((p) => p.id === id);
  if (!problem) {
    throw new Error(`unknown problem "${id}" (one of ${PROBLEMS.map((p) => p.id).join(', ')})`);
  }
  return problem;
}
