import {
  approachSteer,
  createEdgeLatch,
  steerTarget,
  type InputSource,
  type InputState,
} from './core';

const LEFT = new Set(['arrowleft', 'a']);
const RIGHT = new Set(['arrowright', 'd']);
const ACTION = new Set([' ', 'spacebar', 'enter', 'arrowup', 'w']);

/** Matches by `event.key` (layout-aware), case-insensitively. */
export function createKeyboardInput(target: Window | HTMLElement): InputSource {
  const down = new Set<string>();
  const action = createEdgeLatch();
  let steer = 0;

  const anyDown = (keys: Set<string>) => [...down].some((k) => keys.has(k));
  const refreshAction = () => action.set(anyDown(ACTION));

  const onKeyDown = (e: Event) => {
    const ev = e as KeyboardEvent;
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const key = ev.key.toLowerCase();
    if (!LEFT.has(key) && !RIGHT.has(key) && !ACTION.has(key)) return;
    ev.preventDefault();
    if (ev.repeat) return;
    down.add(key);
    refreshAction();
  };
  const onKeyUp = (e: Event) => {
    const key = (e as KeyboardEvent).key.toLowerCase();
    if (!down.delete(key)) return;
    (e as KeyboardEvent).preventDefault();
    refreshAction();
  };
  const onBlur = () => {
    down.clear();
    refreshAction();
  };

  target.addEventListener('keydown', onKeyDown);
  target.addEventListener('keyup', onKeyUp);
  // blur is a window event; for an element target it still fires on focus loss.
  target.addEventListener('blur', onBlur);
  if (target !== window) window.addEventListener('blur', onBlur);

  return {
    poll(dt): InputState {
      steer = approachSteer(steer, steerTarget(anyDown(LEFT), anyDown(RIGHT)), dt);
      return { steer, actionPressed: action.consume() };
    },
    dispose() {
      target.removeEventListener('keydown', onKeyDown);
      target.removeEventListener('keyup', onKeyUp);
      target.removeEventListener('blur', onBlur);
      window.removeEventListener('blur', onBlur);
      down.clear();
      action.reset();
      steer = 0;
    },
  };
}
