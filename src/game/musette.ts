import { drinkBottle, gainMatch, type Effort } from '../sim';
import type { Musette } from '../track/wild';

/**
 * What a feed hand-up gives a rider, by what this race's bag holds. Every bag is at least today's
 * hand-up (the bottle's Legs and one boost), so nothing random takes anything away:
 * - `one`: exactly today's hand-up;
 * - `legs`: the Legs filled to the top, and the boost as always;
 * - `two`: the bottle's Legs and two boosts.
 * Boosts stop at the carry limit.
 */
export function openMusette(effort: Effort, bag: Musette): Effort {
  const drunk = drinkBottle(effort);
  const filled = bag === 'legs' ? { ...drunk, legs: Math.max(drunk.legs, 1) } : drunk;
  const boosted = gainMatch(filled);
  return bag === 'two' ? gainMatch(boosted) : boosted;
}
