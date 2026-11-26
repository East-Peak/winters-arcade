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
/** Recent key-downs, newest last: enough to see whether the player is still mashing. */
let recent: { id: string; at: number }[] = [];
const RECENT_KEEP = 8;
/** Space, the arrows and WASD: the keys a sprinter mashes. Tab, Shift and the like are navigation. */
const GAMEPLAY_KEY = /^(Space| |Arrow(Up|Down|Left|Right)|Key[WASD]|[WASD])$/i;

/**
 * Starts watching which keys are held (by `event.code`, capture phase so nothing can
 * swallow the news). Returns the stop function. The game calls this once at boot.
 */
export function trackKeys(target: Window): () => void {
  const onDown = (event: KeyboardEvent): void => {
    if (event.repeat) return;
    down.set(keyId(event), ++presses);
    recent = [...recent, { id: keyId(event), at: performance.now() }].slice(-RECENT_KEEP);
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
    recent = [];
  };
}

/**
 * Is the press being judged (the latest key-down) one of a mash? Only an earlier press of the
 * same key, or of a gameplay key, counts: Tab then Enter is a keyboard user finding the button.
 */
function mashing(now: number): boolean {
  const latest = recent.at(-1);
  if (!latest) return false;
  return recent
    .slice(0, -1)
    .some(
      (earlier) =>
        now - earlier.at < PRESS_QUIET_MS &&
        (earlier.id === latest.id || GAMEPLAY_KEY.test(earlier.id)),
    );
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
      return !mashing(now);
    },
  };
}
