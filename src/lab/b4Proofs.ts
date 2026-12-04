/**
 * The B4 proofs' measurements (step 7). Each proof is a function of a set of seeds, so the same code
 * runs on the seeds the margins were pinned on (1 to 40) and on fresh ones (41 to 80); the gates are in
 * `b4*.test.ts` and the numbers in `docs/b4-proofs.md`. Nothing here changes a rule.
 */
import { INTENTS, type IntentTable } from '../game/brain';
import { blockIntent } from '../game/brain/block';
import { ridePlan } from '../game/brain/ride';
import { settleRace, stepRace } from '../game/race';
import type { Race, Rider } from '../game/types';
import { canPush, tickEffort, TUNING, type Effort, type Wind } from '../sim';
import { formation, riderControl } from './blockWorth';
import { LONE_MOVE, MEASURE_PLACES } from './moveRider';
import { type PersonaId } from './personas';
import { playRace } from './play';
import { createTacticsCounter, type TacticsCount } from './tacticsCount';

const range = (from: number, n: number): number[] => Array.from({ length: n }, (_, i) => from + i);
/** The seeds the margins are pinned on, and the fresh ones they are validated on. */
export const PINNED: readonly number[] = range(1, 40);
export const FRESH: readonly number[] = range(41, 40);

export type NamedWind = { readonly name: string; readonly wind: Wind };

/** The most entries one rider made in any rolling minute (the flicker count). */
export const rollingMinuteMax = (count: TacticsCount): number => count.maxPerMinute;

/**
 * The riders who are in a chase or a bridge with an ally in the move, judged on the intent actually
 * run on the step (the brain the step ended with) against the move the step began with. Empty when
 * allies do not chase allies.
 */
export function allyViolations(before: Race, after: Race): string[] {
  const inside = before.move.move?.riders ?? [];
  if (inside.length === 0) return [];
  const allies = new Set(
    before.riders.filter((r) => inside.includes(r.profile.id)).map((r) => r.profile.ally),
  );
  return after.riders.flatMap((r) =>
    (r.brain.intent === 'chase' || r.brain.intent === 'bridge') &&
    r.profile.ally !== undefined &&
    allies.has(r.profile.ally)
      ? [r.profile.id]
      : [],
  );
}

export interface Scan {
  readonly maxPerMinute: number;
  readonly violations: readonly string[];
}

/** One race of a persona: its flicker count, and every step on which an ally chased an ally. */
export function scanRace(
  persona: PersonaId,
  seed: number,
  wind: NamedWind,
  capSeconds?: number,
): Scan {
  const counter = createTacticsCounter();
  const violations: string[] = [];
  playRace({
    seed,
    persona,
    course: 'winters',
    wind: wind.wind,
    ...(capSeconds !== undefined && { capSeconds }),
    onStep: (before, after) => {
      counter.update(after.allocation);
      for (const id of allyViolations(before, after))
        violations.push(`${seed} ${id} t${after.time}`);
    },
  });
  return { maxPerMinute: rollingMinuteMax(counter.result()), violations };
}

/**
 * The table with the player's ally's block taken away: that rider, when sent to block, rides as it
 * would have (and hands straight back to riding), and every other rider's block is the game's own.
 */
export function playerAllyOff(): IntentTable {
  return Object.freeze({
    ...INTENTS,
    block: {
      think: (view, memory) => {
        const player = view.race.riders[0];
        if (player?.profile.ally !== undefined && view.me.profile.ally === player.profile.ally) {
          return { ...ridePlan(view, memory), intent: 'ride' };
        }
        return blockIntent.think(view, memory);
      },
    },
  });
}

/**
 * `attacker`: from wherever it is at the taper, the competent persona lights three boosts and pushes (what a
 * player can do). `teleported`: the same, after being put in front of the leader (the survival studies' move,
 * which no player can make), reported beside it.
 */
export type Strategy = 'competent' | 'attacker' | 'teleported';

/**
 * One race of a strategy, from a seed: the competent persona riding as it does, or the same persona
 * making the lab's three-boost move at the taper (always, whatever the field is doing). With
 * `allyBlock` off the player's ally never blocks for the player.
 */
export function strategyRace(
  strategy: Strategy,
  allyBlock: boolean,
  seed: number,
  wind: NamedWind,
): { place: number; won: boolean } {
  const record = playRace({
    seed,
    persona: 'competent',
    course: 'winters',
    wind: wind.wind,
    ...(strategy !== 'competent' && {
      move: {
        at: MEASURE_PLACES.taper,
        ...LONE_MOVE,
        ...(strategy === 'attacker' && { inPlace: true as const }),
      },
    }),
    ...(!allyBlock && { intents: playerAllyOff() }),
  });
  return { place: record.place, won: record.place === 1 };
}

/** Seconds a rider could push on from these Legs (flat, no draft, no boost) before it can push no more. */
export function pushSecondsLeft(effort: Effort): number {
  const dt = 1 / 60;
  let e = effort;
  let seconds = 0;
  while (canPush(e) && seconds < 120) {
    e = tickEffort(e, dt, { grade: 0, draftReduction: 0, easing: false, pushing: true });
    seconds += dt;
  }
  return seconds;
}

export interface ChaseCost {
  readonly seed: number;
  readonly wind: string;
  /** The chaser's roster index, and seconds its pull lasted. */
  readonly chaser: number;
  readonly pull: number;
  /** Its Legs straight after the pull, working, and for the same rider sitting in (from one state). */
  readonly legs: { readonly work: number; readonly sit: number };
  /** Seconds of push left from those Legs, on the same flat road. */
  readonly pushLeft: { readonly work: number; readonly sit: number };
  /** Where it finished the race in each arm (reported, never gated). */
  readonly place: { readonly work: number; readonly sit: number };
}

/**
 * Ruling 8: what a pull costs. From one state at the step a rider is first sent to chase (the lone move
 * at the taper, as in the other proofs), two arms: the rider chases as the allocation says, and the same
 * rider sits in (no willingness, no job). Both ride on to the end of the first rider's pull.
 */
export function chaseCost(seed: number, wind: NamedWind): ChaseCost | null {
  const start = formation(seed, 'taper', wind);
  if (start === null) return null;
  const { track } = start;
  let race = start.race;
  let chaser = -1;
  for (let i = 0; i < 60 * 40 && race.phase === 'racing' && chaser < 0; i++) {
    chaser = race.allocation.roles.findIndex((r, j) => j > 0 && r === 'chase');
    if (chaser < 0) race = stepRace(race, riderControl(race, track), track);
  }
  if (chaser < 0) return null;
  const sitting: Race = {
    ...race,
    allocation: {
      ...race.allocation,
      roles: race.allocation.roles.map((r, j) => (j === chaser ? 'ride' : r)),
    },
    riders: race.riders.map((r, j) =>
      j === chaser && r.profile.tactics
        ? { ...r, profile: { ...r.profile, tactics: { ...r.profile.tactics, willing: 0 } } }
        : r,
    ),
  };
  const step = (r: Race): Race => stepRace(r, riderControl(r, track), track);
  // The pull: until the chaser leaves the job after having held it (at most 30 s).
  let worked = race;
  let held = false;
  let steps = 0;
  while (steps < 60 * 30 && worked.phase === 'racing') {
    worked = step(worked);
    steps++;
    const intent = (worked.riders[chaser] as Rider).brain.intent;
    if (intent === 'chase') held = true;
    else if (held) break;
  }
  let sat = sitting;
  for (let i = 0; i < steps; i++) sat = step(sat);
  const legs = {
    work: (worked.riders[chaser] as Rider).effort.legs,
    sit: (sat.riders[chaser] as Rider).effort.legs,
  };
  const pushLeft = {
    work: pushSecondsLeft((worked.riders[chaser] as Rider).effort),
    sit: pushSecondsLeft((sat.riders[chaser] as Rider).effort),
  };
  const finishPlace = (from: Race): number => {
    let r = from;
    for (let i = 0; i < 60 * 400 && r.phase === 'racing'; i++) r = step(r);
    // The lab rider's race ends when it finishes: the rest of the field is ridden to the line under the real rules.
    const settled = settleRace(r, track);
    const mine = (settled.riders[chaser] as Rider).finishTime;
    if (mine === null) return settled.riders.length;
    return 1 + settled.riders.filter((x) => x.finishTime !== null && x.finishTime < mine).length;
  };
  return {
    seed,
    wind: wind.name,
    chaser,
    pull: steps / 60,
    legs,
    pushLeft,
    place: { work: finishPlace(worked), sit: finishPlace(sat) },
  };
}

/** The shipped Legs floor, for reading the numbers against. */
export const PUSH_FLOOR = TUNING.effort.pushFloor;
