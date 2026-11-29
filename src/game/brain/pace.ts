import { powerMultiplier } from '../../sim';
import { sampleAt } from '../../track/query';
import { GAME } from '../config';
import { acceleration } from '../dynamics';
import { windAt } from '../shelters';
import type { BrainView } from './view';

/**
 * The speed at which a rider of this strength stops accelerating on this road (grade, and the
 * headwind in m/s), riding in clear air with no boost: where the equation of motion balances.
 */
export function freeSpeed(strength: number, grade: number, headwind: number): number {
  let low = 0.5;
  let high: number = GAME.dynamics.maxSpeed;
  const f = (v: number): number => acceleration(v, grade, strength, 0, GAME.dynamics, headwind);
  if (f(high) >= 0) return high;
  if (f(low) <= 0) return low;
  for (let i = 0; i < 40; i++) {
    const mid = (low + high) / 2;
    if (f(mid) > 0) low = mid;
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
  let sum = 0;
  let n = 0;
  race.riders.forEach((r, j) => {
    if (j === index || members[j] === true || r.finishTime !== null) return;
    sum += r.profile.strength * powerMultiplier({ ...r.effort, attackTimeLeft: 0, stack: 0 });
    n++;
  });
  if (n === 0) return null;
  const { grade } = sampleAt(track, me.s);
  return freeSpeed(sum / n, grade, windAt(race, track, me.s).head);
}
