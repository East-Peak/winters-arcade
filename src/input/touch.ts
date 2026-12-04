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

/*
 * One job per thumb. The left thumb steers: two arrows side by side in the bottom left corner,
 * on a pad a little bigger than they are. The right thumb is the effort: a big PUSH button in the
 * bottom right corner, BOOST straight above it and a smaller EASE beside it (the stylesheet can
 * move EASE: a portrait phone stacks it on top of BOOST, clear of the rider). The sizes and edges
 * are custom properties (--ctl-*) that the stage's stylesheet sets per orientation, so the
 * HUD can keep its own pieces clear of them; the fallbacks here are a portrait phone's.
 */
const EDGE_L = 'var(--ctl-l, max(16px, calc(env(safe-area-inset-left, 0px) + 8px)))';
const EDGE_R = 'var(--ctl-r, max(16px, calc(env(safe-area-inset-right, 0px) + 8px)))';
const EDGE_B = 'var(--ctl-b, max(16px, calc(env(safe-area-inset-bottom, 0px) + 8px)))';
const GAP = 'var(--ctl-gap, 10px)';
const KEY = 'var(--ctl-key, 72px)';
const PUSH = 'var(--ctl-push, 108px)';
const BOOST = 'var(--ctl-boost, 92px)';
const EASE = 'var(--ctl-ease, 64px)';

const STYLE = `
.wa-controls {
  position: absolute; inset: 0; pointer-events: none;
  touch-action: none; user-select: none; -webkit-user-select: none;
  -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent;
  font-family: var(--wa-font, ui-rounded, "Arial Rounded MT Bold", "Arial Black", system-ui, sans-serif);
}
.wa-controls[hidden] { display: none; }
.wa-steer, .wa-push, .wa-ease, .wa-action {
  position: absolute; z-index: 1; pointer-events: auto; box-sizing: border-box;
  touch-action: none; user-select: none; -webkit-user-select: none;
  -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent;
}
.wa-steer {
  left: 0; bottom: 0;
  width: calc(${EDGE_L} + ${KEY} * 2 + ${GAP} + 24px);
  height: calc(${EDGE_B} + ${KEY} + 32px);
}
.wa-key {
  position: absolute; bottom: ${EDGE_B}; width: ${KEY}; height: ${KEY};
  display: grid; place-items: center; box-sizing: border-box; border-radius: 18px;
  border: 3px solid rgba(255, 255, 255, 0.5); background: rgba(16, 18, 26, 0.38);
  color: var(--wa-ink, #fff); font-size: 56px; line-height: 1; font-weight: 900;
  padding-bottom: 6px; text-shadow: 0 2px 6px rgba(0, 0, 0, 0.5);
  transition: background 80ms, color 80ms, transform 80ms;
}
.wa-key-left { left: ${EDGE_L}; }
.wa-key-right { left: calc(${EDGE_L} + ${KEY} + ${GAP}); }
.wa-key.wa-down { background: var(--wa-accent, #ffd21f); color: #14161c; text-shadow: none; transform: scale(0.94); }
.wa-push, .wa-ease, .wa-action {
  display: grid; place-items: center; border-radius: 50%; padding: 0; margin: 0;
  appearance: none; -webkit-appearance: none;
  border: 5px solid var(--wa-ink, #fff); background: rgba(16, 18, 26, 0.62);
  color: var(--wa-ink, #fff); font: inherit; font-weight: 900; letter-spacing: 0.04em;
  text-transform: uppercase; text-shadow: 0 2px 0 rgba(0, 0, 0, 0.6);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.45);
  transition: transform 80ms, background 80ms, opacity 120ms;
}
.wa-push {
  right: ${EDGE_R}; bottom: ${EDGE_B}; width: ${PUSH}; height: ${PUSH};
  border-color: var(--wa-accent, #ffd21f); font-size: calc(${PUSH} * 0.2);
}
.wa-action {
  right: calc(${EDGE_R} + (${PUSH} - ${BOOST}) / 2);
  bottom: calc(${EDGE_B} + ${PUSH} + ${GAP});
  width: ${BOOST}; height: ${BOOST}; font-size: calc(${BOOST} * 0.18);
}
.wa-ease {
  right: var(--ctl-ease-r, calc(${EDGE_R} + ${PUSH} + ${GAP}));
  bottom: var(--ctl-ease-b, calc(${EDGE_B} + (${PUSH} - ${EASE}) / 2));
  width: ${EASE}; height: ${EASE}; border-width: 4px; font-size: calc(${EASE} * 0.22);
}
.wa-push.wa-down, .wa-ease.wa-down, .wa-action.wa-down {
  background: var(--wa-accent, #ffd21f); color: #14161c; text-shadow: none; transform: scale(0.94);
}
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

/** A steering thumb changes arrow only after crossing the gap between them by this many px. */
const DEAD_BAND_PX = 8;

/** What one finger is doing: it belongs to the control it landed on until it lifts. */
type Held =
  { kind: 'steer'; side: -1 | 1 } | { kind: 'push' } | { kind: 'ease' } | { kind: 'action' };

export function createTouchControls(root: HTMLElement): TouchControls {
  const doc = root.ownerDocument;
  const win = doc.defaultView ?? window;
  const make = (tag: string, className: string, text = ''): HTMLElement => {
    const node = doc.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
  };

  const controls = make('div', 'wa-controls');
  const style = doc.createElement('style');
  style.textContent = STYLE;
  const keyLeft = make('span', 'wa-key wa-key-left', '‹');
  const keyRight = make('span', 'wa-key wa-key-right', '›');
  const steerPad = make('div', 'wa-steer');
  steerPad.append(keyLeft, keyRight);
  const pushPad = make('div', 'wa-push', 'PUSH');
  const easePad = make('div', 'wa-ease', 'EASE');
  for (const node of [keyLeft, keyRight]) node.setAttribute('aria-hidden', 'true');
  const button = doc.createElement('button');
  button.className = 'wa-action wa-disabled';
  button.type = 'button';
  button.tabIndex = -1;
  button.textContent = '—';
  button.setAttribute('aria-disabled', 'true');
  controls.append(style, steerPad, easePad, pushPad, button);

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

  /** The middle of the gap between the arrows: left of it steers left. */
  const splitX = (): number => {
    const a = keyLeft.getBoundingClientRect();
    const b = keyRight.getBoundingClientRect();
    if (a.width > 0 && b.width > 0) return (a.right + b.left) / 2;
    const pad = steerPad.getBoundingClientRect();
    return pad.left + pad.width / 2;
  };
  const holding = (kind: Held['kind']) => [...held.values()].some((h) => h.kind === kind);
  const steeringSide = (side: -1 | 1) =>
    [...held.values()].some((h) => h.kind === 'steer' && h.side === side);

  const refresh = () => {
    keyLeft.classList.toggle('wa-down', steeringSide(-1));
    keyRight.classList.toggle('wa-down', steeringSide(1));
    pushPad.classList.toggle('wa-down', holding('push'));
    easePad.classList.toggle('wa-down', holding('ease'));
    button.classList.toggle('wa-down', holding('action'));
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
      const pressed = ev.target.closest<HTMLElement>('.wa-action, .wa-push, .wa-ease, .wa-steer');
      if (!pressed) return;
      ev.preventDefault();
      try {
        pressed.setPointerCapture?.(ev.pointerId);
      } catch {
        /* pointer already gone; up/cancel/blur still clean up */
      }
      if (pressed === button) {
        held.set(ev.pointerId, { kind: 'action' });
        spent = label !== null;
        if (spent) action.set(true);
      } else if (pressed === pushPad) {
        held.set(ev.pointerId, { kind: 'push' });
      } else if (pressed === easePad) {
        held.set(ev.pointerId, { kind: 'ease' });
      } else {
        held.set(ev.pointerId, { kind: 'steer', side: ev.clientX < splitX() ? -1 : 1 });
      }
      refresh();
    }),
    on(controls, 'pointermove', (ev) => {
      // Only a steering thumb reacts to sliding, and only by changing arrow.
      const h = held.get(ev.pointerId);
      if (h?.kind !== 'steer') return;
      const offset = ev.clientX - splitX();
      if (h.side < 0 && offset > DEAD_BAND_PX) h.side = 1;
      else if (h.side > 0 && offset < -DEAD_BAND_PX) h.side = -1;
      refresh();
    }),
  );
  // Release on pointerup/pointercancel only: lostpointercapture also fires on benign
  // capture hand-offs and must not drop a finger that is still down.
  const onEnd = (ev: PointerEvent) => {
    const h = held.get(ev.pointerId);
    if (!h) return;
    held.delete(ev.pointerId);
    if (h.kind === 'action' && !holding('action')) action.set(false);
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
      // Both held is an ease: braking beats pedalling, as when the keyboard has both.
      const ease = holding('ease');
      const push = holding('push') && !ease;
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
      if (next !== null && holding('action') && !spent) {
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
