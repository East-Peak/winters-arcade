import { AI } from '../ai';
import type { Race } from '../types';

/**
 * Does this rider come past the wheel ahead, or sit on it? Riders who don't draft always
 * come through; wheel-followers do when they are attacking, when the wheel is stuck with
 * the ref, or when it is their turn in the rotation. Decided from the clock and the
 * rider's own state — never from the wheel's exact position — so it cannot flicker.
 */
export function comesThrough(index: number, race: Race, wheelHeld: boolean): boolean {
  const me = race.riders[index];
  if (!me) return false;
  if (!me.profile.drafts || wheelHeld || me.effort.attackTimeLeft > 0) return true;
  return (race.time + index * AI.rotation.stagger) % AI.rotation.period < AI.rotation.turn;
}
