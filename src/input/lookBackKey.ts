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
 */
export function createLookBackKey(win: Window, doc: Document): LookBackKey {
  const down = new Set<string>();
  const onKeyDown = (ev: KeyboardEvent) => {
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
  doc.addEventListener('visibilitychange', onVisibility);
  return {
    held: () => down.size > 0,
    dispose() {
      win.removeEventListener('keydown', onKeyDown);
      win.removeEventListener('keyup', onKeyUp);
      win.removeEventListener('blur', release);
      doc.removeEventListener('visibilitychange', onVisibility);
      down.clear();
    },
  };
}
