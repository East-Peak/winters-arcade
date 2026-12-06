import { finishLine } from '../track/course';
import type { Track } from '../track/types';
import { GAME } from './config';
import type { RiderProfile } from './roster';

/** From this grade down (a fraction: 0.01 is 1 %) a rider is on the flat, descents included. */
const FLAT_UNTIL = 0.01;
/** From this grade up a rider is climbing. Between the two the abilities blend linearly. */
const CLIMB_FROM = 0.04;
/** A match burned this far (metres) from the line or nearer is the sprint for it. */
export const SPRINT_ZONE = 400;

/** What the road and the moment ask of a rider's abilities (see `abilityFactor`). */
export interface AbilityContext {
  /** The gradient under the rider, as a fraction. */
  readonly grade: number;
  /** Burning a match inside the last `SPRINT_ZONE` metres of the race. */
  readonly sprinting: boolean;
  /** `GAME.abilities.on`: 0 is off. */
  readonly on: number;
  /** `GAME.abilities.spread`: how far each ability sits from 1 (0 is none, 1 as written). */
  readonly spread: number;
}

/** An ability pulled toward 1 (or pushed from it) by the spread. At 0 it is exactly 1. */
const spreadOut = (ability: number, spread: number): number => 1 + (ability - 1) * spread;

/**
 * The multiplier on a rider's strength for the road under it: its `flat` ability on the flat, its
 * `climb` on a climb (a straight blend between 1 % and 4 %), times its `sprint` while it sprints for
 * the line. Exactly 1 when the switch is off, and for a rider with no abilities (the player).
 */
export function abilityFactor(profile: RiderProfile, context: AbilityContext): number {
  const { abilities } = profile;
  if (context.on <= 0 || abilities === undefined) return 1;
  const { spread } = context;
  const flat = spreadOut(abilities.flat, spread);
  const climb = spreadOut(abilities.climb, spread);
  const t = Math.min(1, Math.max(0, (context.grade - FLAT_UNTIL) / (CLIMB_FROM - FLAT_UNTIL)));
  const terrain = flat + (climb - flat) * t;
  return context.sprinting ? terrain * spreadOut(abilities.sprint, spread) : terrain;
}

/**
 * How much slower (above 1) or faster (below 1) the rider's Legs drain: its `endurance` through the
 * spread. Exactly 1 when the switch is off, and for a rider with no abilities.
 */
export function enduranceScale(profile: RiderProfile, on: number, spread: number): number {
  const { abilities } = profile;
  return on <= 0 || abilities === undefined ? 1 : spreadOut(abilities.endurance, spread);
}

/**
 * The strength multiplier for a rider at `s` on `track`, from the live switch. The sim marks the
 * sprint for the line only as a match burning (`attackTimeLeft`), so a match burning inside the last
 * `SPRINT_ZONE` metres is the sprint (one lit just outside it counts while it still burns).
 */
export function abilityAt(
  profile: RiderProfile,
  track: Track,
  s: number,
  attackTimeLeft: number,
  grade: number,
): number {
  const { on, spread } = GAME.abilities;
  if (on <= 0 || profile.abilities === undefined) return 1;
  const toLine = finishLine(track.course).at - s;
  const sprinting = attackTimeLeft > 0 && toLine >= 0 && toLine <= SPRINT_ZONE;
  return abilityFactor(profile, { grade, sprinting, on, spread });
}
