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

/** Invert the existing acceleration equation. Tempo can ask for 115% of sustainable
 * power, but cannot match an arbitrarily fast wheel. Push and matches remain deliberate. */
export function sitInDrive(d: Demand): { power: number; reason: EffortReason } {
  const resistance = -acceleration(d.v, d.grade, 0, d.draft, GAME.dynamics, d.headwind);
  const wanted = resistance + (d.target - d.v) * 0.5;
  const demand = (wanted * Math.max(d.v, GAME.dynamics.powerFloorSpeed)) / GAME.dynamics.power;
  const power = d.braking
    ? 0
    : d.pushing || d.boosting > 1
      ? d.capacity * d.boosting * (d.pushing ? 1 + GAME.push.bonus : 1)
      : clamp(demand, 0, d.capacity * 1.15);
  return { power, reason: power < 0.001 ? 'coasting' : d.draft > 0 ? 'draft' : 'wind' };
}

/** Nearby wheels only: no knowledge of a distant breakaway and no speed teleport.
 * Keep a three-meter gap; steering into the shelter remains the rider's job. */
export function tempoTarget(me: Rider, riders: readonly Rider[], solo: number): number {
  let gap = 12;
  let target = solo;
  for (const rider of riders) {
    const ahead = rider.s - me.s;
    if (rider.finishTime === null && ahead > 0 && ahead < gap && Math.abs(rider.d - me.d) < 1.2) {
      gap = ahead;
      target = rider.v + clamp((ahead - 3) * 0.2, -1, 1);
    }
  }
  return target;
}
