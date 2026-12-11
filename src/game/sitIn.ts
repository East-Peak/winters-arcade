import { TUNING } from '../sim/tuning';
import type { EffortReason } from '../sim/sitInEffort';
import { GAME } from './config';
import { acceleration, clamp } from './dynamics';
import type { Rider } from './types';

export type EffortMode = 'sit-in';
export const parseEffortMode = (params: URLSearchParams): EffortMode | undefined =>
  params.get('effort') === 'sit-in' ? 'sit-in' : undefined;
export const effortSuffix = (mode: EffortMode | undefined): string =>
  mode === 'sit-in' ? '.effort-sit-in' : '';

interface Demand {
  v: number;
  grade: number;
  headwind: number;
  draft: number;
  capacity: number;
  target: number;
  pushing: boolean;
  boosting: number;
  braking: boolean;
}

/** Invert the existing acceleration equation. Flat catch-up can briefly use 115%;
 * by a 4% climb tempo is capped at 101%, leaving climbing surges to Push. */
export function sitInDrive(d: Demand): { power: number; legPower: number; reason: EffortReason } {
  const resistance = -acceleration(d.v, d.grade, 0, d.draft, GAME.dynamics, d.headwind);
  const wanted = resistance + (d.target - d.v) * 0.5;
  const demand = (wanted * Math.max(d.v, GAME.dynamics.powerFloorSpeed)) / GAME.dynamics.power;
  const power = d.braking
    ? 0
    : d.pushing || d.boosting > 1
      ? d.capacity * d.boosting * (d.pushing ? 1 + GAME.push.bonus : 1)
      : clamp(demand, 0, d.capacity * (1.15 - 0.14 * clamp(d.grade / 0.04, 0, 1)));
  return {
    power,
    // Matches supply their own finite burst; sustainable effort still pays for Push.
    legPower: power / Math.max(1, d.boosting),
    reason: power < 0.001 ? 'coasting' : d.draft > 0 ? 'draft' : 'wind',
  };
}

/** Nearby wheels only: no knowledge of a distant breakaway and no speed teleport.
 * Keep a three-meter gap; steering into the shelter remains the rider's job. */
export function tempoTarget(me: Rider, riders: readonly Rider[], solo: number): number {
  let gap = 12;
  let target = solo;
  for (const rider of riders) {
    const ahead = rider.s - me.s;
    if (
      rider.finishTime === null &&
      ahead > 0 &&
      ahead < gap &&
      Math.abs(rider.d - me.d) < GAME.bump.width
    ) {
      gap = ahead;
      target = rider.v + clamp((ahead - 3) * 0.2, -1, 1);
    }
  }
  return target;
}

/** Sustainable tempo keeps the draft's speed benefit, with two percent power saved
 * in full shelter. Solve the same equation as the drive, including wind and gravity. */
export function tempoPace(
  capacity: number,
  grade: number,
  headwind: number,
  draft: number,
): number {
  const shelter = clamp(draft / TUNING.draft.maxReduction, 0, 1);
  const power = capacity * (1 - 0.02 * shelter) * (grade < -0.03 ? 0.95 : 1);
  let low = 0;
  let high: number = GAME.dynamics.maxSpeed;
  for (let i = 0; i < 40; i++) {
    const mid = (low + high) / 2;
    if (acceleration(mid, Math.min(0, grade), power, draft, GAME.dynamics, headwind) > 0) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}
