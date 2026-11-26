/** The "no boosts" reminder is given at most this often, race seconds. */
export const EMPTY_NAG_SECONDS = 4;

export interface EmptyBoostNag {
  /** Call every step; true when this press deserves the "no boosts left" pop-up. */
  step(
    state: {
      pressed: boolean;
      matches: number;
      burning: boolean;
      held: boolean;
      racing: boolean;
    },
    now: number,
  ): boolean;
  reset(): void;
}

/**
 * Space with nothing to burn used to do nothing and say nothing. Say so once, then leave
 * the player to it: not while a boost is alight (they can see it), not while the ref has
 * them (the button argues), not once the race is over.
 */
export function createEmptyBoostNag(): EmptyBoostNag {
  let lastAt = -Infinity;
  return {
    step({ pressed, matches, burning, held, racing }, now) {
      if (!pressed || matches > 0 || burning || held || !racing) return false;
      if (now - lastAt < EMPTY_NAG_SECONDS) return false;
      lastAt = now;
      return true;
    },
    reset() {
      lastAt = -Infinity;
    },
  };
}
