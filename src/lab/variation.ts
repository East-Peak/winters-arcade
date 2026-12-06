import { shippedRoster } from '../game/field';
import { placeAttacksOnPads, type RiderProfile } from '../game/roster';
import { finishLine, type CourseDefinition } from '../track/course';
import { createRng, deriveSeed } from './rng';

/** Strength jitter, as a fraction of each AI rider's strength (uniform ±). */
export const STRENGTH_JITTER = 0.015;
/** Attack-point jitter, metres (uniform ±). */
export const ATTACK_JITTER = 40;
/** The last attack of every rider is the sprint and stays at least this far before the line. */
const SPRINT_MARGIN = 50;
/** Chance that a pair of neighbours on the grid swaps places. */
const NEIGHBOUR_SWAP = 0.35;
/** Chance of one extra swap between any two riders (a really different start). */
const WILD_SWAP = 0.1;

/**
 * One race's field. Starts from ROSTER (so `--set ROSTER…` overrides carry through) and
 * jitters, from the seed alone: AI strengths (±1.5%), every attack point (±40 m, kept in
 * order, the sprint before the line, an attack in reach of a pad placed on it again) and the start order (neighbouring swaps, now and
 * then one longer swap — the player's slot included). The player stays at index 0.
 */
export function variedRoster(seed: number, course: CourseDefinition): RiderProfile[] {
  const rng = createRng(deriveSeed(seed, 'roster'));
  const sprintLimit = finishLine(course).at - SPRINT_MARGIN;
  const shipped = shippedRoster(course);

  const order = shipped
    .map((_, i) => i)
    .sort((a, b) => (shipped[a] as RiderProfile).slot - (shipped[b] as RiderProfile).slot);
  for (let i = 0; i < order.length - 1; i++) {
    if (rng.chance(NEIGHBOUR_SWAP)) {
      [order[i], order[i + 1]] = [order[i + 1] as number, order[i] as number];
    }
  }
  if (rng.chance(WILD_SWAP)) {
    const a = rng.int(0, order.length - 1);
    const b = rng.int(0, order.length - 1);
    [order[a], order[b]] = [order[b] as number, order[a] as number];
  }

  return shipped.map((base, i) => {
    const slot = order.indexOf(i);
    if (i === 0) return { ...base, slot };
    const strength = base.strength * (1 + rng.range(-STRENGTH_JITTER, STRENGTH_JITTER));
    // Jitter first, then place on a pad again: the jitter must not carry an ignition off it.
    const attacksAt = placeAttacksOnPads(
      course,
      base.attacksAt
        .map((at) => at + rng.range(-ATTACK_JITTER, ATTACK_JITTER))
        .sort((a, b) => a - b)
        .map((at, k, all) => (k === all.length - 1 ? Math.min(at, sprintLimit) : at)),
    );
    return { ...base, strength, attacksAt, slot };
  });
}
