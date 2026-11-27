import { isHeld } from '../sim';
import { GAME } from './config';
import type { Rider } from './types';

/**
 * Which wheels a rider leaves out. Both users of the ceiling say what they mean by name, and
 * anything not said is not left out.
 */
export interface Look {
  /** Wheels further up the road than this (m) are out of sight. */
  readonly range?: number;
  /** The ref's held rider and the player are gone round, not braked for. */
  readonly goneRound?: boolean;
  /**
   * The rider's sideways speed now, m/s (positive to the right): a wheel it will have steered clear
   * of by the time it reaches it is not in its line. (AI anticipation: it reads its own steer.)
   */
  readonly lateral?: number;
  /**
   * Seconds to spare (negative: that many short): a wheel the rider can still steer clear of at full
   * steer, by this margin, is left out. (The road: it does not slow a rider who has not yet used the
   * way out it has.)
   */
  readonly spare?: number;
  /**
   * The wheel this rider is sheltering behind. It is held to even when it is off to one side (the
   * shelter swings downwind of the wheel, past the width the road leaves out), and it is never
   * "steered clear of": the rider means to stay in its shelter.
   */
  readonly sheltering?: Rider;
}

/**
 * The fastest `me` can be going and still shed its speed down to a slower wheel's by the time it
 * is a bump length behind it, braking at `decel` (m/s²) the whole way: sqrt(v² + 2·a·room),
 * where `v` is the wheel's speed and `room` is the distance left before the bump length. Taken
 * over every slower rider ahead in `me`'s line (within the bump width across) that `look` does
 * not leave out. Infinity when there is none, so `Math.min(speed, ceiling)` is a no-op.
 */
export function ceilingBehind(
  me: Rider,
  riders: readonly Rider[],
  decel: number,
  look: Look = {},
): number {
  const { range = Infinity, goneRound = false, lateral = 0, spare, sheltering } = look;
  const { length, width } = GAME.bump;
  let ceiling = Infinity;
  for (const other of riders) {
    const gap = other.s - me.s;
    if (other === me || gap <= 0 || gap > range || other.v >= me.v) continue;
    const across = other.d - me.d;
    const apart = Math.abs(across);
    const chosen = other === sheltering;
    if ((apart >= width && !chosen) || (goneRound && (other.isPlayer || isHeld(other.penalty))))
      continue;
    const room = Math.max(0, gap - length);
    if (!chosen && (lateral !== 0 || spare !== undefined)) {
      const toContact = room / (me.v - other.v);
      // Seconds for sideways speed `rate` (away from the wheel) to open the bump width.
      const toClear = (rate: number): number => (rate > 0 ? (width - apart) / rate : Infinity);
      const away = across > 0 ? -lateral : lateral;
      if (toClear(across === 0 ? Math.abs(lateral) : away) <= toContact) continue;
      if (spare !== undefined && toContact > toClear(GAME.steering.speed) + spare) continue;
    }
    ceiling = Math.min(ceiling, Math.sqrt(other.v * other.v + 2 * decel * room));
  }
  return ceiling;
}
