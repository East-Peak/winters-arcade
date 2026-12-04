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
import { createTacticsCounter, type Willingness } from './tacticsCount';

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
  /** How willing the field was to work: the hand-set numbers, nobody, or everybody. */
  readonly willingness: Willingness;
  /** The hesitation share the field rode with (`GAME.hesitate.share`). */
  readonly share: number;
  readonly outcome: MoveOutcome;
  /** The widest the gap to the field got while the move lived, seconds. */
  readonly maxGap: number;
  /** Seconds after the move was made that it was caught, or null. */
  readonly caughtAfter: number | null;
  /** Entries into a working job (chase) by the field, rider-seconds at work, and the most one rider entered in a minute. */
  readonly entries: number;
  readonly chases: number;
  readonly bridges: number;
  readonly blocks: number;
  readonly workSeconds: number;
  readonly maxPerMinute: number;
  /** Seconds after the move was made that a first job was given, or null if never. */
  readonly firstJobAfter: number | null;
  /** Seconds after the move was made that the game's move formed (null: it never did), and how long after that someone began to chase or bridge (null: nobody did). */
  readonly formedAfter: number | null;
  readonly workAfter: number | null;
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

/** Runs `fn` with the hesitation share set to `share`, and puts it back. */
function withShare<T>(share: number, fn: () => T): T {
  const hesitate = GAME.hesitate as { share: number };
  const saved = hesitate.share;
  hesitate.share = share;
  try {
    return fn();
  } finally {
    hesitate.share = saved;
  }
}

/** One lone move, ridden to the line on `winters`, and what became of it. */
export function rideMove(
  seed: number,
  place: PlaceName,
  wind: NamedWind,
  helpOff = false,
  willingness: Willingness = 'set',
  share: number = GAME.hesitate.share,
): MoveRow {
  const at = MEASURE_PLACES[place];
  const tracker = createMoveTracker();
  let madeAt: number | null = null;
  let maxGap = 0;
  let caughtAfter: number | null = null;
  const counter = createTacticsCounter();
  let madeTick: number | null = null;
  let firstJobAfter: number | null = null;
  let formedTick: number | null = null;
  let workAfter: number | null = null;
  const race = (): void => {
    playRace({
      seed,
      persona: 'competent',
      course: 'winters',
      wind: wind.wind,
      move: { at, ...LONE_MOVE },
      willingness,
      onStep: (_before, after) => {
        const me = after.riders[0] as Rider;
        if (me.finishTime !== null || me.s < at) return;
        madeAt ??= after.time;
        const since = after.time - madeAt;
        counter.update(after.allocation);
        if (after.allocation.tick >= 0) {
          madeTick ??= after.allocation.tick;
          if (firstJobAfter === null && after.allocation.roles.some((r) => r !== 'ride')) {
            firstJobAfter = after.allocation.tick - madeTick;
          }
        }
        if (formedTick === null && after.move.move !== null) formedTick = after.move.tick;
        if (
          formedTick !== null &&
          workAfter === null &&
          after.move.move !== null &&
          after.allocation.roles.some((r) => r === 'chase' || r === 'bridge')
        ) {
          workAfter = after.allocation.tick - formedTick;
        }
        const gap = fieldGap(after);
        const was = tracker.outcome();
        tracker.update(since, gap);
        if (tracker.outcome() === 'formed') maxGap = Math.max(maxGap, gap);
        if (was === 'formed' && tracker.outcome() === 'caught') caughtAfter = since;
      },
    });
  };
  withShare(share, () => (helpOff ? withHelp(0, race) : race()));
  return {
    place,
    wind: wind.name,
    seed,
    helpOff,
    willingness,
    share,
    outcome: tracker.finish(),
    maxGap,
    caughtAfter,
    entries: counter.result().entries,
    chases: counter.result().chases,
    bridges: counter.result().bridges,
    blocks: counter.result().blocks,
    workSeconds: counter.result().seconds,
    maxPerMinute: counter.result().maxPerMinute,
    firstJobAfter,
    formedAfter: formedTick === null ? null : formedTick - (madeTick ?? formedTick),
    workAfter,
  };
}

/** Seeds 1…n, the same set for every cell. */
export const seedsUpTo = (n: number): number[] => Array.from({ length: n }, (_, i) => i + 1);

export interface Cell {
  readonly place: PlaceName;
  readonly wind: string;
  readonly helpOff: boolean;
  readonly willingness: Willingness;
  readonly share: number;
  readonly total: number;
  readonly counts: Readonly<Record<MoveOutcome, number>>;
  /** Mean seconds from the move to its capture, among the caught; null when none. */
  readonly meanCaughtAfter: number | null;
  /** Per race: entries into a working job and rider-seconds at work, on average. */
  readonly meanEntries: number;
  readonly meanChases: number;
  readonly meanBridges: number;
  readonly meanBlocks: number;
  readonly meanWorkSeconds: number;
  /** The most entries any one rider made in a rolling minute, in any race of the cell. */
  readonly maxPerMinute: number;
  /** Races in which no one was given a job in the first five seconds of the move, and in which one was within fifteen. */
  readonly noJobIn5: number;
  readonly jobIn15: number;
  /** Races in which the game's move formed; among them, those where nobody chased or bridged in the first 5 s of it, and those where somebody did within 15 s. */
  readonly moveFormed: number;
  readonly noWorkIn5: number;
  readonly workIn15: number;
}

const EMPTY: Record<MoveOutcome, number> = {
  pending: 0,
  formed: 0,
  caught: 0,
  noMove: 0,
  away: 0,
  raceEnded: 0,
};

const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Groups rows by place, wind and arm, counting outcomes. */
export function summarize(rows: readonly MoveRow[]): Cell[] {
  const cells = new Map<string, MoveRow[]>();
  for (const row of rows) {
    const key = `${row.share}|${row.willingness}|${row.helpOff}|${row.place}|${row.wind}`;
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
      willingness: first.willingness,
      share: first.share,
      total: group.length,
      counts,
      meanEntries: mean(group.map((r) => r.entries)),
      meanChases: mean(group.map((r) => r.chases)),
      meanBridges: mean(group.map((r) => r.bridges)),
      meanBlocks: mean(group.map((r) => r.blocks)),
      meanWorkSeconds: mean(group.map((r) => r.workSeconds)),
      maxPerMinute: Math.max(...group.map((r) => r.maxPerMinute)),
      noJobIn5: group.filter((r) => r.firstJobAfter === null || r.firstJobAfter > 5).length,
      moveFormed: group.filter((r) => r.formedAfter !== null).length,
      noWorkIn5: group.filter(
        (r) => r.formedAfter !== null && (r.workAfter === null || r.workAfter > 5),
      ).length,
      workIn15: group.filter(
        (r) => r.formedAfter !== null && r.workAfter !== null && r.workAfter <= 15,
      ).length,
      jobIn15: group.filter((r) => r.firstJobAfter !== null && r.firstJobAfter <= 15).length,
      meanCaughtAfter:
        caught.length === 0 ? null : caught.reduce((a, b) => a + b, 0) / caught.length,
    };
  });
}

/** A markdown table of cells: counts of each outcome, and the share that stayed away. */
export function renderTable(cells: readonly Cell[]): string {
  const head =
    '| place | wind | no move | caught | stayed away | race ended first | n | stayed away % | mean s to catch | chases | bridges | blocks | work s | max in a minute | no job in 5 s % |\n' +
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |';
  const body = cells.map((c) => {
    const pct = ((100 * c.counts.away) / c.total).toFixed(0);
    const catchTime = c.meanCaughtAfter === null ? '-' : c.meanCaughtAfter.toFixed(0);
    return `| ${c.place} | ${c.wind} | ${c.counts.noMove} | ${c.counts.caught} | ${c.counts.away} | ${c.counts.raceEnded} | ${c.total} | ${pct} | ${catchTime} | ${c.meanChases.toFixed(1)} | ${c.meanBridges.toFixed(1)} | ${c.meanBlocks.toFixed(1)} | ${c.meanWorkSeconds.toFixed(1)} | ${c.maxPerMinute} | ${((100 * c.noJobIn5) / c.total).toFixed(0)} |`;
  });
  return [head, ...body].join('\n');
}
