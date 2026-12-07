import { UI_TARGETS } from './keyboard';

/** Hold Shift (either side) or C to glance behind. A display key: it never reaches the race. */
export interface LookBackKey {
  held(): boolean;
  dispose(): void;
}

/** Which look-back key an event is, matched by `event.key` case-insensitively (a capital C is still C). */
function lookKeyOf(ev: KeyboardEvent): 'shift' | 'c' | null {
  if (typeof ev.key !== 'string') return null;
  const key = ev.key.toLowerCase();
  return key === 'shift' || key === 'c' ? key : null;
}

/**
 * Tracks the look-back keys on `win`. Like the race keys: a key aimed at a form or a link is its
 * own, Ctrl, Meta or Alt turns it into a shortcut, and losing focus, hiding the page or Cmd going
 * down (macOS swallows the keyups) lets go. Keys are not swallowed: Shift and C keep their meaning.
 *
 * A browser does not always deliver Shift's keyup (the release lands on another window, a system
 * shortcut takes it, a keyboard drops it under several held keys), and the view then stayed looking
 * back with no way round. Every key and pointer event says whether Shift is down, so any one that
 * says it is not lets Shift go: with a steering key held that is within one key repeat.
 */
export function createLookBackKey(win: Window, doc: Document): LookBackKey {
  const down = new Set<string>();
  /** An event that says Shift is up lets it go, whatever happened to its keyup. */
  const syncShift = (ev: KeyboardEvent | MouseEvent) => {
    if (!ev.shiftKey) down.delete('shift');
  };
  const onKeyDown = (ev: KeyboardEvent) => {
    syncShift(ev);
    if (typeof ev.key === 'string' && ev.key.toLowerCase() === 'meta') {
      down.clear();
      return;
    }
    const key = lookKeyOf(ev);
    if (!key || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.target instanceof Element && ev.target.closest(UI_TARGETS)) return;
    down.add(key);
  };
  const onKeyUp = (ev: KeyboardEvent) => {
    syncShift(ev);
    const key = lookKeyOf(ev);
    if (key) down.delete(key);
  };
  const release = () => down.clear();
  const onVisibility = () => {
    if (doc.visibilityState === 'hidden') down.clear();
  };
  win.addEventListener('keydown', onKeyDown);
  win.addEventListener('keyup', onKeyUp);
  win.addEventListener('blur', release);
  win.addEventListener('pointermove', syncShift);
  win.addEventListener('pointerdown', syncShift);
  doc.addEventListener('visibilitychange', onVisibility);
  return {
    held: () => down.size > 0,
    dispose() {
      win.removeEventListener('keydown', onKeyDown);
      win.removeEventListener('keyup', onKeyUp);
      win.removeEventListener('blur', release);
      win.removeEventListener('pointermove', syncShift);
      win.removeEventListener('pointerdown', syncShift);
      doc.removeEventListener('visibilitychange', onVisibility);
      down.clear();
    },
  };
}
