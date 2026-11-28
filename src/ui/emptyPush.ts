/** The press at empty is answered at most this often, race seconds. */
export const EMPTY_PUSH_SECONDS = 1;

/** The two sounds the owner can choose between by ear: a duck's quack, an engine that will not turn over. */
export type EmptySound = 'quack' | 'engine';

export interface EmptyPush {
  /**
   * Call every step; true when this step's press deserves the "you are out of Legs" answer.
   * `pressed` must be the input's press edge (up to down), never the `pushing` state: the rider
   * holding push through the moment Legs run out is the snap, and the flicker of Legs around
   * the floor is not a press.
   */
  step(
    state: { pressed: boolean; canPush: boolean; held: boolean; racing: boolean },
    now: number,
  ): boolean;
  /** The answer was given some other way at `now` (push held through empty): start the quiet second. */
  answered(now: number): void;
  reset(): void;
}

/**
 * Pressing push with nothing to push with used to do nothing and say nothing: you forgot you
 * were out. Answer it once, then leave the player to it. Modeled on the "No boosts left" nag
 * (emptyBoost.ts); not while the ref has them, and not once the race is over.
 */
export function createEmptyPush(): EmptyPush {
  let lastAt = -Infinity;
  return {
    step({ pressed, canPush, held, racing }, now) {
      if (!pressed || canPush || held || !racing) return false;
      if (now - lastAt < EMPTY_PUSH_SECONDS) return false;
      lastAt = now;
      return true;
    },
    answered(now) {
      lastAt = now;
    },
    reset() {
      lastAt = -Infinity;
    },
  };
}

/** `?empty=quack` or `?empty=engine` picks the sound in any build (the owner auditions it in the published page). */
export function parseEmptySound(params: URLSearchParams, fallback: EmptySound): EmptySound {
  const asked = params.get('empty');
  return asked === 'quack' || asked === 'engine' ? asked : fallback;
}
