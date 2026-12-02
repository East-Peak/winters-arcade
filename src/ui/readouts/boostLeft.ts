/** The last stretch of a boost, in seconds, in which its bar blinks so the end is felt coming. */
export const BOOST_ENDING_SECONDS = 1;

/** What is remembered between frames: the time the boost had at its start (or latest stack). */
export interface BoostClock {
  readonly full: number;
  readonly left: number;
}

export const NO_BOOST: BoostClock = { full: 0, left: 0 };

export interface BoostReading {
  readonly clock: BoostClock;
  /** 1 at light-up (or a stack), draining steadily to 0 at the end. */
  readonly fraction: number;
  /** In the last second. */
  readonly ending: boolean;
}

/**
 * The boost's time left as a 0..1 fraction of its own length. The sim keeps only the time left, so
 * the length is the most that has been seen since the boost (or its latest stack, which lifts the
 * time back up) began.
 */
export function readBoost(prev: BoostClock, attackTimeLeft: number): BoostReading {
  const left = Number.isFinite(attackTimeLeft) ? Math.max(0, attackTimeLeft) : 0;
  if (left <= 0) return { clock: NO_BOOST, fraction: 0, ending: false };
  // A rise is a new boost or a stack: its length is where the time now stands.
  const full = left > prev.left ? left : Math.max(prev.full, left);
  return {
    clock: { full, left },
    fraction: Math.min(1, Math.max(0, left / full)),
    ending: left <= BOOST_ENDING_SECONDS,
  };
}
