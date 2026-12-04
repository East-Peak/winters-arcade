/**
 * What a block is worth (B4, ruling 20). Pairs from ONE state: the race is ridden (the lab's lone
 * move, as in the move study) until the move forms with the lab rider in it, and that state is copied
 * into each arm, which is then ridden 30 s with the lab rider on the same simple controls:
 *   - `ride`: the ally of the move simply rides (the block intent replaced by riding);
 *   - `block`: the block as the game ships it;
 *   - `position`: a control that takes the front and the lane but never eases;
 *   - `ease`: a control that eases (to the same floor) wherever it is, and never comes to the front.
 * The measure is the move's gap to the field's bunch at the end (0 if the move was caught or became
 * the race in between). The margin is the arm's mean gap less the `ride` arm's. A control that takes
 * only half of the block should take about half of the margin, or none.
 */
import { INTENTS, type IntentTable } from '../game/brain';
import { createBlockIntent } from '../game/brain/block';
import { ridePlan } from '../game/brain/ride';
import type { Intent } from '../game/brain/intent';
import { clamp, holdLaneSteer } from '../game/dynamics';
import { stepRace } from '../game/race';
import type { Control, Race, Rider } from '../game/types';
import { canPush, type Wind } from '../sim';
import { sampleAt } from '../track/query';
import type { Track } from '../track/types';
import { LONE_MOVE, MEASURE_PLACES } from './moveRider';
import type { PlaceName } from './moveStudy';
import { courseTrack, playRace } from './play';

export type BlockArm = 'ride' | 'block' | 'position' | 'ease';
export const BLOCK_ARMS: readonly BlockArm[] = ['ride', 'block', 'position', 'ease'];

/** How long each arm is ridden from the state the move formed in, seconds. */
export const WORTH_SECONDS = 30;

const tables = new Map<BlockArm, IntentTable>();

/**
 * Riding in place of a block: the rider rides as it would with no job, and hands itself back to riding in the
 * same step, so the brain it ends the step with says `ride` and every helper that reads a rider's intent
 * (lane following, coming through, braking) sees a rider riding, not a blocker.
 */
const ridingNotBlocking: Intent = {
  think: (view, memory) => ({ ...ridePlan(view, memory), intent: 'ride' }),
};

/** The intents each arm rides with: only the block entry differs. */
export function armIntents(arm: BlockArm): IntentTable {
  if (arm === 'block') return INTENTS;
  let table = tables.get(arm);
  if (!table) {
    const block =
      arm === 'ride'
        ? ridingNotBlocking
        : arm === 'position'
          ? createBlockIntent({ ease: false })
          : createBlockIntent({ position: false });
    table = Object.freeze({ ...INTENTS, block });
    tables.set(arm, table);
  }
  return table;
}

/** The state at the step the move formed, with the lab rider in it. */
export interface Formation {
  readonly race: Race;
  readonly track: Track;
}

/** The race to the step the lone move forms (with the lab rider in it), or null if it never did. */
export function formation(seed: number, place: PlaceName, wind: { wind: Wind }): Formation | null {
  let found: Race | null = null;
  playRace({
    seed,
    persona: 'competent',
    course: 'winters',
    wind: wind.wind,
    move: { at: MEASURE_PLACES[place], ...LONE_MOVE },
    capSeconds: 260,
    onStep: (_before, after) => {
      if (found === null && (after.move.move?.riders.includes('you') ?? false)) found = after;
    },
  });
  return found === null ? null : { race: found, track: courseTrack('winters') };
}

/** The lab rider after the move: holds its lane and pushes while it can; nothing else. */
export function riderControl(race: Race, track: Track): Control {
  const me = race.riders[0] as Rider;
  const { curvature } = sampleAt(track, me.s);
  return {
    steer: clamp((1.8 - me.d) * 1.4 + holdLaneSteer(me.v, curvature), -1, 1),
    action: false,
    push: canPush(me.effort),
  };
}

export interface ArmResult {
  /** The move's gap to the bunch at the end, seconds; 0 if it was caught or ended. */
  readonly gap: number;
  /** Rider-seconds a rider spent in a block. */
  readonly blockSeconds: number;
}

/** Rides one arm from the state for `seconds`. The state is never changed. */
export function rideArm(state: Formation, arm: BlockArm, seconds = WORTH_SECONDS): ArmResult {
  const intents = armIntents(arm);
  let race = state.race;
  let blocking = 0;
  for (let i = 0; i < seconds * 60 && race.phase === 'racing'; i++) {
    race = stepRace(race, riderControl(race, state.track), state.track, intents);
    if (race.allocation.roles.includes('block')) blocking++;
  }
  return { gap: race.move.move?.gap ?? 0, blockSeconds: blocking / 60 };
}

export interface WorthRow {
  readonly seed: number;
  readonly place: PlaceName;
  readonly wind: string;
  readonly gaps: Readonly<Record<BlockArm, number>>;
  readonly blockSeconds: Readonly<Record<BlockArm, number>>;
}

/** One pair: all four arms from the same state, or null when no move formed. */
export function worthRow(
  seed: number,
  place: PlaceName,
  wind: { name: string; wind: Wind },
): WorthRow | null {
  const state = formation(seed, place, wind);
  if (state === null) return null;
  const results = Object.fromEntries(BLOCK_ARMS.map((a) => [a, rideArm(state, a)])) as Record<
    BlockArm,
    ArmResult
  >;
  return {
    seed,
    place,
    wind: wind.name,
    gaps: Object.fromEntries(BLOCK_ARMS.map((a) => [a, results[a].gap])) as Record<
      BlockArm,
      number
    >,
    blockSeconds: Object.fromEntries(BLOCK_ARMS.map((a) => [a, results[a].blockSeconds])) as Record<
      BlockArm,
      number
    >,
  };
}

export interface Worth {
  readonly pairs: number;
  /** Each arm's mean gap less the `ride` arm's, seconds (the `ride` entry is 0). */
  readonly margin: Readonly<Record<BlockArm, number>>;
  /** In how many pairs the arm's gap was larger than the `ride` arm's. */
  readonly better: Readonly<Record<BlockArm, number>>;
  /** The standard error of the block's margin, seconds. */
  readonly standardError: number;
}

const mean = (xs: readonly number[]): number =>
  xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length;

export function summarizeWorth(rows: readonly WorthRow[]): Worth {
  const margin = {} as Record<BlockArm, number>;
  const better = {} as Record<BlockArm, number>;
  for (const arm of BLOCK_ARMS) {
    const diffs = rows.map((r) => r.gaps[arm] - r.gaps.ride);
    margin[arm] = mean(diffs);
    better[arm] = diffs.filter((d) => d > 1e-9).length;
  }
  const diffs = rows.map((r) => r.gaps.block - r.gaps.ride);
  const m = mean(diffs);
  const variance =
    diffs.length < 2 ? 0 : diffs.reduce((a, d) => a + (d - m) ** 2, 0) / (diffs.length - 1);
  return {
    pairs: rows.length,
    margin,
    better,
    standardError: diffs.length === 0 ? 0 : Math.sqrt(variance / diffs.length),
  };
}
