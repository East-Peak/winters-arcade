/**
 * Wild cards: chances drawn once per race at the title, the same for every rider, never aimed at
 * anyone. Each card has its own seeded stream (a hash of the seed and the card's salt), so drawing
 * one moves neither the wind (`pickWind`'s own stream) nor the other card. A course without wild
 * data draws none. Pure.
 */

/** A stretch of road (lap metres) where the surprise prime may stand. */
export interface Stretch {
  readonly from: number;
  readonly to: number;
}

/** What a feed bag held: one boost (as the hand-up always gave), a full Legs refill, or two boosts. */
export type Musette = 'one' | 'legs' | 'two';

export const MUSETTES: readonly Musette[] = ['one', 'legs', 'two'];

/** What a course lists for its wild cards. */
export interface WildData {
  /** Where the surprise prime may stand: one place is drawn from these stretches, by their length. */
  readonly surprise: readonly Stretch[];
  /** How often each bag comes up (relative weights). */
  readonly musette: Readonly<Record<Musette, number>>;
}

/** What was drawn for one race. */
export interface Wild {
  /** The surprise prime's place (lap metres), or null when the course has none. */
  readonly surprise: number | null;
  /** What this race's hand-ups hold, for every rider. */
  readonly musette: Musette;
}

/** No wild cards: the hand-up is what it always was. */
export const NO_WILD: Wild = Object.freeze({ surprise: null, musette: 'one' });

/** The surprise prime lands on a multiple of this, metres. */
const PLACE_STEP = 10;

const SALT = { surprise: 0x51ed270b, musette: 0x7f4a7c15 } as const;

/** A uniform number in [0, 1) from a seed and a stream's salt. */
function unit(seed: number, salt: number): number {
  let t = (((seed ^ salt) >>> 0) + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  t = Math.imul(t ^ (t >>> 16), 0x85ebca6b);
  t = Math.imul(t ^ (t >>> 13), 0xc2b2ae35);
  return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
}

function surpriseAt(stretches: readonly Stretch[], u: number): number | null {
  const total = stretches.reduce((sum, s) => sum + (s.to - s.from), 0);
  let at = u * total;
  for (const s of stretches) {
    const length = s.to - s.from;
    if (at < length) {
      const place = Math.round((s.from + at) / PLACE_STEP) * PLACE_STEP;
      return Math.min(s.to, Math.max(s.from, place));
    }
    at -= length;
  }
  const last = stretches[stretches.length - 1];
  return last ? last.to : null;
}

function musetteOf(weights: WildData['musette'], u: number): Musette {
  const total = MUSETTES.reduce((sum, m) => sum + weights[m], 0);
  let at = u * total;
  for (const m of MUSETTES) {
    at -= weights[m];
    if (at < 0) return m;
  }
  return 'one';
}

/** The wild cards a seed gives a course; `NO_WILD` for a course that lists none. */
export function drawWild(data: WildData | undefined, seed: number): Wild {
  if (!data) return NO_WILD;
  return {
    surprise: surpriseAt(data.surprise, unit(seed, SALT.surprise)),
    musette: musetteOf(data.musette, unit(seed, SALT.musette)),
  };
}
