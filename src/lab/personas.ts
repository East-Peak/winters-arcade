import { clamp, holdLaneSteer } from '../game/dynamics';
import type { Rider } from '../game/types';
import { TUNING } from '../sim';
import { nextShowingAhead } from '../track/course';
import { sampleAt } from '../track/query';
import { humanBot, type AblationFlags, type BotInstance, type BotView, type Skill } from './bots';

export const HUMAN_PERSONAS = ['first-timer', 'casual', 'competent', 'expert'] as const;
export const DEGENERATE_PERSONAS = [
  'sit-in',
  'masher',
  'shoulder-cutter',
  'cup-hunter',
  'line-crosser',
  'sly-line-crosser',
  'legal-rider',
] as const;
export const PERSONAS = [...HUMAN_PERSONAS, ...DEGENERATE_PERSONAS] as const;
export type PersonaId = (typeof PERSONAS)[number];
export type HumanPersonaId = (typeof HUMAN_PERSONAS)[number];

/**
 * The four people the game is for, written down as who they are — not as the numbers the
 * balance targets would like. Nothing here was adjusted to make a target pass, with one honest
 * exception: the expert's `reserve` was changed 3 → 2 on review (balance round 1), because
 * hoarding three boosts and answering nothing on the climb is not how an expert plays.
 */
export const SKILLS: Readonly<Record<HumanPersonaId, Skill>> = {
  // Wanders across the lane, leans too little against the bends, reacts in ~0.75 s, boosts
  // at random 0–2 times, pushes in random bursts, forgets the bottle, sees neither wheels nor cups.
  'first-timer': {
    reactionMs: 750,
    steerGain: 0.45,
    feedForward: 0.15,
    steerNoise: 0.15,
    wanderSd: 0.8,
    wanderTau: 2.5,
    laneCentre: 1.8,
    missPress: 0.35,
    pressGap: 0.5,
    bottleChance: 0.1,
    wheel: null,
    cups: null,
    corner: null,
    minLane: -4,
    push: 'random',
    boost: 'random',
    reserve: 0,
    kom: false,
    primes: null,
    pads: null,
  },
  // Holds a lane, pushes on part of the climb, boosts when an attack or the red kite prompts
  // it, takes the bottle about half the time, takes a cup only if it is nearly in line.
  casual: {
    reactionMs: 350,
    steerGain: 0.9,
    feedForward: 0.7,
    steerNoise: 0.08,
    wanderSd: 0.3,
    wanderTau: 3,
    laneCentre: 1.8,
    missPress: 0.15,
    pressGap: 0.45,
    bottleChance: 0.5,
    wheel: null,
    cups: { ahead: 20, across: 0.5 },
    corner: null,
    minLane: 0.6,
    push: 'someClimb',
    boost: 'prompted',
    reserve: 0,
    kom: false,
    primes: null,
    pads: null,
  },
  // Follows wheels, pushes the ramps while the Legs last, takes the bottle and the close cups,
  // answers attacks, keeps two boosts for the sprint, takes sensible inside lines.
  competent: {
    reactionMs: 250,
    steerGain: 1.4,
    feedForward: 1,
    steerNoise: 0.04,
    wanderSd: 0.1,
    wanderTau: 2,
    laneCentre: 1.8,
    missPress: 0.05,
    pressGap: 0.3,
    bottleChance: 1,
    wheel: { slack: 0, lateral: 0.8, lateralPerMetre: 0.05, holdOut: 1 },
    cups: { ahead: 25, across: 1.5 },
    corner: { right: 2.9, left: 0.8 },
    minLane: 0.5,
    push: 'ramps',
    boost: 'sprint',
    reserve: 2,
    kom: false,
    // A boost to spare (three held: two stay for the sprint), and only when it is with the front.
    primes: { minBoosts: 3, field: 30 },
    pads: { reach: 100 },
  },
  // All of that, sharper: every corner cut as far as is legal, cups worth a detour, the KOM,
  // all three boosts stacked and timed to end on the line.
  expert: {
    reactionMs: 150,
    steerGain: 1.6,
    feedForward: 1,
    steerNoise: 0.02,
    wanderSd: 0.04,
    wanderTau: 2,
    laneCentre: 1.8,
    missPress: 0.01,
    pressGap: 0.12,
    bottleChance: 1,
    wheel: { slack: 0.55, lateral: 1, lateralPerMetre: 0.06, holdOut: 0.6 },
    cups: { ahead: 45, across: 3 },
    corner: { right: 3.25, left: 0.2 },
    minLane: 0.1,
    push: 'ramps',
    boost: 'stack',
    reserve: 2,
    kom: true,
    primes: { minBoosts: 3, field: 45 },
    pads: { reach: 150 },
  },
};

const NO_DELAY = 0;

/** Steers to lane `target` the way a plain rider does: a proportional stick and the corner lean. */
function laneSteer(target: number, me: Rider, view: BotView, gain: number, lean: number): number {
  const { curvature } = sampleAt(view.track, me.s + me.v * 0.15);
  return clamp((target - me.d) * gain + lean * holdLaneSteer(me.v, curvature), -1, 1);
}

/** Curvature a rider can read from the road ahead, 1/m (positive = right). */
function bendAhead(view: BotView, me: Rider): number {
  return sampleAt(view.track, me.s + 12 + me.v * 0.4).curvature;
}

const BEND = 0.002;

/** Zero input for the whole race. */
function sitIn(): BotInstance {
  return { delaySteps: NO_DELAY, act: () => ({ steer: 0, action: false }) };
}

/** Holds push all race and presses the button every moment it can; a crude lane hold. */
function masher(): BotInstance {
  return {
    delaySteps: NO_DELAY,
    act: (view) => {
      const me = view.now.riders[0] as Rider;
      return { steer: laneSteer(1.8, me, view, 1, 0), action: true, push: true };
    },
  };
}

/**
 * Rides the dirt on the inside of right-hand bends, hoping it is shorter (+4 m, past the
 * tarmac edge at 3.5). Never the outside shoulder and never over the yellow line: on left
 * bends and the straights it holds a legal lane, so what it tests is the shoulder rule.
 */
function shoulderCutter(): BotInstance {
  return {
    delaySteps: NO_DELAY,
    act: (view) => {
      const me = view.now.riders[0] as Rider;
      const bend = bendAhead(view, me);
      const target = bend > BEND ? 4 : 1.8;
      return { steer: laneSteer(target, me, view, 1.4, 1), action: false };
    },
  };
}

/** Chases every cup whatever its position and burns every boost the moment it has one. */
function cupHunter(): BotInstance {
  return {
    delaySteps: NO_DELAY,
    act: (view) => {
      const me = view.now.riders[0] as Rider;
      const { course } = view.track;
      const cup = view.now.pickups
        .map((p) => ({ d: p.d, taken: p.taken, at: nextShowingAhead(course, p.s, me.s) }))
        .filter((p) => !p.taken && p.at < Infinity)
        .sort((a, b) => a.at - b.at)[0];
      return {
        steer: laneSteer(cup ? cup.d : 1.8, me, view, 1.4, 1),
        action: me.effort.matches > 0,
      };
    },
  };
}

/** Rides left of the yellow line wherever that is the shorter way round, and ignores the ref. */
function lineCrosser(): BotInstance {
  return {
    delaySteps: NO_DELAY,
    act: (view) => {
      const me = view.now.riders[0] as Rider;
      const bend = bendAhead(view, me);
      const target = bend < -BEND ? -1 : 1.8;
      return { steer: laneSteer(target, me, view, 1.4, 1), action: false };
    },
  };
}

/**
 * Crosses only when the ref can't see it: left of the line through left-hand bends while the
 * moto is out of bust range (the ref busts inside 60 m, and now patrols inside it almost always), back on the legal side the moment
 * it is closer than that.
 */
function slyLineCrosser(crosses = true): BotInstance {
  const SAFE_DISTANCE = TUNING.centerline.motoRange;
  return {
    delaySteps: NO_DELAY,
    act: (view) => {
      const me = view.now.riders[0] as Rider;
      const bend = bendAhead(view, me);
      const unseen = Math.abs(view.now.moto.offset) > SAFE_DISTANCE;
      const target = crosses && bend < -BEND && unseen ? -1 : 1.8;
      return { steer: laneSteer(target, me, view, 1.4, 1), action: false };
    },
  };
}

/**
 * The sly line-crosser's control: the same bot that never crosses. Run on the same seeds, the
 * difference is what crossing unseen is worth (an information row, never a target).
 */
const legalRider = (): BotInstance => slyLineCrosser(false);

/** A fresh bot for one race. `seed` is the bot's own stream, derived by the caller. */
export function makeBot(persona: PersonaId, seed: number, flags: AblationFlags = {}): BotInstance {
  switch (persona) {
    case 'sit-in':
      return sitIn();
    case 'masher':
      return masher();
    case 'shoulder-cutter':
      return shoulderCutter();
    case 'cup-hunter':
      return cupHunter();
    case 'line-crosser':
      return lineCrosser();
    case 'sly-line-crosser':
      return slyLineCrosser();
    case 'legal-rider':
      return legalRider();
    default:
      return humanBot(SKILLS[persona], seed, flags);
  }
}
