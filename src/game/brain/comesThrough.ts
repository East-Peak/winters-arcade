import { AI } from '../ai';
import type { Race } from '../types';

/**
 * Does this rider come past the wheel ahead, or sit on it? Riders who don't draft always
 * come through; wheel-followers do when they are attacking, when the wheel is stuck with
 * the ref, or when it is their turn in the rotation. Decided from the clock and the
 * rider's own state — never from the wheel's exact position — so it cannot flicker.
 *
 * With tactics (B4): a rider sent to chase or bridge always comes through, in its own time, not the
 * rotation's; and while a move is up the road, a rider in the field who is not working does not
 * come through at all: the bunch that hesitates looks at each other and stays where it is. Being
 * stuck behind a held rider, or attacking, still sends anyone round.
 */
export function comesThrough(index: number, race: Race, wheelHeld: boolean): boolean {
  const me = race.riders[index];
  if (!me) return false;
  if (race.cooperation)
    return me.effort.attackTimeLeft > 0 || race.cooperation.groups.some((g) => g.puller === index);
  if (wheelHeld || me.effort.attackTimeLeft > 0) return true;
  const { intent } = me.brain;
  if (intent === 'chase' || intent === 'bridge') return true;
  // A blocker comes through to the front, and once it holds it, goes round no one.
  if (intent === 'block') return me.brain.memory.hold !== 1;
  if (race.move.move !== null && race.allocation.members[index] === false) return false;
  if (!me.profile.drafts) return true;
  return (race.time + index * AI.rotation.stagger) % AI.rotation.period < AI.rotation.turn;
}
