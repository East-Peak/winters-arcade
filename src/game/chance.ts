import type { Wind } from '../sim';
import type { Wild } from '../track/wild';
import { MUSETTES } from '../track/wild';

/**
 * Chance for the bunch's tactics, as a pure function: there is no random state anywhere in a race,
 * so a replay (and a golden) rides the same decisions. A draw is a hash of three things, the race,
 * the whole second and the rider, and nothing else.
 */

/** An integer that stands for this race: what its title drew (the wind and the wild cards). */
export function raceKey(wind: Wind, wild: Wild): number {
  let h = 0x811c9dc5;
  const mix = (n: number): void => {
    h = Math.imul(h ^ (Math.round(n * 16) | 0), 0x01000193) >>> 0;
  };
  mix(wind.from);
  mix(wind.speed);
  mix(wild.surprise ?? -1);
  mix(MUSETTES.indexOf(wild.musette));
  return h;
}

/** A number in [0, 1) for this race, this tick and this rider: always the same for the same three. */
export function drawAt(key: number, tick: number, rider: number): number {
  let h = Math.imul(key ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (tick + 0x7f4a7c15), 0xc2b2ae35);
  h = Math.imul(h ^ (rider * 0x27d4eb2f + 1), 0x165667b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
