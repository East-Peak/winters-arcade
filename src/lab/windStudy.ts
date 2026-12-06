/**
 * The wind proofs, as measurements the tests and the report both read. Nothing here changes a
 * rule: it builds races, rides them with the real step, and reads what happened.
 */
import { GAME } from '../game/config';
import { acceleration, clamp, holdLaneSteer } from '../game/dynamics';
import { createRace, stepRace } from '../game/race';
import { ROSTER, rosterFor, type RiderProfile } from '../game/roster';
import { sheltersOf, windAt } from '../game/shelters';
import type { Control, Race, Rider } from '../game/types';
import { TUNING, type Wind } from '../sim';
import { sampleAt, realHeadingAt } from '../track/query';
import type { Track } from '../track/types';

/** A wind with the given strength that is purely a head, tail or cross wind at game distance `s`. */
export function pureWind(
  track: Track,
  s: number,
  kind: 'head' | 'tail' | 'crossRight' | 'crossLeft',
  speed: number,
): Wind {
  const deg = (realHeadingAt(track, s) * 180) / Math.PI;
  const offset = { head: 0, tail: 180, crossRight: -90, crossLeft: 90 }[kind];
  return { from: (((deg + offset) % 360) + 360) % 360, speed };
}

const LANE = 1.8;
/** The pacers ride this far ahead of the rider being studied, each, m. */
const PACER_GAPS = [4, 8, 12] as const;

/** Run `fn` with the catch-up help set to `bonus`, and put it back. */
function withChase<T>(bonus: number, fn: () => T): T {
  const chase = GAME.chase as { bonus: number };
  const saved = chase.bonus;
  chase.bonus = bonus;
  try {
    return fn();
  } finally {
    chase.bonus = saved;
  }
}

/**
 * Run `fn` with every rider free to take a cup, and put the cup rule back. The matched experiment
 * compares a rider alone with the same rider in a bunch, and a rider alone is leading: under the
 * cup rule (the leader leaves the cups) the two arms would differ in who gets a cup as well as in
 * the shelter, and the difference would be counted as shelter. With the cups open to all, the
 * arms differ in the shelter alone: with the draft off they come out exactly level.
 */
function withCupsOpen<T>(fn: () => T): T {
  const pickups = GAME.pickups as { leaderTakes: number };
  const saved = pickups.leaderTakes;
  pickups.leaderTakes = 1;
  try {
    return fn();
  } finally {
    pickups.leaderTakes = saved;
  }
}

/** A plain rider of strength 1, the same for every rider in a matched experiment. */
function plainProfile(track: Track, i: number): RiderProfile {
  return {
    ...(rosterFor(track.course, ROSTER)[i % 6] as RiderProfile),
    strength: 1,
    drafts: false,
    lane: LANE,
  };
}

/** The speed a rider of strength 1 settles to alone in calm air at `s` (a cruise, by the same equation). */
export function calmCruise(track: Track, s: number): number {
  const { grade } = sampleAt(track, s);
  let v = 15;
  for (let i = 0; i < 6000; i++) {
    const a = acceleration(v, grade, 1, 0);
    v = Math.min(GAME.dynamics.maxSpeed, Math.max(0, v + a * GAME.dt));
  }
  return v;
}

export interface SoloCost {
  /** Seconds to ride the stretch alone, and as the rear rider of a bunch of four, in the same wind. */
  readonly solo: number;
  readonly sheltered: number;
  /** Seconds lost per game kilometre by going alone (negative: alone was faster). */
  readonly perKm: number;
  /** The mean headwind and crosswind over the stretch, m/s. */
  readonly head: number;
  readonly cross: number;
}

interface Ride {
  readonly seconds: number;
  readonly head: number;
  readonly cross: number;
}

/**
 * Rides the stretch [from, from + length] and times the rider at the back. With `bunch`, three
 * more riders of the same strength ride ahead (4, 8 and 12 m), wheel-followers under the game's own
 * rules (shelter, rotation, braking): the rider is sheltered in a bunch of four. Without it the rider
 * is alone. Both arms ride the same wind at the same power from the same start, nothing pinned
 * and nothing clamped (`soloCost` opens the cups to every rider, see `withCupsOpen`): whatever the shelter is worth is whatever the rules give it.
 */
function ride(
  track: Track,
  wind: Wind,
  from: number,
  length: number,
  bunch: boolean,
  chase: number,
): Ride {
  const start = calmCruise(track, from);
  /** The steer that keeps the rider in its lane through the bends. */
  const hold = (me: Rider): Control => ({
    steer: clamp((LANE - me.d) * 2 + holdLaneSteer(me.v, sampleAt(track, me.s).curvature), -1, 1),
    action: false,
  });
  return withChase(chase, () => {
    const count = bunch ? 4 : 1;
    const roster = Array.from({ length: count }, (_, i) => ({
      ...plainProfile(track, i),
      drafts: i > 0,
    }));
    let race: Race = createRace(track, roster, wind);
    race = {
      ...race,
      riders: race.riders.map((r, i): Rider => ({
        ...r,
        s: from + (i === 0 ? 0 : PACER_GAPS[i - 1]!),
        d: LANE,
        v: start,
      })),
    };
    let head = 0;
    let cross = 0;
    let steps = 0;
    const maxSteps = length / Math.max(start * 0.3, 3) / GAME.dt;
    let before = from;
    let previous = from;
    while ((race.riders[0] as Rider).s < from + length && steps < maxSteps) {
      race = stepRace(race, hold(race.riders[0] as Rider), track);
      const me = race.riders[0] as Rider;
      const here = windAt(race, track, me.s);
      head += here.head;
      cross += here.cross;
      steps++;
      previous = before;
      before = me.s;
    }
    const me = race.riders[0] as Rider;
    // Interpolate the last step so the time is for exactly `length` metres.
    const over = me.s - (from + length);
    const lastStep = before - previous;
    const frac = lastStep > 0 ? Math.max(0, over) / lastStep : 0;
    return { seconds: (steps - frac) * GAME.dt, head: head / steps, cross: cross / steps };
  });
}

/** Run `fn` with nobody ever in a wake (the draft's lateral window shut), and put it back. */
export function withoutDraft<T>(fn: () => T): T {
  const draft = TUNING.draft as { maxLateral: number };
  const saved = draft.maxLateral;
  draft.maxLateral = 0;
  try {
    return fn();
  } finally {
    draft.maxLateral = saved;
  }
}

/**
 * The matched experiment: the same stretch, the same power, the same start, solo against
 * sheltered. `chase` is the catch-up help's bonus (0: off, the proof; the shipped number: the full
 * rules, for the real legs).
 */
export function soloCost(
  track: Track,
  wind: Wind,
  from: number,
  length: number,
  chase = 0,
): SoloCost {
  const solo = withCupsOpen(() => ride(track, wind, from, length, false, chase));
  const sheltered = withCupsOpen(() => ride(track, wind, from, length, true, chase));
  return {
    solo: solo.seconds,
    sheltered: sheltered.seconds,
    perKm: ((solo.seconds - sheltered.seconds) / length) * 1000,
    head: solo.head,
    cross: solo.cross,
  };
}

/** What one rider got from the shelter over a stretch of one race. */
export interface ShelterLog {
  /** Steps each rider was inside a shelter, and steps counted (roster order). */
  readonly sheltered: number[];
  readonly counted: number[];
  /** The longest unbroken run of sheltered steps each rider had. */
  readonly longestRun: number[];
  /** Sum of (rider d minus its leader's d) over sheltered steps, signed toward downwind. */
  readonly offset: number;
  readonly offsetSteps: number;
  /** Steps the rider at the back of the group had its best shelter across the yellow line, of steps counted. */
  readonly backAcrossLine: number;
  readonly backCounted: number;
}

/** A recorder for `onStep`: reads shelter over the window [from, to] of the player's distance. */
export function shelterRecorder(
  track: Track,
  riders: number,
  window: readonly [number, number],
  downwind: 1 | -1,
): { log: () => ShelterLog; onStep: (before: Race, after: Race) => void } {
  const sheltered = new Array<number>(riders).fill(0);
  const counted = new Array<number>(riders).fill(0);
  const run = new Array<number>(riders).fill(0);
  const longestRun = new Array<number>(riders).fill(0);
  let offset = 0;
  let offsetSteps = 0;
  let backAcrossLine = 0;
  let backCounted = 0;
  return {
    log: () => ({
      sheltered,
      counted,
      longestRun,
      offset,
      offsetSteps,
      backAcrossLine,
      backCounted,
    }),
    onStep(_before, after) {
      const shelters = sheltersOf(after, track);
      let back: { i: number; s: number } | null = null;
      after.riders.forEach((r, i) => {
        if (r.s < window[0] || r.s > window[1]) return;
        counted[i] = (counted[i] ?? 0) + 1;
        const inShelter = r.draft > 0 && r.leader !== null;
        run[i] = inShelter ? (run[i] ?? 0) + 1 : 0;
        longestRun[i] = Math.max(longestRun[i] ?? 0, run[i] ?? 0);
        if (inShelter) {
          sheltered[i] = (sheltered[i] ?? 0) + 1;
          offset += downwind * (r.d - (after.riders[r.leader] as Rider).d);
          offsetSteps++;
        }
        if (back === null || r.s < back.s) back = { i, s: r.s };
      });
      // The rider at the back of the bunch (everyone else within 40 m ahead of it): where is its best shelter?
      if (back !== null && shelters) {
        const me = after.riders[(back as { i: number }).i] as Rider;
        const ahead = after.riders
          .map((r, i) => ({ r, i }))
          .filter(({ r }) => r.s > me.s && r.s - me.s <= GAME.bump.length * 4);
        const near = ahead.sort((a, b) => a.r.s - b.r.s)[0];
        if (near) {
          backCounted++;
          const spot = near.r.d + (shelters[near.i]?.shear ?? 0) * (near.r.s - me.s);
          if (spot < GAME_YELLOW) backAcrossLine++;
        }
      }
    },
  };
}

/** The yellow line is at d = 0; a spot to the left of it is across the line. */
const GAME_YELLOW = 0;

/** Run `fn` with the computer riders and the lab's bots aiming straight behind a wheel as they did before the wind, and put it back. */
export function withoutShelterFollowing<T>(fn: () => T): T {
  const wind = TUNING.wind as { followShelter: number };
  const saved = wind.followShelter;
  wind.followShelter = 0;
  try {
    return fn();
  } finally {
    wind.followShelter = saved;
  }
}
