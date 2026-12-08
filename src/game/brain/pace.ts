import { fatigueMultiplier } from '../../sim';
import { sampleAt } from '../../track/query';
import { abilityAt } from '../abilities';
import { GAME } from '../config';
import { acceleration } from '../dynamics';
import { windAt } from '../shelters';
import type { Rider } from '../types';
import type { BrainView } from './view';

/**
 * The speed at which a rider of this strength stops accelerating on this road (grade, and the
 * headwind in m/s), riding in clear air with no boost: where the equation of motion balances.
 */
export function freeSpeed(strength: number, grade: number, headwind: number): number {
  let low = 0.5;
  let high: number = GAME.dynamics.maxSpeed;
  const { dynamics } = GAME;
  if (acceleration(high, grade, strength, 0, dynamics, headwind) >= 0) return high;
  if (acceleration(low, grade, strength, 0, dynamics, headwind) <= 0) return low;
  for (let i = 0; i < 40; i++) {
    const mid = (low + high) / 2;
    if (acceleration(mid, grade, strength, 0, dynamics, headwind) > 0) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

/**
 * The pace the field would ride here without this rider: the free speed of the riders who are not
 * in the move, at the blocker's own place, by their strength. It is the physics, not what the field
 * is doing, so a field slowed by the blocker does not drag the floor down with it. Null when the field
 * has nobody in it.
 */
export function fieldPace(view: BrainView): number | null {
  const { index, race, track, me } = view;
  const { members } = race.allocation;
  const { grade } = sampleAt(track, me.s);
  let sum = 0;
  let n = 0;
  // A plain loop and no objects made: this runs every step for a rider sitting up or blocking.
  for (let j = 0; j < race.riders.length; j++) {
    const r = race.riders[j] as Rider;
    if (j === index || members[j] === true || r.finishTime !== null) continue;
    sum +=
      r.profile.strength *
      abilityAt(r.profile, track, me.s, r.effort.attackTimeLeft, grade) *
      fatigueMultiplier(r.effort);
    n++;
  }
  if (n === 0) return null;
  return freeSpeed(sum / n, grade, windAt(race, track, me.s).head);
}
