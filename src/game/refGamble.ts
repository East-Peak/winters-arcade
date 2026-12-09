import { refSees } from '../sim/centerline';
import { REF_RULE } from './config';
import type { Race } from './types';
export { refSees } from '../sim/centerline';

/** Signed moto offset: positive is ahead. The ref always faces up the road. */
export function gambleOffset(s: number): number {
  const { center, amplitude, period } = REF_RULE;
  return center + amplitude * Math.sin((2 * Math.PI * s) / period);
}

export interface RefCue {
  readonly state: 'CLEAR' | 'APPROACHING' | 'WATCHING';
  readonly direction: 'AHEAD' | 'BEHIND';
  readonly motion: 'CLOSING' | 'RECEDING' | 'STEADY';
}

/** Conservative half-second warning, including both ends of the swept interval. */
export function refCue(offset: number, velocity: number): RefCue {
  const next = offset + velocity * 0.5;
  const soon = Math.min(offset, next) <= 15 && Math.max(offset, next) >= -60;
  return {
    state: refSees(offset) ? 'WATCHING' : soon ? 'APPROACHING' : 'CLEAR',
    direction: offset >= 0 ? 'AHEAD' : 'BEHIND',
    motion: Math.abs(velocity) < 1e-9 ? 'STEADY' : offset * velocity < 0 ? 'CLOSING' : 'RECEDING',
  };
}

/** Current signed relative speed; at creation use the patrol's analytic derivative. */
export function gambleVelocity(race: Race): number {
  if (race.moto.offsetVelocity !== undefined) return race.moto.offsetVelocity;
  const me = race.riders[0];
  if (!me) return 0;
  const { amplitude, period } = REF_RULE;
  return amplitude * ((2 * Math.PI) / period) * Math.cos((2 * Math.PI * me.s) / period) * me.v;
}

export function parseRefRule(params: URLSearchParams): 'gamble' | undefined {
  return params.get('ref') === 'gamble' ? 'gamble' : undefined;
}
