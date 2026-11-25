import {
  approachSteer,
  createEdgeLatch,
  steerTarget,
  type InputSource,
  type InputState,
} from './core';

export type ActionLabel = 'ATTACK' | 'GRAB';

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

const STYLE = `
.wa-controls {
  position: absolute; inset: 0; pointer-events: none;
  touch-action: none; user-select: none; -webkit-user-select: none;
  -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent;
  font-family: var(--wa-font, ui-rounded, "Arial Rounded MT Bold", "Arial Black", system-ui, sans-serif);
}
.wa-controls[hidden] { display: none; }
.wa-zone {
  position: absolute; bottom: 0; width: 50%; height: 55%; z-index: 1;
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
.wa-zone.wa-down .wa-chevron { opacity: 0.9; color: var(--wa-accent, #ffd21f); transform: scale(1.12); }
.wa-action {
  position: absolute; z-index: 2; pointer-events: auto;
  left: 50%; bottom: max(24px, calc(${SAFE.bottom} + 16px)); transform: translateX(-50%);
  width: max(92px, var(--wa-button-size, 112px)); height: max(92px, var(--wa-button-size, 112px)); box-sizing: border-box;
  border-radius: 50%; padding: 0; margin: 0; appearance: none; -webkit-appearance: none;
  border: 5px solid var(--wa-ink, #fff); background: rgba(16, 18, 26, 0.62);
  color: var(--wa-ink, #fff); font: inherit; font-weight: 900; font-size: 20px;
  letter-spacing: 0.04em; text-transform: uppercase; text-shadow: 0 2px 0 rgba(0, 0, 0, 0.6);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.45);
  touch-action: none; user-select: none; -webkit-user-select: none;
  -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent;
  transition: transform 80ms, background 80ms, opacity 120ms;
}
.wa-action.wa-down { background: var(--wa-accent, #ffd21f); color: #14161c; text-shadow: none; transform: translateX(-50%) scale(0.94); }
.wa-action.wa-disabled { opacity: 0.4; }
`;

interface Held {
  kind: 'steer' | 'action';
  x: number;
}

export function createTouchControls(root: HTMLElement): TouchControls {
  const doc = root.ownerDocument;
  const el = (tag: string, cls: string) => {
    const e = doc.createElement(tag);
    e.className = cls;
    return e;
  };

  const controls = el('div', 'wa-controls');
  const style = doc.createElement('style');
  style.textContent = STYLE;
  const zoneLeft = el('div', 'wa-zone wa-zone-left');
  const zoneRight = el('div', 'wa-zone wa-zone-right');
  for (const [zone, glyph] of [
    [zoneLeft, '‹'],
    [zoneRight, '›'],
  ] as const) {
    const chevron = el('span', 'wa-chevron');
    chevron.textContent = glyph;
    chevron.setAttribute('aria-hidden', 'true');
    zone.append(chevron);
  }
  const button = el('button', 'wa-action wa-disabled') as HTMLButtonElement;
  button.type = 'button';
  button.tabIndex = -1;
  button.textContent = '—';
  button.setAttribute('aria-disabled', 'true');
  controls.append(style, zoneLeft, zoneRight, button);
  root.append(controls);

  const held = new Map<number, Held>();
  const action = createEdgeLatch();
  let label: ActionLabel | null = null;
  let steer = 0;

  const midX = () => {
    const r = root.getBoundingClientRect();
    return r.left + r.width / 2;
  };
  const steerers = () => [...held.values()].filter((h) => h.kind === 'steer');
  const leftDown = () => steerers().some((h) => h.x < midX());
  const rightDown = () => steerers().some((h) => h.x >= midX());
  const actionHeld = () => [...held.values()].some((h) => h.kind === 'action');

  const refresh = () => {
    const l = leftDown();
    const r = rightDown();
    zoneLeft.classList.toggle('wa-down', l);
    zoneRight.classList.toggle('wa-down', r);
    button.classList.toggle('wa-down', actionHeld());
  };

  const onPointerDown = (e: Event) => {
    const ev = e as PointerEvent;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    const t = ev.target as Element | null;
    const onButton = !!t?.closest('.wa-action');
    const inZone = !!t?.closest('.wa-zone');
    if (!onButton && !inZone) return;
    ev.preventDefault();
    try {
      controls.setPointerCapture?.(ev.pointerId);
    } catch {
      /* pointer already gone; the up/cancel path still cleans up */
    }
    if (onButton) {
      held.set(ev.pointerId, { kind: 'action', x: ev.clientX });
      if (label !== null) action.set(true);
    } else {
      held.set(ev.pointerId, { kind: 'steer', x: ev.clientX });
    }
    refresh();
  };
  const onPointerMove = (e: Event) => {
    const ev = e as PointerEvent;
    const h = held.get(ev.pointerId);
    if (!h) return;
    h.x = ev.clientX;
    refresh();
  };
  const onPointerEnd = (e: Event) => {
    const ev = e as PointerEvent;
    const h = held.get(ev.pointerId);
    if (!h) return;
    held.delete(ev.pointerId);
    if (h.kind === 'action' && !actionHeld()) action.set(false);
    refresh();
  };
  const swallow = (e: Event) => e.preventDefault();

  const releaseAll = () => {
    held.clear();
    action.reset();
    refresh();
  };

  const controlsEvents: Array<[string, EventListener]> = [
    ['pointerdown', onPointerDown],
    ['pointermove', onPointerMove],
    ['pointerup', onPointerEnd],
    ['pointercancel', onPointerEnd],
    ['lostpointercapture', onPointerEnd],
  ];
  for (const [type, fn] of controlsEvents) controls.addEventListener(type, fn);

  // Block scroll, zoom, rubber-banding and the long-press menu across the whole root.
  const rootEvents: Array<[string, EventListener, AddEventListenerOptions]> = [
    ['touchstart', swallow, { passive: false }],
    ['touchmove', swallow, { passive: false }],
    ['contextmenu', swallow, { passive: false }],
    ['gesturestart', swallow, { passive: false }],
    ['gesturechange', swallow, { passive: false }],
    ['dblclick', swallow, { passive: false }],
  ];
  for (const [type, fn, opts] of rootEvents) root.addEventListener(type, fn, opts);

  return {
    poll(dt): InputState {
      steer = approachSteer(steer, steerTarget(leftDown(), rightDown()), dt);
      return { steer, actionPressed: action.consume() };
    },
    setAction(next) {
      label = next;
      button.textContent = next ?? '—';
      button.classList.toggle('wa-disabled', next === null);
      button.setAttribute('aria-disabled', String(next === null));
    },
    setVisible(visible) {
      controls.hidden = !visible;
      if (!visible) releaseAll();
    },
    dispose() {
      for (const [type, fn] of controlsEvents) controls.removeEventListener(type, fn);
      for (const [type, fn, opts] of rootEvents) root.removeEventListener(type, fn, opts);
      controls.remove();
      held.clear();
      action.reset();
      steer = 0;
    },
  };
}
