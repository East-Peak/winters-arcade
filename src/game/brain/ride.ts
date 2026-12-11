import { widthLane, widthBounds } from '../widthRace';
import { sampleAt } from '../../track/query';
import { closedPack, packLanes } from '../megaPack';
import { TUNING } from '../../sim';
import { nextShowingAhead, occurrenceIndex, occurrences } from '../../track/course';
import { racePrimes } from '../racePrimes';
import { AI } from '../ai';
import { GAME } from '../config';
import type { Control, Memory } from '../types';
import { comesThrough } from './comesThrough';
import type { Intent, Thought } from './intent';
import { fieldPace } from './pace';
import { steerToward, type BrainView } from './view';

/** Each layer is given the lane chosen so far and returns the lane it wants instead (or the same). */
type LaneLayer = (view: BrainView, lane: number) => number;

/**
 * Wheel-followers sit in the lane of the rider ahead. A rider sent to work (chase, bridge, block)
 * does not: it keeps its own lane to the wheel, so it can come round on the side it is on.
 */
const followWheel: LaneLayer = ({ me, wheel }, lane) =>
  me.profile.drafts && wheel && wheel.lane !== null && me.brain.intent === 'ride'
    ? wheel.lane
    : lane;

/** The feed zone this rider is heading for: one whose bottle they have not been handed yet. */
const takeBottle: LaneLayer = ({ me, track }, lane) => {
  if (!me.profile.takesBottle) return lane;
  for (const f of occurrences(track.course, 'feed')) {
    if (
      !me.bottlesTaken.includes(f.occurrence) &&
      me.s > f.handUp - AI.bottleApproach &&
      me.s < f.handUp + TUNING.feed.halfLength
    ) {
      return AI.bottleLane;
    }
  }
  return lane;
};

/** An espresso just ahead and nearly in line: swing over for it, like anyone would. */
const takeCup: LaneLayer = ({ me, race, track }, lane) => {
  if (me.effort.matches >= TUNING.effort.maxMatches) return lane;
  const cup = race.pickups.find(
    (p) =>
      !p.taken &&
      Math.abs(p.d - me.d) < AI.cupReach &&
      nextShowingAhead(track.course, p.s, me.s) - me.s < AI.cupRange,
  );
  return cup ? cup.d : lane;
};

/** Go round the player early, before running up their wheel: nobody waits behind them. */
const passWheel: LaneLayer = ({ index, me, race, track, wheel }, lane) => {
  const range = wheel?.isPlayer ? AI.playerPassRange : AI.passRange;
  if (!wheel || wheel.gap >= range || !comesThrough(index, race, wheel.held || wheel.isPlayer)) {
    return lane;
  }
  // Commit to the side already taken; pick one only when sitting dead behind the wheel.
  const offset = me.d - wheel.d;
  let side = Math.abs(offset) > 0.15 ? Math.sign(offset) : wheel.d > 1.8 ? -1 : 1;
  const bounds = track.widthProfile
    ? widthBounds(track, me.s)
    : packLanes(track.course, race.riders.length);
  if (wheel.d + side * AI.passRoom > bounds.max || wheel.d + side * AI.passRoom < bounds.min)
    side = -side;
  return wheel.d + side * AI.passRoom;
};

/**
 * The lane this rider is steering for: its own, then each layer's say in turn, each overriding the
 * one before (the order is the precedence, pinned by ai.test.ts). Written out in a line rather than
 * looped over a table of layers: it is the hottest code in the sim, and a call through an array
 * of functions cannot be inlined.
 */
export function resourceLane(view: BrainView, lane: number): number {
  return takeCup(view, takeBottle(view, lane));
}

export function rideLane(view: BrainView): number {
  if (view.track.widthProfile)
    return resourceLane(view, widthLane(view.track, view.me, view.race.riders));
  if (closedPack(view.track.course, view.race.riders.length)) {
    // Eight files spread over the tarmac; look into a turn before funneling into it.
    let bend = 0;
    for (const ahead of [0, 10, 20, 30])
      bend = Math.max(bend, Math.abs(sampleAt(view.track, view.me.s + ahead).curvature));
    const spread = Math.max(0.2, 1 - bend * 60);
    let lane = (-2.8 + (view.me.profile.slot % 8) * 0.8) * spread;
    // Take nearby shelter without pulling the whole field into one file.
    if (view.wheel?.lane != null && Math.abs(view.wheel.lane - lane) < 0.4)
      lane = followWheel(view, lane);
    lane = takeBottle(view, lane);
    lane = takeCup(view, lane);
    return view.wheel && Math.abs(view.wheel.d - view.me.d) < AI.passRoom
      ? passWheel(view, lane)
      : lane;
  }
  let lane = view.me.profile.lane;
  lane = followWheel(view, lane);
  lane = takeBottle(view, lane);
  lane = takeCup(view, lane);
  return passWheel(view, lane);
}

/** The separate attack channel: press the button when the rider's script says it is time. */
export function attackNow({ me }: BrainView): boolean {
  const next = me.profile.attacksAt[me.attacksUsed];
  return next !== undefined && me.s >= next;
}

/** What a rider's prime sprint says this step: press, and what to remember. */
interface Sprint {
  readonly press: boolean;
  readonly memory?: Memory;
}

/**
 * The opportunistic channel: a sprint for the next prime. It is decided once, when the leading
 * rider rings the bell (300 m out): sprint only with at least `GAME.prime.minBoosts` boosts, within
 * `GAME.prime.field` metres of the front, and never if the profile is timid. The rider then presses
 * once, `GAME.prime.sprintLead` metres before the line. The press is marked opportunistic, so it is
 * never counted against the script, and it waits its turn behind a scripted press. Memory: `primeAt` (the line decided about) and `primeSprint`
 * (1 while a sprint is still to be pressed).
 */
export function primeSprint(
  { me, race, track }: BrainView,
  scripted = false,
  memory: Memory = me.brain.memory,
): Sprint {
  let front = -Infinity;
  for (const r of race.riders) front = Math.max(front, r.s);
  // Only a prime whose bell has rung is known: the drawn one's place is nothing to a rider before it.
  const prime = racePrimes(occurrenceIndex(track.course), race.wild).find(
    (p) =>
      p.at > me.s &&
      front >= p.at - GAME.prime.announce &&
      !race.primesWon.some((w) => w.occurrence === p.occurrence),
  );
  if (!prime) return { press: false };
  let known = memory;
  if (memory.primeAt !== prime.at) {
    const sprints =
      me.profile.timid !== true &&
      me.effort.matches >= GAME.prime.minBoosts &&
      front - me.s <= GAME.prime.field;
    known = { ...memory, primeAt: prime.at, primeSprint: sprints ? 1 : 0 };
  }
  const press =
    known.primeSprint === 1 &&
    !scripted &&
    prime.at - me.s <= GAME.prime.sprintLead &&
    me.windUp === 0 &&
    me.effort.matches > 0;
  if (press) known = { ...known, primeSprint: 0 };
  return known === memory ? { press } : { press, memory: known };
}

/** Eases this step if the rider is the one sitting up at the front of the field and above its share of the pace. */
function sitsUp(view: BrainView, pressing: boolean): boolean {
  const { index, me, race } = view;
  if (race.allocation.sitUp !== index || pressing) return false;
  if (me.effort.attackTimeLeft > 0 || me.windUp > 0) return false;
  const pace = fieldPace(view);
  return pace !== null && me.v > GAME.hesitate.share * pace + SIT_MARGIN;
}

/** It starts to ease again this far (m/s) above its share, so it does not hunt about it. */
const SIT_MARGIN = 0.1;

/**
 * Today's policy for one step: ride the lane the layers choose, attack where the script says, and
 * sprint for a prime when the rider's own memory says to. Chasing is this same riding with push held.
 */
export function ridePlan(
  view: BrainView,
  memory: Memory = view.me.brain.memory,
  channels: { readonly sprint?: boolean; readonly script?: boolean } = {},
): Thought {
  const lane = rideLane(view);
  // The script's attacks wait where a job says so (a block); they fire again when the rider rides.
  const scripted = channels.script === false ? false : attackNow(view);
  // A prime sprint is allowed in ride and chase only; its memory is carried through the others.
  const sprint = channels.sprint === false ? NO_SPRINT : primeSprint(view, scripted, memory);
  const control: Control = {
    steer: steerToward(view, lane),
    action: scripted || sprint.press,
    // The new controls pair a deliberate attack with Push for rivals and humans alike.
    ...(view.race.effortMode === 'sit-in' && view.me.effort.attackTimeLeft > 0 && { push: true }),
    // A press that is only the sprint is the rider's own; the script keeps its place.
    ...(sprint.press && { opportunistic: true }),
    ...(sitsUp(view, scripted || sprint.press) && { ease: true }),
  };
  return sprint.memory ? { control, lane, memory: sprint.memory } : { control, lane };
}

const NO_SPRINT: Sprint = { press: false };

/**
 * Today's policy as one rider's brain. It never hands over to another intent by itself: the race's
 * allocation sends a rider to chase (see `think`). (Braking is a channel over every intent.)
 */
export const rideIntent: Intent = { think: (view, memory) => ridePlan(view, memory) };
