/**
 * B4 step 0: does a lone move survive today's riders (no tactics exist yet)? One rider makes a
 * pinned move (`moveRider`) at a named place on `winters`; the study reads whether it formed and
 * whether it stayed away to the line. The report is `docs/b4-step0-measure.md`; the script is
 * `scripts/b4-measure.mjs`. Nothing here changes a rule, except the optional `helpOff` arm, which
 * sets the catch-up help to zero for the one race (and puts it back), to ask whether the help is
 * what brings a move back.
 */
import { GAME } from '../game/config';
import type { Rider } from '../game/types';
import type { Wind } from '../sim';
import { CALM } from '../sim';
import { courseDefinition } from '../track/courses';
import {
  createMoveTracker,
  fieldGap,
  LONE_MOVE,
  MEASURE_PLACES,
  type MoveOutcome,
} from './moveRider';
import { playRace } from './play';

export type PlaceName = keyof typeof MEASURE_PLACES;
export const PLACE_NAMES = Object.keys(MEASURE_PLACES) as PlaceName[];

export interface NamedWind {
  readonly name: string;
  readonly wind: Wind;
}

const WIND_NAMES = ['prevailing', 'strong', 'northerly'] as const;

/** Calm air, then each of the course's own winds, by name. */
export function studyWinds(): NamedWind[] {
  const real = courseDefinition('winters').winds.map((o) => o.wind);
  return [
    { name: 'calm', wind: CALM },
    ...real.map((wind, i) => ({ name: WIND_NAMES[i] ?? `wind-${i}`, wind })),
  ];
}

export interface MoveRow {
  readonly place: PlaceName;
  readonly wind: string;
  readonly seed: number;
  readonly helpOff: boolean;
  readonly outcome: MoveOutcome;
  /** The widest the gap to the field got while the move lived, seconds. */
  readonly maxGap: number;
  /** Seconds after the move was made that it was caught, or null. */
  readonly caughtAfter: number | null;
}

/** Runs `fn` with the catch-up help's bonus set to `bonus`, and puts it back. */
function withHelp<T>(bonus: number, fn: () => T): T {
  const chase = GAME.chase as { bonus: number };
  const saved = chase.bonus;
  chase.bonus = bonus;
  try {
    return fn();
  } finally {
    chase.bonus = saved;
  }
}

/** One lone move, ridden to the line on `winters`, and what became of it. */
export function rideMove(
  seed: number,
  place: PlaceName,
  wind: NamedWind,
  helpOff = false,
): MoveRow {
  const at = MEASURE_PLACES[place];
  const tracker = createMoveTracker();
  let madeAt: number | null = null;
  let maxGap = 0;
  let caughtAfter: number | null = null;
  const race = (): void => {
    playRace({
      seed,
      persona: 'competent',
      course: 'winters',
      wind: wind.wind,
      move: { at, ...LONE_MOVE },
      onStep: (_before, after) => {
        const me = after.riders[0] as Rider;
        if (me.finishTime !== null || me.s < at) return;
        madeAt ??= after.time;
        const since = after.time - madeAt;
        const gap = fieldGap(after);
        const was = tracker.outcome();
        tracker.update(since, gap);
        if (tracker.outcome() === 'formed') maxGap = Math.max(maxGap, gap);
        if (was === 'formed' && tracker.outcome() === 'caught') caughtAfter = since;
      },
    });
  };
  if (helpOff) withHelp(0, race);
  else race();
  return {
    place,
    wind: wind.name,
    seed,
    helpOff,
    outcome: tracker.finish(),
    maxGap,
    caughtAfter,
  };
}

/** Seeds 1…n, the same set for every cell. */
export const seedsUpTo = (n: number): number[] => Array.from({ length: n }, (_, i) => i + 1);

export interface Cell {
  readonly place: PlaceName;
  readonly wind: string;
  readonly helpOff: boolean;
  readonly total: number;
  readonly counts: Readonly<Record<MoveOutcome, number>>;
  /** Mean seconds from the move to its capture, among the caught; null when none. */
  readonly meanCaughtAfter: number | null;
}

const EMPTY: Record<MoveOutcome, number> = {
  pending: 0,
  formed: 0,
  caught: 0,
  noMove: 0,
  away: 0,
  raceEnded: 0,
};

/** Groups rows by place, wind and arm, counting outcomes. */
export function summarize(rows: readonly MoveRow[]): Cell[] {
  const cells = new Map<string, MoveRow[]>();
  for (const row of rows) {
    const key = `${row.helpOff}|${row.place}|${row.wind}`;
    cells.set(key, [...(cells.get(key) ?? []), row]);
  }
  return [...cells.values()].map((group) => {
    const first = group[0] as MoveRow;
    const counts = { ...EMPTY };
    for (const row of group) counts[row.outcome]++;
    const caught = group.flatMap((r) => (r.caughtAfter === null ? [] : [r.caughtAfter]));
    return {
      place: first.place,
      wind: first.wind,
      helpOff: first.helpOff,
      total: group.length,
      counts,
      meanCaughtAfter:
        caught.length === 0 ? null : caught.reduce((a, b) => a + b, 0) / caught.length,
    };
  });
}

/** A markdown table of cells: counts of each outcome, and the share that stayed away. */
export function renderTable(cells: readonly Cell[]): string {
  const head =
    '| place | wind | no move | caught | stayed away | race ended first | n | stayed away % | mean s to catch |\n' +
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |';
  const body = cells.map((c) => {
    const pct = ((100 * c.counts.away) / c.total).toFixed(0);
    const catchTime = c.meanCaughtAfter === null ? '-' : c.meanCaughtAfter.toFixed(0);
    return `| ${c.place} | ${c.wind} | ${c.counts.noMove} | ${c.counts.caught} | ${c.counts.away} | ${c.counts.raceEnded} | ${c.total} | ${pct} | ${catchTime} |`;
  });
  return [head, ...body].join('\n');
}
