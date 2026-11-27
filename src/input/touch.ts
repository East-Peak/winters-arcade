import {
  approachSteer,
  createEdgeLatch,
  steerTarget,
  type InputSource,
  type InputState,
} from './core';

export type ActionLabel = 'BOOST' | 'ATTACK' | 'ARGUE';

export interface TouchControls extends InputSource {
  /** `null` dims the button and shows a dash: nothing actionable right now. */
  setAction(label: ActionLabel | null): void;
  /** Hiding also releases every held pointer. */
  setVisible(visible: boolean): void;
}

/** Caller decides whether to build the controls; this is the usual test. */
export function isTouchDevice(win: Window): boolean {
  if (win.matchMedia?.('(pointer: coarse)').matches) return true;
  return (win.navigator?.maxTouchPoints ?? 0) > 0;
}

const SAFE = {
  bottom: 'env(safe-area-inset-bottom, 0px)',
  left: 'env(safe-area-inset-left, 0px)',
  right: 'env(safe-area-inset-right, 0px)',
};

/** The steering zones are this fraction of the root's height, from the bottom. */
const ZONE_HEIGHT = 0.55;

const STYLE = `
.wa-controls {
  position: absolute; inset: 0; pointer-events: none;
  touch-action: none; user-select: none; -webkit-user-select: none;
  -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent;
  font-family: var(--wa-font, ui-rounded, "Arial Rounded MT Bold", "Arial Black", system-ui, sans-serif);
}
.wa-controls[hidden] { display: none; }
.wa-zone {
  position: absolute; bottom: 0; width: 50%; height: ${Math.round(ZONE_HEIGHT * 100)}%; z-index: 1;
  pointer-events: auto; touch-action: none; user-select: none; -webkit-user-select: none;
  -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent;
}
.wa-zone-left { left: 0; }
.wa-zone-right { right: 0; }
.wa-chevron {
  position: absolute; bottom: max(20px, calc(${SAFE.bottom} + 12px));
  font-size: 84px; line-height: 1; font-weight: 900;
  color: var(--wa-ink, #fff); opacity: 0.28; transition: opacity 80ms, transform 80ms;
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.5);
}
.wa-zone-left .wa-chevron { left: max(20px, calc(${SAFE.left} + 12px)); }
.wa-zone-right .wa-chevron { right: max(20px, calc(${SAFE.right} + 12px)); }
.wa-push-hint {
  position: absolute; top: 14%; font-size: 15px; font-weight: 900; letter-spacing: 0.08em;
  color: var(--wa-ink, #fff); opacity: 0.4; text-shadow: 0 2px 6px rgba(0, 0, 0, 0.6);
  transition: opacity 80ms, color 80ms;
}
.wa-zone-left .wa-push-hint { left: max(20px, calc(${SAFE.left} + 12px)); }
.wa-zone-right .wa-push-hint { right: max(20px, calc(${SAFE.right} + 12px)); }
.wa-pushing .wa-push-hint { opacity: 1; color: var(--wa-accent, #ffd21f); }
.wa-zone.wa-down .wa-chevron { opacity: 0.9; color: var(--wa-accent, #ffd21f); transform: scale(1.12); }
.wa-action {
  position: absolute; z-index: 2; pointer-events: auto;
  left: 50%; bottom: max(24px, calc(${SAFE.bottom} + 16px)); transform: translateX(-50%);
  width: max(92px, var(--wa-button-size, 112px)); height: max(92px, var(--wa-button-size, 112px)); box-sizing: border-box;
  border-radius: 50%; padding: 0; margin: 0; appearance: none; -webkit-appearance: none;
  border: 5px solid var(--wa-ink, #fff); background: rgba(16, 18, 26, 0.62);
  color: var(--wa-ink, #fff); font: inherit; font-weight: 900;
  font-size: calc(max(92px, var(--wa-button-size, 112px)) * 0.18);
  letter-spacing: 0.04em; text-transform: uppercase; text-shadow: 0 2px 0 rgba(0, 0, 0, 0.6);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.45);
  touch-action: none; user-select: none; -webkit-user-select: none;
  -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent;
  transition: transform 80ms, background 80ms, opacity 120ms;
}
.wa-action.wa-down { background: var(--wa-accent, #ffd21f); color: #14161c; text-shadow: none; transform: translateX(-50%) scale(0.94); }
.wa-action.wa-disabled { opacity: 0.4; }
`;

type Off = () => void;

/** Typed listener on an element; returns its remover. */
function on<K extends keyof HTMLElementEventMap>(
  target: HTMLElement,
  type: K,
  fn: (e: HTMLElementEventMap[K]) => void,
  options?: AddEventListenerOptions,
): Off {
  target.addEventListener(type, fn, options);
  return () => target.removeEventListener(type, fn, options);
}

/** Untyped listener for non-standard or non-element events (gestures, window, document). */
function onEvent(
  target: EventTarget,
  type: string,
  fn: (e: Event) => void,
  options?: AddEventListenerOptions,
): Off {
  target.addEventListener(type, fn, options);
  return () => target.removeEventListener(type, fn, options);
}

/** A steering finger changes side only after crossing the midpoint by this share of the width. */
const DEAD_BAND = 0.06;

interface Held {
  kind: 'steer' | 'action';
  side: -1 | 1;
  /** A steering thumb high in its zone is also pushing on. */
  push: boolean;
}

/** The top part of each steering zone, as a fraction of the zone's height, is the push band. */
const PUSH_BAND = 0.45;

export function createTouchControls(root: HTMLElement): TouchControls {
  const doc = root.ownerDocument;
  const win = doc.defaultView ?? window;

  const controls = doc.createElement('div');
  controls.className = 'wa-controls';
  const style = doc.createElement('style');
  style.textContent = STYLE;
  const makeZone = (side: 'left' | 'right', glyph: string) => {
    const zone = doc.createElement('div');
    zone.className = `wa-zone wa-zone-${side}`;
    const chevron = doc.createElement('span');
    chevron.className = 'wa-chevron';
    // The top of each zone is the push band: say so where the thumb goes.
    const hint = doc.createElement('span');
    hint.className = 'wa-push-hint';
    hint.textContent = '▲ PUSH';
    zone.append(hint);
    chevron.textContent = glyph;
    chevron.setAttribute('aria-hidden', 'true');
    zone.append(chevron);
    return zone;
  };
  const zoneLeft = makeZone('left', '‹');
  const zoneRight = makeZone('right', '›');
  const button = doc.createElement('button');
  button.className = 'wa-action wa-disabled';
  button.type = 'button';
  button.tabIndex = -1;
  button.textContent = '—';
  button.setAttribute('aria-disabled', 'true');
  controls.append(style, zoneLeft, zoneRight, button);

  // The overlay is absolutely positioned, so root must be a containing block.
  const restorePosition = win.getComputedStyle(root).position;
  const madeRelative = restorePosition === 'static' || restorePosition === '';
  if (madeRelative) root.style.position = 'relative';
  root.append(controls);

  const held = new Map<number, Held>();
  const action = createEdgeLatch();
  // One press per touch: once a finger on the button has fired, it must lift before firing again.
  let spent = false;
  let label: ActionLabel | null = null;
  let steer = 0;

  /** Is this height inside the push band at the top of the steering zones? */
  const inPushBand = (clientY: number): boolean => {
    const box = root.getBoundingClientRect();
    const zoneHeight = box.height * ZONE_HEIGHT;
    const zoneTop = box.top + box.height - zoneHeight;
    return zoneHeight > 0 && clientY < zoneTop + zoneHeight * PUSH_BAND;
  };
  const steeringSide = (side: -1 | 1) =>
    [...held.values()].some((h) => h.kind === 'steer' && h.side === side);
  const actionHeld = () => [...held.values()].some((h) => h.kind === 'action');

  const refresh = () => {
    zoneLeft.classList.toggle('wa-down', steeringSide(-1));
    zoneRight.classList.toggle('wa-down', steeringSide(1));
    button.classList.toggle('wa-down', actionHeld());
  };

  const releaseAll = () => {
    held.clear();
    action.reset();
    refresh();
  };

  const offs: Off[] = [];

  offs.push(
    on(controls, 'pointerdown', (ev) => {
      if (controls.hidden) return;
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      if (!(ev.target instanceof Element)) return;
      const pressed = ev.target.closest<HTMLElement>('.wa-action, .wa-zone');
      if (!pressed) return;
      ev.preventDefault();
      try {
        pressed.setPointerCapture?.(ev.pointerId);
      } catch {
        /* pointer already gone; up/cancel/blur still clean up */
      }
      if (pressed === button) {
        held.set(ev.pointerId, { kind: 'action', side: 1, push: false });
        spent = label !== null;
        if (spent) action.set(true);
      } else {
        const mid = root.getBoundingClientRect();
        const side = ev.clientX < mid.left + mid.width / 2 ? -1 : 1;
        held.set(ev.pointerId, { kind: 'steer', side, push: inPushBand(ev.clientY) });
      }
      refresh();
    }),
    on(controls, 'pointermove', (ev) => {
      const h = held.get(ev.pointerId);
      if (h?.kind !== 'steer') return;
      h.push = inPushBand(ev.clientY);
      const r = root.getBoundingClientRect();
      const offset = ev.clientX - (r.left + r.width / 2);
      const band = r.width * DEAD_BAND;
      if (h.side < 0 && offset > band) h.side = 1;
      else if (h.side > 0 && offset < -band) h.side = -1;
      refresh();
    }),
  );
  // Release on pointerup/pointercancel only: lostpointercapture also fires on benign
  // capture hand-offs and must not drop a finger that is still down.
  const onEnd = (ev: PointerEvent) => {
    const h = held.get(ev.pointerId);
    if (!h) return;
    held.delete(ev.pointerId);
    if (h.kind === 'action' && !actionHeld()) action.set(false);
    refresh();
  };
  offs.push(on(controls, 'pointerup', onEnd), on(controls, 'pointercancel', onEnd));

  // Block scroll, zoom, rubber-banding and the long-press menu over the controls only,
  // so other UI in root (Replay, links, audio gate) keeps working.
  const swallow = (e: Event) => {
    if (!controls.hidden) e.preventDefault();
  };
  const nonPassive = { passive: false };
  for (const type of ['touchstart', 'touchmove', 'contextmenu', 'dblclick'] as const) {
    offs.push(on(controls, type, swallow, nonPassive));
  }
  for (const type of ['gesturestart', 'gesturechange']) {
    offs.push(onEvent(controls, type, swallow, nonPassive));
  }

  // A finger can vanish without pointerup (app switch, in-app browser chrome).
  offs.push(
    onEvent(win, 'blur', releaseAll),
    onEvent(doc, 'visibilitychange', () => {
      if (doc.visibilityState === 'hidden') releaseAll();
    }),
  );

  return {
    poll(dt): InputState {
      const target = steerTarget(steeringSide(-1), steeringSide(1));
      steer = approachSteer(steer, target, dt);
      // Both thumbs down is the phone's way to ease off: squeeze both brakes.
      const push = [...held.values()].some((h) => h.kind === 'steer' && h.push);
      // …unless a thumb is up in the push band: then it is a push, not a squeeze.
      const ease = steeringSide(-1) && steeringSide(1) && !push;
      controls.classList.toggle('wa-easing', ease);
      controls.classList.toggle('wa-pushing', push);
      return { steer, actionPressed: action.consume(), ease, push };
    },
    setAction(next) {
      label = next;
      button.textContent = next ?? '—';
      button.classList.toggle('wa-disabled', next === null);
      button.setAttribute('aria-disabled', String(next === null));
      // A finger that landed on the dark button fires once when it lights up — and only once.
      if (next !== null && actionHeld() && !spent) {
        spent = true;
        action.set(true);
      }
    },
    setVisible(visible) {
      controls.hidden = !visible;
      if (!visible) releaseAll();
    },
    flush() {
      action.reset();
      steer = 0;
    },
    dispose() {
      for (const off of offs) off();
      offs.length = 0;
      controls.remove();
      if (madeRelative) root.style.position = '';
      held.clear();
      action.reset();
      steer = 0;
    },
  };
}
