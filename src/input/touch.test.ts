// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTouchControls, isTouchDevice, type TouchControls, type TouchOptions } from './touch';
import { touchLayout, type Rect } from './touchLayout';

const W = 400;
const H = 800;
const NONE = { top: 0, right: 0, bottom: 0, left: 0 };
let root: HTMLElement;
let tc: TouchControls | undefined;
let size = { w: W, h: H };

beforeEach(() => {
  size = { w: W, h: H };
  const stage = document.createElement('div');
  root = document.createElement('div');
  root.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      width: size.w,
      height: size.h,
      right: size.w,
      bottom: size.h,
      x: 0,
      y: 0,
    }) as DOMRect;
  stage.append(root);
  document.body.append(stage);
});
afterEach(() => {
  tc?.dispose();
  tc = undefined;
  root.parentElement?.remove();
  vi.useRealTimers();
});

function make(options: TouchOptions = {}): TouchControls {
  tc = createTouchControls(root, options);
  tc.setVisible(true);
  return tc;
}
const q = (sel: string) => root.querySelector<HTMLElement>(sel)!;
const overlay = () => q('.wa-controls');
const G = () => touchLayout(size.w, size.h, NONE);
const mid = (R: Rect): [number, number] => [
  Math.round((R.l + R.r) / 2),
  Math.round((R.t + R.b) / 2),
];

function ptr(
  type: string,
  id: number,
  x: number,
  y: number,
  init: { pointerType?: string; button?: number; target?: EventTarget } = {},
): Event {
  const e = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y,
    button: init.button ?? 0,
  });
  Object.defineProperty(e, 'pointerId', { value: id });
  Object.defineProperty(e, 'pointerType', { value: init.pointerType ?? 'touch' });
  (init.target ?? overlay()).dispatchEvent(e);
  return e;
}
const settle = (c: TouchControls) => {
  let s = c.poll(0);
  for (let i = 0; i < 60; i++) s = c.poll(0.05);
  return s;
};
const NEUTRAL = { steer: 0, actionPressed: false, ease: false, push: false };
/** A steering thumb at the middle of the steering region, then dragged by dx. */
const steerBy = (id: number, dx: number) => {
  const [x, y] = mid(G().steer);
  ptr('pointerdown', id, x, y);
  ptr('pointermove', id, x + dx, y - 30);
};

describe('structure', () => {
  it('one overlay takes every touch; four regions drawn exactly where the shared layout says', () => {
    make();
    const g = G();
    for (const k of ['steer', 'push', 'ease', 'action'] as const) {
      const el = q(`.wa-region.wa-${k}`);
      const n = (v: string) => parseFloat(v);
      expect(n(el.style.left), k).toBeCloseTo(g[k].l, 6);
      expect(n(el.style.top), k).toBeCloseTo(g[k].t, 6);
      expect(n(el.style.width), k).toBeCloseTo(g[k].r - g[k].l, 6);
      expect(n(el.style.height), k).toBeCloseTo(g[k].b - g[k].t, 6);
    }
    expect(root.querySelectorAll('style')).toHaveLength(1);
    const css = root.querySelector('style')!.textContent!;
    expect(css).toMatch(/\.wa-controls\s*{[^}]*pointer-events:\s*auto/);
    expect(css).toMatch(/\.wa-region\s*{[^}]*pointer-events:\s*none/);
    expect(css).toMatch(/touch-action:\s*none/);
    expect(css).toMatch(/-webkit-touch-callout:\s*none/);
  });
  it('names every control for assistive technology', () => {
    make();
    expect(q('.wa-steer').getAttribute('aria-label')).toMatch(/steer/i);
    expect(q('.wa-steer').getAttribute('role')).toBe('slider');
    expect(q('.wa-push').getAttribute('role')).toBe('button');
    expect(q('.wa-push').getAttribute('aria-label')).toMatch(/push/i);
    expect(q('.wa-ease').getAttribute('role')).toBe('button');
    expect(q('.wa-ease').getAttribute('aria-label')).toMatch(/ease/i);
    expect(q('.wa-action').tagName).toBe('BUTTON');
  });
  it('labels PUSH, EASE and the action, and shows a dash when there is nothing to do', () => {
    const c = make();
    expect(q('.wa-push').textContent).toBe('PUSH');
    expect(q('.wa-ease').textContent).toBe('EASE');
    c.setAction('BOOST');
    expect(q('.wa-action').textContent).toBe('BURN A MATCH');
    c.setAction(null);
    expect(q('.wa-action').textContent).toBe('—');
    expect(q('.wa-action').classList.contains('wa-disabled')).toBe(true);
  });
  it('publishes the regions to the stage as --ctl-* lengths, so the HUD keeps clear of them', () => {
    make();
    const s = root.parentElement!.style;
    const g = G();
    const n = (k: string) => parseFloat(s.getPropertyValue(k));
    expect(n('--ctl-action-t')).toBeCloseTo(g.action.t, 6);
    expect(n('--ctl-action-l')).toBeCloseTo(g.action.l, 6);
    expect(n('--ctl-ease-l')).toBeCloseTo(g.ease.l, 6);
    expect(n('--ctl-steer-r')).toBeCloseTo(g.steer.r, 6);
    expect(n('--ctl-ring-action')).toBeCloseTo(g.rings.action, 6);
  });
});

describe('steering: drag from where the thumb came down', () => {
  it('coming down is neutral; 23 px is half, 40 px full lock, vertical ignored', () => {
    const c = make();
    const [x, y] = mid(G().steer);
    ptr('pointerdown', 1, x, y);
    expect(settle(c).steer).toBe(0);
    ptr('pointermove', 1, x, y - 60);
    expect(settle(c).steer).toBe(0);
    ptr('pointermove', 1, x + 23, y);
    expect(settle(c).steer).toBeCloseTo(0.5, 9);
    ptr('pointermove', 1, x - 40, y + 10);
    expect(settle(c).steer).toBe(-1);
  });
  it('the captured thumb may leave the region, even onto PUSH, and only ever steers', () => {
    const c = make();
    c.setAction('BOOST');
    const [x, y] = mid(G().steer);
    ptr('pointerdown', 1, x, y);
    for (const k of ['push', 'ease', 'action'] as const) {
      ptr('pointermove', 1, ...mid(G()[k]));
      const s = settle(c);
      expect(s.steer, k).toBe(1);
      expect(s.push || s.ease || s.actionPressed, k).toBe(false);
    }
  });
  it('lets go: release returns to zero', () => {
    const c = make();
    steerBy(1, 40);
    expect(settle(c).steer).toBe(1);
    ptr('pointerup', 1, 0, 0);
    expect(settle(c).steer).toBe(0);
  });
  it('a touch on a dead area never steers, even dragged across the steering region', () => {
    const c = make();
    const g = G();
    ptr('pointerdown', 1, 20, (g.steer.t + g.steer.b) / 2);
    ptr('pointermove', 1, ...mid(g.steer));
    ptr('pointermove', 1, g.steer.r, g.steer.t + 20);
    expect(settle(c)).toEqual(NEUTRAL);
  });
  it('captures on the one overlay', () => {
    make();
    const calls: number[] = [];
    overlay().setPointerCapture = (id: number) => void calls.push(id);
    steerBy(1, 0);
    ptr('pointerdown', 2, ...mid(G().push));
    expect(calls).toEqual([1, 2]);
  });
  it('ignores a non-primary mouse button and moves from unknown pointers', () => {
    const c = make();
    const [x, y] = mid(G().push);
    ptr('pointerdown', 1, x, y, { pointerType: 'mouse', button: 2 });
    ptr('pointermove', 9, x, y);
    expect(settle(c)).toEqual(NEUTRAL);
  });
});

describe('effort and action', () => {
  it('PUSH and EASE are holds; the top classes say which; EASE wins over PUSH', () => {
    const c = make();
    ptr('pointerdown', 1, ...mid(G().push));
    expect(c.poll(0.05)).toMatchObject({ push: true, ease: false });
    expect(overlay().classList.contains('wa-pushing')).toBe(true);
    expect(q('.wa-push').classList.contains('wa-down')).toBe(true);
    ptr('pointerdown', 2, ...mid(G().ease));
    expect(c.poll(0.05)).toMatchObject({ push: false, ease: true });
    expect(overlay().classList.contains('wa-easing')).toBe(true);
    expect(overlay().classList.contains('wa-pushing')).toBe(false);
    ptr('pointerup', 2, 0, 0);
    ptr('pointerup', 1, 0, 0);
    expect(c.poll(0.05)).toEqual(NEUTRAL);
  });
  it('the 12 px gap between PUSH and EASE is dead', () => {
    const c = make();
    const g = G();
    ptr('pointerdown', 1, (g.push.l + g.push.r) / 2, g.push.b + 6);
    expect(settle(c)).toEqual(NEUTRAL);
  });
  it('an enabled action fires once on the way down', () => {
    const c = make();
    c.setAction('BOOST');
    ptr('pointerdown', 1, ...mid(G().action));
    expect(c.poll(0.05)).toEqual({ ...NEUTRAL, actionPressed: true });
    expect(c.poll(0.05).actionPressed).toBe(false);
  });
  it('a finger that came down on a dark action never fires, whatever the label does', () => {
    const c = make();
    ptr('pointerdown', 1, ...mid(G().action));
    c.setAction('BOOST');
    expect(c.poll(0.05).actionPressed).toBe(false);
    c.setAction('ARGUE');
    expect(c.poll(0.05).actionPressed).toBe(false);
    ptr('pointerup', 1, 0, 0);
    ptr('pointerdown', 2, ...mid(G().action));
    expect(c.poll(0.05).actionPressed).toBe(true);
  });
  it('a label change never makes a held finger fire again', () => {
    const c = make();
    c.setAction('BOOST');
    ptr('pointerdown', 1, ...mid(G().action));
    expect(c.poll(0.05).actionPressed).toBe(true);
    c.setAction(null);
    c.setAction('ARGUE');
    expect(c.poll(0.05).actionPressed).toBe(false);
  });
});

describe('the lifecycle: nothing is ever left held', () => {
  const holdAll = (c: TouchControls) => {
    c.setAction('BOOST');
    steerBy(1, 40);
    ptr('pointerdown', 2, ...mid(G().push));
    ptr('pointerdown', 3, ...mid(G().action));
    for (let i = 0; i < 20; i++) c.poll(0.05);
  };
  const cleared = (c: TouchControls) => {
    expect(c.poll(0)).toEqual(NEUTRAL);
    // The old fingers are still down; their moves must not bring anything back.
    ptr('pointermove', 1, 0, 0);
    ptr('pointermove', 2, ...mid(G().push));
    expect(settle(c)).toEqual(NEUTRAL);
    expect(root.querySelectorAll('.wa-down')).toHaveLength(0);
  };
  it('window blur', () => {
    const c = make();
    holdAll(c);
    window.dispatchEvent(new Event('blur'));
    cleared(c);
  });
  it('the page going to the background', () => {
    const c = make();
    holdAll(c);
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    cleared(c);
  });
  it('an orientation change', () => {
    const c = make();
    holdAll(c);
    window.dispatchEvent(new Event('orientationchange'));
    cleared(c);
  });
  it('a resize that turns the phone', () => {
    const c = make();
    holdAll(c);
    size = { w: H, h: W };
    window.dispatchEvent(new Event('resize'));
    cleared(c);
  });
  it('hiding (pause, results)', () => {
    const c = make();
    holdAll(c);
    c.setVisible(false);
    c.setVisible(true);
    cleared(c);
  });
  it('a new race or a resume (flush)', () => {
    const c = make();
    holdAll(c);
    c.flush();
    cleared(c);
  });
  it('a pointerup that lands outside the overlay still lets go (window fallback)', () => {
    const c = make();
    steerBy(1, 40);
    settle(c);
    ptr('pointerup', 1, 0, 0, { target: window });
    expect(settle(c).steer).toBe(0);
    ptr('pointerdown', 2, ...mid(G().push));
    ptr('pointercancel', 2, 0, 0, { target: window });
    expect(c.poll(0.05).push).toBe(false);
  });
  it('an unexpected loss of capture cancels that finger', () => {
    const c = make();
    steerBy(1, 40);
    settle(c);
    ptr('lostpointercapture', 1, 0, 0);
    expect(settle(c).steer).toBe(0);
  });
  it('the visible page coming back does not clear', () => {
    const c = make();
    steerBy(1, 40);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(settle(c).steer).toBe(1);
  });
  it('an address-bar resize keeps a live gesture and moves the regions for new touches', () => {
    const c = make();
    steerBy(1, 0);
    ptr('pointerdown', 2, ...mid(G().push));
    size = { w: W, h: H - 90 };
    window.dispatchEvent(new Event('resize'));
    const [x, y] = mid(touchLayout(W, H, NONE).steer);
    ptr('pointermove', 1, x + 40, y);
    const s = settle(c);
    expect(s.steer).toBe(1);
    expect(s.push).toBe(true);
    expect(parseFloat(q('.wa-push').style.top)).toBeCloseTo(G().push.t, 6);
    ptr('pointerdown', 3, ...mid(G().ease));
    expect(c.poll(0.05).ease).toBe(true);
  });
});

describe('a stage that is not laid out yet', () => {
  it('a zero-size stage (hidden behind a cinematic camera) keeps the last layout, and lays out when it shows', () => {
    const c = make();
    size = { w: 0, h: 0 };
    c.announce();
    c.setVisible(true);
    window.dispatchEvent(new Event('resize'));
    expect(parseFloat(q('.wa-push').style.top)).toBeCloseTo(touchLayout(W, H, NONE).push.t, 6);
    size = { w: W, h: H - 100 };
    window.dispatchEvent(new Event('resize'));
    expect(parseFloat(q('.wa-push').style.top)).toBeCloseTo(
      touchLayout(W, H - 100, NONE).push.t,
      6,
    );
  });
  it('watches its own size, so showing after display: none lays it out', () => {
    const watched: Element[] = [];
    let fire: (() => void) | undefined;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: () => void) {
          fire = cb;
        }
        observe(el: Element): void {
          watched.push(el);
        }
        disconnect(): void {}
      },
    );
    try {
      size = { w: 0, h: 0 };
      make();
      expect(watched).toContain(root);
      size = { w: W, h: H };
      fire?.();
      expect(parseFloat(q('.wa-push').style.top)).toBeCloseTo(touchLayout(W, H, NONE).push.t, 6);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('what is drawn while steering', () => {
  it('a track at the fixed origin, ±40 px, with the thumb marker and the side lit', () => {
    const c = make();
    const g = G();
    const [x, y] = mid(g.steer);
    expect(q('.wa-track').hidden).toBe(true);
    ptr('pointerdown', 1, x, y);
    c.poll(0.05);
    const track = q('.wa-track');
    expect(track.hidden).toBe(false);
    expect(parseFloat(track.style.left)).toBeCloseTo(x - g.steer.l - 40, 6);
    expect(track.style.width).toBe('80px');
    ptr('pointermove', 1, x + 25, y);
    c.poll(0.05);
    expect(q('.wa-thumb').style.left).toBe('65px');
    expect(track.classList.contains('wa-right')).toBe(true);
    ptr('pointermove', 1, x - 300, y);
    c.poll(0.05);
    expect(q('.wa-thumb').style.left).toBe('0px');
    expect(track.classList.contains('wa-left')).toBe(true);
    // The origin stays put however far the thumb goes.
    expect(parseFloat(track.style.left)).toBeCloseTo(x - g.steer.l - 40, 6);
    ptr('pointerup', 1, 0, 0);
    c.poll(0.05);
    expect(track.hidden).toBe(true);
  });
});

describe('the start instruction', () => {
  it('shows once per race start, and goes on the first touch', () => {
    vi.useFakeTimers();
    const c = make();
    const hint = q('.wa-hint');
    expect(hint.hidden).toBe(true);
    c.announce();
    expect(hint.hidden).toBe(false);
    expect(hint.textContent).toBe(
      'Drag left thumb to steer. Hold PUSH; release to cruise. Hold EASE to recover.',
    );
    ptr('pointerdown', 1, ...mid(G().push));
    expect(hint.hidden).toBe(true);
    // A pause and resume is not a race start.
    c.setVisible(false);
    c.setVisible(true);
    expect(hint.hidden).toBe(true);
  });
  it('goes by itself after a few seconds', () => {
    vi.useFakeTimers();
    const c = make();
    c.announce();
    vi.advanceTimersByTime(5000);
    expect(q('.wa-hint').hidden).toBe(true);
  });
  it('mirrored, it names the right thumb', () => {
    const c = make({ hand: 'left' });
    c.announce();
    expect(q('.wa-hint').textContent).toMatch(/^Drag right thumb to steer\./);
  });
});

describe('mirrored (?hand=left)', () => {
  it('tells the stage which hand steers, so the HUD can mirror too', () => {
    const c = make({ hand: 'left' });
    expect(root.parentElement!.dataset.hand).toBe('left');
    c.dispose();
    tc = undefined;
    expect(root.parentElement!.dataset.hand).toBeUndefined();
    make();
    expect(root.parentElement!.dataset.hand).toBe('right');
  });
  it('draws the steering region on the right and the effort column on the left', () => {
    make({ hand: 'left' });
    const m = touchLayout(W, H, NONE, 'left');
    expect(parseFloat(q('.wa-steer').style.left)).toBeCloseTo(m.steer.l, 6);
    expect(m.steer.l).toBeGreaterThan(W / 2);
    expect(m.push.r).toBeLessThan(W / 2);
  });
  it('dragging right still steers right', () => {
    const c = make({ hand: 'left' });
    const [x, y] = mid(touchLayout(W, H, NONE, 'left').steer);
    ptr('pointerdown', 1, x, y);
    ptr('pointermove', 1, x + 40, y);
    expect(settle(c).steer).toBe(1);
  });
});

describe('two arrows instead (?steer=buttons): one touch, one job', () => {
  const others = () => (['steer', 'push', 'ease', 'action'] as const).map((k) => mid(G()[k]));
  const states = (c: TouchControls) => {
    const seen = { steer: false, push: false, ease: false, action: false };
    for (let i = 0; i < 10; i++) {
      const s = c.poll(0.05);
      if (s.steer !== 0) seen.steer = true;
      if (s.push) seen.push = true;
      if (s.ease) seen.ease = true;
      if (s.actionPressed) seen.action = true;
    }
    return seen;
  };
  it('draws two arrows in the steering region', () => {
    make({ steer: 'buttons' });
    expect(q('.wa-key-left').textContent).toBe('‹');
    expect(q('.wa-key-right').textContent).toBe('›');
  });
  it('left half steers left, right half right, at once', () => {
    const c = make({ steer: 'buttons' });
    const g = G();
    const y = (g.steer.t + g.steer.b) / 2;
    ptr('pointerdown', 1, g.steer.l + 10, y);
    expect(settle(c).steer).toBe(-1);
    ptr('pointerup', 1, 0, 0);
    ptr('pointerdown', 2, g.steer.r - 10, y);
    expect(settle(c).steer).toBe(1);
  });
  it('a steering thumb never pushes, eases or fires, wherever it slides', () => {
    const c = make({ steer: 'buttons' });
    c.setAction('BOOST');
    const g = G();
    ptr('pointerdown', 1, g.steer.l + 10, (g.steer.t + g.steer.b) / 2);
    for (const p of others()) ptr('pointermove', 1, ...p);
    const s = states(c);
    expect(s).toEqual({ steer: true, push: false, ease: false, action: false });
  });
  it('a PUSH, EASE or BOOST thumb never steers, wherever it slides', () => {
    for (const k of ['push', 'ease', 'action'] as const) {
      const c = make({ steer: 'buttons' });
      c.setAction('BOOST');
      ptr('pointerdown', 1, ...mid(G()[k]));
      const first = states(c);
      for (const p of others()) ptr('pointermove', 1, ...p);
      const after = states(c);
      expect(first.steer || after.steer, k).toBe(false);
      expect(first.push, k).toBe(k === 'push');
      expect(first.ease, k).toBe(k === 'ease');
      expect(first.action, k).toBe(k === 'action');
      c.dispose();
      tc = undefined;
    }
  });
});

describe('mobile hygiene', () => {
  it('prevents default on touchstart/touchmove, contextmenu, dblclick and gesturestart over the controls', () => {
    make();
    for (const type of ['touchstart', 'touchmove', 'contextmenu', 'dblclick', 'gesturestart']) {
      const e = new Event(type, { bubbles: true, cancelable: true });
      q('.wa-push').dispatchEvent(e);
      expect(e.defaultPrevented, type).toBe(true);
    }
  });
  it('registers touch listeners as non-passive, on the controls only', () => {
    const seen: Array<[string, unknown, EventTarget]> = [];
    const orig = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (
      this: EventTarget,
      t: string,
      l: EventListenerOrEventListenerObject | null,
      o?: boolean | AddEventListenerOptions,
    ) {
      seen.push([t, o, this]);
      orig.call(this, t, l, o);
    };
    try {
      make();
    } finally {
      EventTarget.prototype.addEventListener = orig;
    }
    for (const t of ['touchstart', 'touchmove', 'contextmenu', 'gesturestart']) {
      const hits = seen.filter(([n]) => n === t);
      expect(hits.length, t).toBeGreaterThan(0);
      for (const [, o, target] of hits) {
        expect(o).toMatchObject({ passive: false });
        expect(target).toBe(overlay());
      }
    }
  });
  it('never blocks touches on other UI inside the stage, visible or hidden', () => {
    const c = make();
    const other = document.createElement('button');
    root.parentElement!.append(other);
    const touch = (t: Element) => {
      const e = new Event('touchstart', { bubbles: true, cancelable: true });
      t.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(touch(other)).toBe(false);
    c.setVisible(false);
    expect(touch(overlay())).toBe(false);
    c.setVisible(true);
    expect(touch(overlay())).toBe(true);
  });
  it('dispose removes the DOM, the stage lengths and every listener', () => {
    const removed: string[] = [];
    const c = make();
    const w = vi
      .spyOn(window, 'removeEventListener')
      .mockImplementation((t) => void removed.push(t));
    const o = overlay();
    try {
      c.dispose();
    } finally {
      w.mockRestore();
    }
    tc = undefined;
    expect(root.children).toHaveLength(0);
    expect(root.parentElement!.style.getPropertyValue('--ctl-action-t')).toBe('');
    for (const t of ['blur', 'resize', 'orientationchange', 'pointerup', 'pointercancel'])
      expect(removed, t).toContain(t);
    ptr('pointerdown', 1, ...mid(G().push), { target: o });
    expect(c.poll(0.1)).toEqual(NEUTRAL);
  });
  it('makes a static root relative and restores it on dispose', () => {
    const c = make();
    expect(root.style.position).toBe('relative');
    c.dispose();
    tc = undefined;
    expect(root.style.position).toBe('');
  });
});

describe('isTouchDevice', () => {
  const win = (coarse: boolean | undefined, points: number) =>
    ({
      matchMedia: coarse === undefined ? undefined : () => ({ matches: coarse }),
      navigator: { maxTouchPoints: points },
    }) as unknown as Window;
  it('uses pointer: coarse', () => expect(isTouchDevice(win(true, 0))).toBe(true));
  it('falls back to maxTouchPoints', () => {
    expect(isTouchDevice(win(false, 5))).toBe(true);
    expect(isTouchDevice(win(undefined, 2))).toBe(true);
  });
  it('is false for a plain desktop', () => expect(isTouchDevice(win(false, 0))).toBe(false));
});

it('labels the sit-in experiment control as Brake without promising recovery', () => {
  tc = createTouchControls(root, { effortMode: 'sit-in' });
  expect(root.querySelector('.wa-ease')!.textContent).toBe('BRAKE');
  expect(root.querySelector('.wa-ease')!.getAttribute('aria-label')).toBe(
    'Brake: hold to slow down',
  );
  expect(root.textContent).not.toContain('Hold EASE to recover');
});
