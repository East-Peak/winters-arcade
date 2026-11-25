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
const UI_TARGETS =
  'input, textarea, select, button, a, [contenteditable]:not([contenteditable="false"])';
const ACTION = new Set([' ', 'spacebar', 'enter', 'arrowup', 'w']);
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
    if (!LEFT.has(key) && !RIGHT.has(key) && !ACTION.has(key) && !EASE.has(key)) return;
    if (ev.target instanceof Element && ev.target.closest(UI_TARGETS)) return;
    ev.preventDefault();
    if (ev.repeat) return;
    down.add(key);
    refreshAction();
  };
  const onKeyUp = (ev: KeyboardEvent) => {
    if (typeof ev.key !== 'string' || !down.delete(ev.key.toLowerCase())) return;
    ev.preventDefault();
    refreshAction();
  };
  const onBlur = () => {
    down.clear();
    refreshAction();
  };

  const unlisten = [listen(target, 'keydown', onKeyDown), listen(target, 'keyup', onKeyUp)];
  // blur is a window event; for an element target it still fires on focus loss.
  target.addEventListener('blur', onBlur);
  if (target !== window) window.addEventListener('blur', onBlur);

  return {
    poll(dt): InputState {
      steer = approachSteer(steer, steerTarget(anyDown(LEFT), anyDown(RIGHT)), dt);
      return { steer, actionPressed: action.consume(), ease: anyDown(EASE) };
    },
    dispose() {
      for (const off of unlisten) off();
      target.removeEventListener('blur', onBlur);
      window.removeEventListener('blur', onBlur);
      down.clear();
      action.reset();
      steer = 0;
    },
  };
}
