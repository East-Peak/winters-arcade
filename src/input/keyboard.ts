import {
  approachSteer,
  createEdgeLatch,
  steerTarget,
  type InputSource,
  type InputState,
} from './core';

const LEFT = new Set(['arrowleft', 'a']);
const RIGHT = new Set(['arrowright', 'd']);
/** Keys aimed at these keep their native behaviour (menus, forms, links). */
export const UI_TARGETS =
  'input, textarea, select, button, a, [contenteditable]:not([contenteditable="false"])';
/** The boost is on Space and nothing else: it must never fire by accident. */
const ACTION = new Set([' ', 'spacebar']);
const PUSH = new Set(['arrowup', 'w']);
const EASE = new Set(['arrowdown', 's']);

/** Typed add/remove across the Window | HTMLElement union (their overloads don't unify). */
function listen(
  target: Window | HTMLElement,
  type: 'keydown' | 'keyup',
  fn: (e: KeyboardEvent) => void,
): () => void {
  if ('document' in target) {
    target.addEventListener(type, fn);
    return () => target.removeEventListener(type, fn);
  }
  target.addEventListener(type, fn);
  return () => target.removeEventListener(type, fn);
}

/** Matches by `event.key` (layout-aware), case-insensitively. */
export function createKeyboardInput(target: Window | HTMLElement): InputSource {
  const down = new Set<string>();
  /** Held when a race began: ignored until let go, so the start press is not also a boost. */
  const stale = new Set<string>();
  const action = createEdgeLatch();
  let steer = 0;

  const anyDown = (keys: Set<string>) => [...down].some((k) => keys.has(k));
  const refreshAction = () => action.set(anyDown(ACTION));

  const onKeyDown = (ev: KeyboardEvent) => {
    if (typeof ev.key !== 'string') return;
    const key = ev.key.toLowerCase();
    if (key === 'meta') {
      // macOS swallows keyups while Cmd is held; drop everything rather than stick.
      onBlur();
      return;
    }
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (![LEFT, RIGHT, ACTION, EASE, PUSH].some((keys) => keys.has(key))) return;
    if (ev.target instanceof Element && ev.target.closest(UI_TARGETS)) return;
    ev.preventDefault();
    if (ev.repeat || stale.has(key)) return;
    down.add(key);
    refreshAction();
  };
  const onKeyUp = (ev: KeyboardEvent) => {
    if (typeof ev.key !== 'string') return;
    stale.delete(ev.key.toLowerCase());
    if (!down.delete(ev.key.toLowerCase())) return;
    ev.preventDefault();
    refreshAction();
  };
  const onBlur = () => {
    down.clear();
    stale.clear();
    refreshAction();
  };

  const unlisten = [listen(target, 'keydown', onKeyDown), listen(target, 'keyup', onKeyUp)];
  // blur is a window event; for an element target it still fires on focus loss.
  target.addEventListener('blur', onBlur);
  if (target !== window) window.addEventListener('blur', onBlur);

  return {
    poll(dt): InputState {
      steer = approachSteer(steer, steerTarget(anyDown(LEFT), anyDown(RIGHT)), dt);
      const ease = anyDown(EASE);
      // Easing off wins if both are held: you cannot push and coast at once.
      return { steer, actionPressed: action.consume(), ease, push: anyDown(PUSH) && !ease };
    },
    flush() {
      for (const key of down) stale.add(key);
      down.clear();
      action.reset();
      steer = 0;
    },
    dispose() {
      for (const off of unlisten) off();
      target.removeEventListener('blur', onBlur);
      window.removeEventListener('blur', onBlur);
      down.clear();
      stale.clear();
      action.reset();
      steer = 0;
    },
  };
}
