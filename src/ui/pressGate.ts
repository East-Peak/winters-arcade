/** A screen ignores presses for this long after it appears, ms. */
export const PRESS_GRACE_MS = 500;
/**
 * …and ignores a press that follows another key-down this closely, ms: a sprinter still
 * mashing Space through the finish is not choosing anything.
 */
export const PRESS_QUIET_MS = 450;

/** Keys held now, by `code`, each stamped with which press it is (so a re-press is a new one). */
/** Synthetic events (some test drivers, some assistive tech) may carry no `code`. */
const keyId = (event: KeyboardEvent): string => event.code || event.key;
const down = new Map<string, number>();
let presses = 0;
let lastDownAt = -Infinity;
/** The key-down before the latest one. */
let previousDownAt = -Infinity;

/**
 * Starts watching which keys are held (by `event.code`, capture phase so nothing can
 * swallow the news). Returns the stop function. The game calls this once at boot.
 */
export function trackKeys(target: Window): () => void {
  const onDown = (event: KeyboardEvent): void => {
    if (event.repeat) return;
    down.set(keyId(event), ++presses);
    previousDownAt = lastDownAt;
    lastDownAt = performance.now();
  };
  const onUp = (event: KeyboardEvent): void => void down.delete(keyId(event));
  const onBlur = (): void => down.clear();
  target.addEventListener('keydown', onDown, true);
  target.addEventListener('keyup', onUp, true);
  target.addEventListener('blur', onBlur);
  return () => {
    target.removeEventListener('keydown', onDown, true);
    target.removeEventListener('keyup', onUp, true);
    target.removeEventListener('blur', onBlur);
    down.clear();
    lastDownAt = previousDownAt = -Infinity;
  };
}

export interface PressGate {
  /** Should a key or tap on this screen count right now? */
  open(): boolean;
}

/**
 * Made when a screen appears. A press counts only once the grace period is over, any key
 * that was already down has been let go, and the player is not still mashing.
 */
export function createPressGate(): PressGate {
  const shownAt = performance.now();
  const heldOver = new Map(down);
  return {
    open() {
      const now = performance.now();
      if (now - shownAt < PRESS_GRACE_MS) return false;
      for (const [code, press] of heldOver) if (down.get(code) !== press) heldOver.delete(code);
      if (heldOver.size > 0) return false;
      // The press being judged is the latest key-down; mashing is one just before it.
      return now - previousDownAt >= PRESS_QUIET_MS;
    },
  };
}
