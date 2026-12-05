import type { InputSource } from './core';
import { createTouchModel, dragSteer, FULL_PX, type SteerMode } from './touchModel';
import {
  regionAt,
  touchLayout,
  type Hand,
  type Insets,
  type Rect,
  type TouchLayout,
} from './touchLayout';

export type ActionLabel = 'BOOST' | 'ATTACK' | 'ARGUE';

export interface TouchOptions {
  /** 'drag' (the default): steer by dragging from where the thumb came down. 'buttons': two arrows. */
  steer?: SteerMode;
  /** 'left' puts steering on the right and the effort controls on the left. */
  hand?: Hand;
}

export interface TouchControls extends InputSource {
  /** `null` dims the action and shows a dash: nothing actionable right now. */
  setAction(label: ActionLabel | null): void;
  /** Hiding also lets go of every finger. */
  setVisible(visible: boolean): void;
  /** A race starts: show the one-line instruction until the first touch or a few seconds pass. */
  announce(): void;
}

/** Caller decides whether to build the controls; this is the usual test. */
export function isTouchDevice(win: Window): boolean {
  if (win.matchMedia?.('(pointer: coarse)').matches) return true;
  return (win.navigator?.maxTouchPoints ?? 0) > 0;
}

/** The start instruction stays this long unless a touch takes it down first. */
const HINT_MS = 4500;

/*
 * One job per thumb (src/input/touchLayout.ts has the geometry, touchModel.ts the rules). One
 * overlay takes every touch and asks the shared layout which region it began in; everything drawn
 * is decoration placed from that same layout and lets touches through. Steering is a drag from
 * where the thumb came down; PUSH and EASE are holds; the action fires on the way down.
 */
const STYLE = `
.wa-controls {
  position: absolute; inset: 0; pointer-events: auto; z-index: 1;
  touch-action: none; user-select: none; -webkit-user-select: none;
  -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent;
  font-family: var(--wa-font, ui-rounded, "Arial Rounded MT Bold", "Arial Black", system-ui, sans-serif);
  color: var(--wa-ink, #fff);
}
.wa-controls[hidden] { display: none; }
.wa-region {
  position: absolute; box-sizing: border-box; pointer-events: none; margin: 0; padding: 0;
  border: 2px dashed rgba(255, 255, 255, 0.22); border-radius: 18px;
  background: rgba(16, 18, 26, 0.12); color: inherit; font: inherit;
  appearance: none; -webkit-appearance: none;
  transition: border-color 80ms, background 80ms;
}
.wa-region.wa-down { border: 3px solid var(--wa-accent, #ffd21f); background: rgba(255, 210, 31, 0.16); }
.wa-ring, .wa-pill {
  position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
  box-sizing: border-box; display: grid; place-items: center;
  border: 5px solid var(--wa-ink, #fff); background: rgba(16, 18, 26, 0.62);
  font-weight: 900; letter-spacing: 0.04em; text-transform: uppercase;
  text-shadow: 0 2px 0 rgba(0, 0, 0, 0.6); box-shadow: 0 4px 14px rgba(0, 0, 0, 0.45);
}
.wa-ring { border-radius: 50%; }
.wa-push .wa-ring { border-color: var(--wa-accent, #ffd21f); }
.wa-pill { border-radius: 22px; border-width: 4px; }
.wa-down .wa-ring, .wa-down .wa-pill {
  background: var(--wa-accent, #ffd21f); color: #14161c; text-shadow: none;
}
.wa-action.wa-disabled .wa-ring { opacity: 0.4; }
.wa-steer-hint {
  position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
  font-size: 15px; font-weight: 900; letter-spacing: 0.08em; white-space: nowrap;
  opacity: 0.55; text-shadow: 0 2px 6px rgba(0, 0, 0, 0.6);
}
.wa-steering .wa-steer-hint { display: none; }
.wa-track {
  position: absolute; top: 50%; height: 14px; margin-top: -7px; box-sizing: border-box;
  border-radius: 7px; border: 2px solid rgba(255, 255, 255, 0.75); background: rgba(16, 18, 26, 0.55);
}
.wa-track[hidden] { display: none; }
.wa-track::before {
  content: ''; position: absolute; top: 0; bottom: 0; width: 50%; opacity: 0;
  background: var(--wa-accent, #ffd21f); border-radius: 5px;
}
.wa-track.wa-left::before { left: 0; opacity: 0.8; }
.wa-track.wa-right::before { right: 0; opacity: 0.8; }
.wa-origin {
  position: absolute; left: 50%; top: -8px; bottom: -8px; width: 3px; margin-left: -1.5px;
  background: var(--wa-ink, #fff);
}
.wa-thumb {
  position: absolute; top: 50%; width: 22px; height: 22px; margin: -11px 0 0 -11px;
  border-radius: 50%; background: var(--wa-ink, #fff); border: 3px solid var(--wa-accent, #ffd21f);
  box-sizing: border-box;
}
.wa-key {
  position: absolute; top: 0; bottom: 0; width: 50%; display: grid; place-items: center;
  font-size: 56px; line-height: 1; font-weight: 900; opacity: 0.6;
}
.wa-key-left { left: 0; }
.wa-key-right { right: 0; }
.wa-key.wa-lit { opacity: 1; color: var(--wa-accent, #ffd21f); }
.wa-hint {
  position: absolute; box-sizing: border-box; pointer-events: none; padding: 8px 12px;
  font-family: var(--text, system-ui, sans-serif); font-weight: 700; font-size: 14px; line-height: 1.3;
  background: rgba(29, 27, 34, 0.86); border: 3px solid #1d1b22; color: #f4ead2;
}
.wa-hint[hidden] { display: none; }
`;

type Off = () => void;

/** A listener on any target; returns its remover. */
function listen(
  target: EventTarget,
  type: string,
  fn: (e: Event) => void,
  options?: AddEventListenerOptions,
): Off {
  target.addEventListener(type, fn, options);
  return () => target.removeEventListener(type, fn, options);
}

const px = (n: number): string => `${n}px`;
const place = (el: HTMLElement, R: Rect): void => {
  el.style.left = px(R.l);
  el.style.top = px(R.t);
  el.style.width = px(R.r - R.l);
  el.style.height = px(R.b - R.t);
};

export function createTouchControls(root: HTMLElement, options: TouchOptions = {}): TouchControls {
  const doc = root.ownerDocument;
  const win = doc.defaultView ?? window;
  const mode = options.steer ?? 'drag';
  const hand = options.hand ?? 'right';
  const stage = root.parentElement ?? root;
  const make = <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    className: string,
    text = '',
  ): HTMLElementTagNameMap[K] => {
    const node = doc.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
  };

  const controls = make('div', 'wa-controls');
  controls.hidden = true;
  const style = doc.createElement('style');
  style.textContent = STYLE;
  // Reads the safe-area insets the browser reports, for the layout.
  const probe = make('div', '');
  probe.style.cssText =
    'position:absolute;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';

  const steerEl = make('div', 'wa-region wa-steer');
  steerEl.setAttribute('role', 'slider');
  steerEl.setAttribute('aria-label', 'Steer: drag left or right');
  steerEl.setAttribute('aria-orientation', 'horizontal');
  steerEl.setAttribute('aria-valuemin', '-1');
  steerEl.setAttribute('aria-valuemax', '1');
  steerEl.setAttribute('aria-valuenow', '0');
  const steerHint = make('span', 'wa-steer-hint', mode === 'drag' ? '↔ STEER' : '');
  const track = make('div', 'wa-track');
  track.hidden = true;
  const thumb = make('i', 'wa-thumb');
  track.append(make('i', 'wa-origin'), thumb);
  const keyLeft = make('span', 'wa-key wa-key-left', '‹');
  const keyRight = make('span', 'wa-key wa-key-right', '›');
  if (mode === 'drag') steerEl.append(steerHint, track);
  else steerEl.append(keyLeft, keyRight);
  steerEl.querySelectorAll('span, i').forEach((n) => n.setAttribute('aria-hidden', 'true'));

  const pushRing = make('span', 'wa-ring', 'PUSH');
  const pushEl = make('div', 'wa-region wa-push');
  pushEl.append(pushRing);
  pushEl.setAttribute('role', 'button');
  pushEl.setAttribute('aria-label', 'Push: hold to go harder');
  const easePill = make('span', 'wa-pill', 'EASE');
  const easeEl = make('div', 'wa-region wa-ease');
  easeEl.append(easePill);
  easeEl.setAttribute('role', 'button');
  easeEl.setAttribute('aria-label', 'Ease: hold to recover');
  const actionRing = make('span', 'wa-ring', '—');
  const actionEl = make('button', 'wa-region wa-action wa-disabled');
  actionEl.type = 'button';
  actionEl.tabIndex = -1;
  actionEl.append(actionRing);
  actionEl.setAttribute('aria-disabled', 'true');
  const hint = make(
    'div',
    'wa-hint',
    `Drag ${hand === 'left' ? 'right' : 'left'} thumb to steer. Hold PUSH; release to cruise. Hold EASE to recover.`,
  );
  hint.hidden = true;
  hint.setAttribute('role', 'status');
  controls.append(style, probe, steerEl, easeEl, pushEl, actionEl, hint);

  // The overlay is absolutely positioned, so root must be a containing block.
  const restorePosition = win.getComputedStyle(root).position;
  const madeRelative = restorePosition === 'static' || restorePosition === '';
  if (madeRelative) root.style.position = 'relative';
  root.append(controls);

  const model = createTouchModel(mode);
  let layout: TouchLayout = touchLayout(0, 0, { top: 0, right: 0, bottom: 0, left: 0 });
  let hintTimer: ReturnType<typeof setTimeout> | undefined;

  const insets = (): Insets => {
    const s = win.getComputedStyle(probe);
    const n = (v: string) => parseFloat(v) || 0;
    return {
      top: n(s.paddingTop),
      right: n(s.paddingRight),
      bottom: n(s.paddingBottom),
      left: n(s.paddingLeft),
    };
  };
  const STAGE_VARS = ['steer', 'push', 'ease', 'action'] as const;
  /** Recompute the regions from the stage's size now; returns whether the phone turned. */
  const relayout = (): boolean => {
    const box = root.getBoundingClientRect();
    // Not laid out (display: none behind a cinematic camera, or not yet attached): keep the last
    // layout; the size watcher lays it out when it shows.
    if (!(box.width > 0 && box.height > 0)) return false;
    const was = layout.landscape;
    const hadSize = layout.safe.r > layout.safe.l;
    layout = touchLayout(box.width, box.height, insets(), hand);
    place(steerEl, layout.steer);
    place(pushEl, layout.push);
    place(easeEl, layout.ease);
    place(actionEl, layout.action);
    for (const [ring, d] of [
      [pushRing, layout.rings.push],
      [actionRing, layout.rings.action],
    ] as const) {
      ring.style.width = ring.style.height = px(Math.max(0, d));
      // Never under 11 px, however short the screen.
      ring.style.fontSize = px(Math.max(11, Math.round(d * 0.2)));
    }
    easePill.style.width = px(Math.min(64, layout.ease.r - layout.ease.l - 8));
    easePill.style.height = px(Math.min(44, layout.ease.b - layout.ease.t - 4));
    easePill.style.fontSize = '14px';
    for (const k of STAGE_VARS) {
      const R = layout[k];
      for (const side of ['l', 't', 'r', 'b'] as const)
        stage.style.setProperty(`--ctl-${k}-${side}`, px(R[side]));
    }
    stage.style.setProperty('--ctl-ring-action', px(layout.rings.action));
    placeHint();
    return hadSize && was !== layout.landscape;
  };
  /** The instruction: above the steering region in portrait, between the thumbs in landscape. */
  const placeHint = (): void => {
    const g = layout;
    hint.style.left = hint.style.right = hint.style.top = hint.style.bottom = hint.style.width = '';
    const gap = 12;
    if (!g.landscape) {
      const col = hand === 'left' ? g.push.r : g.push.l;
      const width = Math.max(120, Math.abs(col - (hand === 'left' ? g.safe.r : g.safe.l)) - gap);
      hint.style.width = px(width);
      hint.style.left = px(hand === 'left' ? g.safe.r - width : g.safe.l);
      hint.style.bottom = px(root.getBoundingClientRect().height - g.steer.t + gap);
    } else {
      const left = hand === 'left' ? g.ease.r + gap : g.steer.r + gap;
      const right = hand === 'left' ? g.steer.l - gap : g.ease.l - gap;
      hint.style.left = px(left);
      hint.style.width = px(Math.max(120, right - left));
      hint.style.bottom = px(root.getBoundingClientRect().height - g.steer.t + gap);
    }
  };
  const hideHint = (): void => {
    hint.hidden = true;
    if (hintTimer !== undefined) clearTimeout(hintTimer);
    hintTimer = undefined;
  };

  let lastAria = '0';
  /** Paint the controls from the model: what is held, the steering track, the effort classes. */
  const paint = (steer: number, push: boolean, ease: boolean): void => {
    const v = model.view();
    controls.classList.toggle('wa-steering', !!v.steer);
    steerEl.classList.toggle('wa-down', !!v.steer);
    pushEl.classList.toggle('wa-down', v.push);
    easeEl.classList.toggle('wa-down', v.ease);
    actionEl.classList.toggle('wa-down', v.action);
    controls.classList.toggle('wa-pushing', push);
    controls.classList.toggle('wa-easing', ease);
    if (mode === 'drag') {
      track.hidden = !v.steer;
      if (v.steer) {
        const dx = Math.max(-FULL_PX, Math.min(FULL_PX, v.steer.x - v.steer.x0));
        track.style.left = px(v.steer.x0 - layout.steer.l - FULL_PX);
        track.style.width = px(2 * FULL_PX);
        thumb.style.left = px(FULL_PX + dx);
        // The side lit is where the thumb is asking for, ahead of the smoothed steering.
        const asked = dragSteer(v.steer.x - v.steer.x0);
        track.classList.toggle('wa-left', asked < 0);
        track.classList.toggle('wa-right', asked > 0);
      }
    } else {
      keyLeft.classList.toggle('wa-lit', v.steer?.side === -1);
      keyRight.classList.toggle('wa-lit', v.steer?.side === 1);
    }
    const aria = (Math.round(steer * 10) / 10).toString();
    if (aria !== lastAria) steerEl.setAttribute('aria-valuenow', (lastAria = aria));
  };

  /** Every finger, the pending press and the steering, gone now; the fingers still down stay dead. */
  const clearAll = (): void => {
    model.clear();
    paint(0, false, false);
  };

  const offs: Off[] = [];
  const at = (ev: PointerEvent): [number, number] => {
    const box = root.getBoundingClientRect();
    return [ev.clientX - box.left, ev.clientY - box.top];
  };
  const split = (): number => (layout.steer.l + layout.steer.r) / 2;
  const onEnd = (e: Event): void => {
    model.end((e as PointerEvent).pointerId);
    paint(0, false, false);
  };

  offs.push(
    listen(controls, 'pointerdown', (e) => {
      const ev = e as PointerEvent;
      if (controls.hidden) return;
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      ev.preventDefault();
      try {
        controls.setPointerCapture?.(ev.pointerId);
      } catch {
        /* pointer already gone; up/cancel/blur still clean up */
      }
      const [x, y] = at(ev);
      const region = regionAt(layout, x, y);
      if (region) hideHint();
      model.down(ev.pointerId, x, region, split());
      const s = model.view();
      paint(0, s.push && !s.ease, s.ease);
    }),
    listen(controls, 'pointermove', (e) => {
      const ev = e as PointerEvent;
      model.move(ev.pointerId, at(ev)[0]);
    }),
    listen(controls, 'pointerup', onEnd),
    listen(controls, 'pointercancel', onEnd),
    // Capture lives on this one overlay: losing it unexpectedly means the finger is gone.
    listen(controls, 'lostpointercapture', onEnd),
    // A finger that lifts where the overlay cannot hear it still lets go.
    listen(win, 'pointerup', onEnd),
    listen(win, 'pointercancel', onEnd),
  );

  // Block scroll, zoom, rubber-banding and the long-press menu over the controls only,
  // so other UI in the stage (Replay, links, the bubble) keeps working.
  const swallow = (e: Event) => {
    if (!controls.hidden) e.preventDefault();
  };
  const nonPassive = { passive: false };
  for (const type of [
    'touchstart',
    'touchmove',
    'contextmenu',
    'dblclick',
    'gesturestart',
    'gesturechange',
  ])
    offs.push(listen(controls, type, swallow, nonPassive));

  // A finger can vanish without pointerup (app switch, in-app browser chrome), and a turned phone
  // has new regions under every finger: let go of everything.
  const onResize = (): void => {
    if (relayout()) clearAll();
  };
  offs.push(
    listen(win, 'blur', clearAll),
    listen(doc, 'visibilitychange', () => {
      if (doc.visibilityState === 'hidden') clearAll();
    }),
    listen(win, 'orientationchange', () => {
      clearAll();
      relayout();
    }),
    listen(win, 'resize', onResize),
  );
  if (win.visualViewport) offs.push(listen(win.visualViewport, 'resize', onResize));
  if (typeof ResizeObserver !== 'undefined') {
    const watcher = new ResizeObserver(onResize);
    watcher.observe(root);
    offs.push(() => watcher.disconnect());
  }

  stage.dataset.hand = hand;
  relayout();

  return {
    poll(dt) {
      const s = model.poll(dt);
      paint(s.steer, s.push, s.ease);
      return s;
    },
    setAction(next) {
      actionRing.textContent = next ?? '—';
      actionEl.classList.toggle('wa-disabled', next === null);
      actionEl.setAttribute('aria-disabled', String(next === null));
      actionEl.setAttribute('aria-label', next ?? 'Nothing to do');
      model.setActionEnabled(next !== null);
    },
    setVisible(visible) {
      controls.hidden = !visible;
      clearAll();
      if (visible) relayout();
      else hideHint();
    },
    announce() {
      relayout();
      hint.hidden = false;
      if (hintTimer !== undefined) clearTimeout(hintTimer);
      hintTimer = setTimeout(hideHint, HINT_MS);
    },
    flush() {
      clearAll();
    },
    dispose() {
      for (const off of offs) off();
      offs.length = 0;
      hideHint();
      controls.remove();
      if (madeRelative) root.style.position = '';
      for (const k of STAGE_VARS)
        for (const side of ['l', 't', 'r', 'b']) stage.style.removeProperty(`--ctl-${k}-${side}`);
      stage.style.removeProperty('--ctl-ring-action');
      delete stage.dataset.hand;
      model.clear();
    },
  };
}
