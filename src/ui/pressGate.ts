/** A screen ignores presses for this long after it appears, ms. */
export const PRESS_GRACE_MS = 500;
/**
 * …and ignores a press that follows another key-down this closely, ms: a sprinter still
 * mashing Space through the finish is not choosing anything.
 */
export const PRESS_QUIET_MS = 450;
/**
 * …and ignores everything until there has been a quiet spell this long, after the screen
 * appeared, with no gameplay key or tap: a steady tapper (a sprint rhythm of ~590 ms is under
 * the quiet rule's radar) must not carry a rhythm begun before the screen into a restart.
 */
export const PRESS_SETTLE_MS = 700;

/** Keys held now, by `code`, each stamped with which press it is (so a re-press is a new one). */
/** Synthetic events (some test drivers, some assistive tech) may carry no `code`. */
const keyId = (event: KeyboardEvent): string => event.code || event.key;
const down = new Map<string, number>();
let presses = 0;
/** Recent key-downs, newest last: enough to see whether the player is still mashing. */
let recent: { id: string; at: number }[] = [];
const RECENT_KEEP = 8;
/** Every gameplay key-down and tap, oldest first (a few seconds' worth is plenty). */
let activity: number[] = [];
const ACTIVITY_KEEP = 64;
const noteActivity = (): void => {
  activity = [...activity, performance.now()].slice(-ACTIVITY_KEEP);
};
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
    if (GAMEPLAY_KEY.test(keyId(event))) noteActivity();
  };
  const onUp = (event: KeyboardEvent): void => void down.delete(keyId(event));
  const onBlur = (): void => down.clear();
  target.addEventListener('keydown', onDown, true);
  target.addEventListener('keyup', onUp, true);
  target.addEventListener('blur', onBlur);
  target.addEventListener('pointerdown', noteActivity, true);
  return () => {
    target.removeEventListener('keydown', onDown, true);
    target.removeEventListener('keyup', onUp, true);
    target.removeEventListener('blur', onBlur);
    target.removeEventListener('pointerdown', noteActivity, true);
    down.clear();
    recent = [];
    activity = [];
  };
}

/**
 * Is the press being judged (the latest key-down) one of a mash? Only an earlier press of the
 * same key, or of a gameplay key, counts: Tab then Enter is a keyboard user finding the button.
 */
function mashing(now: number, mashKey: RegExp): boolean {
  const latest = recent.at(-1);
  if (!latest) return false;
  return recent
    .slice(0, -1)
    .some(
      (earlier) =>
        now - earlier.at < PRESS_QUIET_MS && (earlier.id === latest.id || mashKey.test(earlier.id)),
    );
}

/**
 * Has there been a quiet spell of PRESS_SETTLE_MS since the screen appeared? The spell runs
 * between neighbouring moments: the screen appearing, each gameplay key or tap after it, and now.
 */
function settled(shownAt: number, now: number): boolean {
  let previous = shownAt;
  for (const at of [...activity.filter((a) => a > shownAt), now]) {
    if (at - previous >= PRESS_SETTLE_MS) return true;
    previous = at;
  }
  return false;
}

export interface PressGateOptions {
  /**
   * Which keys, pressed just before, make a press a mash. The default is every gameplay key;
   * a menu that the arrows move around in lets arrow-then-Enter through and keeps Space.
   */
  mashKey?: RegExp;
  /**
   * A menu the player opened on purpose (the pause menu) has no rhythm to outlast: skip the
   * quiet-spell rule, under which every click on a button counts against itself, and use this
   * shorter grace, ms.
   */
  deliberateGraceMs?: number;
}

export interface PressGate {
  /** Should a key or tap on this screen count right now? */
  open(): boolean;
}

/**
 * Made when a screen appears. A press counts only once the grace period is over, any key
 * that was already down has been let go, and the player is not still mashing.
 */
export function createPressGate({
  mashKey = GAMEPLAY_KEY,
  deliberateGraceMs,
}: PressGateOptions = {}): PressGate {
  const shownAt = performance.now();
  const heldOver = new Map(down);
  return {
    open() {
      const now = performance.now();
      if (now - shownAt < (deliberateGraceMs ?? PRESS_GRACE_MS)) return false;
      if (deliberateGraceMs === undefined && !settled(shownAt, now)) return false;
      for (const [code, press] of heldOver) if (down.get(code) !== press) heldOver.delete(code);
      if (heldOver.size > 0) return false;
      return !mashing(now, mashKey);
    },
  };
}
