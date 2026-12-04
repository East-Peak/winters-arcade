// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTouchControls, isTouchDevice, type TouchControls } from './touch';

const W = 400;
const H = 800;
let root: HTMLElement;
let tc: TouchControls | undefined;

beforeEach(() => {
  root = document.createElement('div');
  root.getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: W, height: H, right: W, bottom: H, x: 0, y: 0 }) as DOMRect;
  document.body.append(root);
});
afterEach(() => {
  tc?.dispose();
  tc = undefined;
  root.remove();
});

const rect = (left: number, top: number, width: number, height: number) => () =>
  ({
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
  }) as DOMRect;

/*
 * The phone's layout, as the stylesheet would draw it on a 400 x 800 screen:
 *   the steering pad, bottom left, holds the two arrows side by side (‹ at 16…88, › at 98…170);
 *   PUSH is bottom right (276…384), BOOST above it, EASE to its left.
 */
const SPLIT = 93;
const LEFT_X = 50;
const RIGHT_X = 130;
const PAD_Y = H - 60;

function make(): TouchControls {
  tc = createTouchControls(root);
  pad().getBoundingClientRect = rect(0, H - 130, 200, 130);
  left().getBoundingClientRect = rect(16, H - 88, 72, 72);
  right().getBoundingClientRect = rect(98, H - 88, 72, 72);
  push().getBoundingClientRect = rect(276, H - 124, 108, 108);
  ease().getBoundingClientRect = rect(202, H - 102, 64, 64);
  button().getBoundingClientRect = rect(284, H - 226, 92, 92);
  return tc;
}
const q = (sel: string) => root.querySelector<HTMLElement>(sel)!;

function ptr(
  type: string,
  target: Element,
  id: number,
  x: number,
  y = PAD_Y,
  init: { pointerType?: string; button?: number } = {},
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
  target.dispatchEvent(e);
  return e;
}
const pad = () => q('.wa-steer');
const left = () => q('.wa-key-left');
const right = () => q('.wa-key-right');
const push = () => q('.wa-push');
const ease = () => q('.wa-ease');
const button = () => q('.wa-action');
const settle = (c: TouchControls) => {
  let s = c.poll(0);
  for (let i = 0; i < 60; i++) s = c.poll(0.05);
  return s;
};
const centre = (e: HTMLElement): [number, number] => {
  const b = e.getBoundingClientRect();
  return [b.left + b.width / 2, b.top + b.height / 2];
};

describe('structure', () => {
  it('builds one steering pad with two arrows, PUSH, EASE, the action button and one scoped style', () => {
    make();
    expect(pad().contains(left())).toBe(true);
    expect(pad().contains(right())).toBe(true);
    expect(left().textContent).toBe('‹');
    expect(right().textContent).toBe('›');
    expect(push().textContent).toBe('PUSH');
    expect(ease().textContent).toBe('EASE');
    expect(button()).toBeTruthy();
    expect(root.querySelectorAll('style')).toHaveLength(1);
  });
  it('shows the action label and a dash when disabled', () => {
    const c = make();
    c.setAction('ATTACK');
    expect(button().textContent).toBe('ATTACK');
    c.setAction('ARGUE');
    expect(button().textContent).toBe('ARGUE');
    c.setAction(null);
    expect(button().textContent).toBe('—');
    expect(button().classList.contains('wa-disabled')).toBe(true);
  });
  it('one job per thumb: the arrows bottom left, PUSH bottom right with BOOST above it and EASE beside it', () => {
    make();
    const css = root.querySelector('style')!.textContent!;
    expect(css).toMatch(/touch-action:\s*none/);
    expect(css).toMatch(/-webkit-touch-callout:\s*none/);
    expect(css).toMatch(/-webkit-tap-highlight-color:\s*transparent/);
    expect(css).toMatch(/env\(safe-area-inset-bottom/);
    expect(css).toMatch(/--wa-ink/);
    expect(css).toMatch(/--wa-accent/);
    expect(css).toMatch(/--wa-font/);
    expect(css).toMatch(/\.wa-steer\s*{[^}]*left:\s*0/);
    expect(css).toMatch(/\.wa-push\s*{[^}]*right:\s*var\(--ctl-r/);
    expect(css).toMatch(/\.wa-action\s*{[^}]*bottom:\s*calc\(var\(--ctl-b[^;]*--ctl-push/);
    expect(css).toMatch(
      /\.wa-ease\s*{[^}]*right:\s*var\(--ctl-ease-r,\s*calc\(var\(--ctl-r[^;]*--ctl-push/,
    );
  });
});

describe('steering: the left thumb', () => {
  it('flush drops the smoothed steer: a finger lifted while paused does not steer on after resume', () => {
    const c = make();
    ptr('pointerdown', left(), 1, LEFT_X);
    for (let i = 0; i < 20; i++) c.poll(0.05);
    c.flush();
    ptr('pointerup', left(), 1, LEFT_X);
    expect(c.poll(0.05).steer).toBe(0);
  });
  it('the left arrow steers negative over polls; release returns to 0', () => {
    const c = make();
    ptr('pointerdown', left(), 1, LEFT_X);
    const a = c.poll(0.05).steer;
    const b = c.poll(0.05).steer;
    expect(a).toBeLessThan(0);
    expect(b).toBeLessThan(a);
    ptr('pointerup', left(), 1, LEFT_X);
    expect(settle(c).steer).toBe(0);
  });
  it('the right arrow steers positive', () => {
    const c = make();
    ptr('pointerdown', right(), 1, RIGHT_X);
    expect(c.poll(0.1).steer).toBeGreaterThan(0);
  });
  it('the pad around the arrows counts too: the side is which arrow the thumb is nearer', () => {
    const c = make();
    ptr('pointerdown', pad(), 1, 4, H - 120);
    expect(settle(c).steer).toBe(-1);
    ptr('pointerup', pad(), 1, 4, H - 120);
    ptr('pointerdown', pad(), 2, 190, H - 10);
    expect(settle(c).steer).toBe(1);
  });
  it('highlights the pressed arrow', () => {
    make();
    ptr('pointerdown', left(), 1, LEFT_X);
    expect(left().classList.contains('wa-down')).toBe(true);
    expect(right().classList.contains('wa-down')).toBe(false);
    ptr('pointerup', left(), 1, LEFT_X);
    expect(left().classList.contains('wa-down')).toBe(false);
  });
  it('rocking the thumb across the gap between the arrows flips direction', () => {
    const c = make();
    ptr('pointerdown', left(), 1, LEFT_X);
    expect(settle(c).steer).toBe(-1);
    ptr('pointermove', right(), 1, RIGHT_X);
    expect(settle(c).steer).toBe(1);
    expect(right().classList.contains('wa-down')).toBe(true);
    expect(left().classList.contains('wa-down')).toBe(false);
  });
  it('has a dead band around the gap', () => {
    const c = make();
    ptr('pointerdown', left(), 1, LEFT_X);
    ptr('pointermove', left(), 1, SPLIT + 3);
    expect(settle(c).steer).toBe(-1);
    ptr('pointermove', right(), 1, SPLIT + 20);
    expect(settle(c).steer).toBe(1);
    ptr('pointermove', left(), 1, SPLIT - 3);
    expect(settle(c).steer).toBe(1);
    ptr('pointermove', left(), 1, SPLIT - 20);
    expect(settle(c).steer).toBe(-1);
  });
  it('two fingers on both arrows cancel out', () => {
    const c = make();
    ptr('pointerdown', left(), 1, LEFT_X);
    ptr('pointerdown', right(), 2, RIGHT_X);
    expect(settle(c).steer).toBe(0);
    ptr('pointerup', left(), 1, LEFT_X);
    expect(settle(c).steer).toBe(1);
  });
  it('pointercancel releases', () => {
    const c = make();
    ptr('pointerdown', left(), 1, LEFT_X);
    ptr('pointercancel', left(), 1, LEFT_X);
    expect(settle(c).steer).toBe(0);
  });
  it('a bubbling lostpointercapture does not drop an active pointer', () => {
    const c = make();
    const captured: number[] = [];
    pad().setPointerCapture = (id: number) => void captured.push(id);
    ptr('pointerdown', left(), 1, LEFT_X);
    expect(captured).toEqual([1]);
    ptr('lostpointercapture', left(), 1, LEFT_X);
    expect(settle(c).steer).toBe(-1);
  });
  it('captures on the control that was pressed', () => {
    make();
    const calls: string[] = [];
    pad().setPointerCapture = () => void calls.push('steer');
    push().setPointerCapture = () => void calls.push('push');
    button().setPointerCapture = () => void calls.push('button');
    ptr('pointerdown', left(), 1, LEFT_X);
    ptr('pointerdown', push(), 2, ...centre(push()));
    ptr('pointerdown', button(), 3, ...centre(button()));
    expect(calls).toEqual(['steer', 'push', 'button']);
  });
  it('window blur releases all pointers', () => {
    const c = make();
    ptr('pointerdown', left(), 1, LEFT_X);
    ptr('pointerdown', push(), 2, ...centre(push()));
    window.dispatchEvent(new Event('blur'));
    const s = settle(c);
    expect(s.steer).toBe(0);
    expect(s.push).toBe(false);
  });
  it('document visibilitychange to hidden releases all pointers', () => {
    const c = make();
    ptr('pointerdown', left(), 1, LEFT_X);
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    expect(settle(c).steer).toBe(0);
  });
  it('visibilitychange to visible does not release', () => {
    const c = make();
    ptr('pointerdown', left(), 1, LEFT_X);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(settle(c).steer).toBe(-1);
  });
  it('a stale pointer moving after re-show is ignored', () => {
    const c = make();
    ptr('pointerdown', left(), 1, LEFT_X);
    c.setVisible(false);
    c.setVisible(true);
    ptr('pointermove', right(), 1, RIGHT_X);
    expect(settle(c).steer).toBe(0);
  });
  it('ignores a non-primary mouse button', () => {
    const c = make();
    ptr('pointerdown', left(), 1, LEFT_X, PAD_Y, { pointerType: 'mouse', button: 2 });
    expect(c.poll(0.1).steer).toBe(0);
    ptr('pointerdown', left(), 2, LEFT_X, PAD_Y, { pointerType: 'mouse', button: 0 });
    expect(c.poll(0.1).steer).toBeLessThan(0);
  });
  it('ignores moves from unknown pointers', () => {
    const c = make();
    ptr('pointermove', left(), 9, LEFT_X);
    expect(c.poll(0.1).steer).toBe(0);
  });
  it('a touch on the empty screen does nothing', () => {
    const c = make();
    ptr('pointerdown', q('.wa-controls'), 1, W / 2, H / 3);
    expect(settle(c)).toEqual({ steer: 0, actionPressed: false, ease: false, push: false });
  });
});

describe('effort: the right thumb', () => {
  it('holding PUSH pushes, and only while held', () => {
    const c = make();
    ptr('pointerdown', push(), 1, ...centre(push()));
    const s = settle(c);
    expect(s.push).toBe(true);
    expect(s.ease).toBe(false);
    expect(push().classList.contains('wa-down')).toBe(true);
    expect(q('.wa-controls').classList.contains('wa-pushing')).toBe(true);
    ptr('pointerup', push(), 1, ...centre(push()));
    expect(c.poll(0.05).push).toBe(false);
    expect(q('.wa-controls').classList.contains('wa-pushing')).toBe(false);
  });
  it('holding EASE eases off, and only while held', () => {
    const c = make();
    ptr('pointerdown', ease(), 1, ...centre(ease()));
    const s = settle(c);
    expect(s.ease).toBe(true);
    expect(s.push).toBe(false);
    expect(q('.wa-controls').classList.contains('wa-easing')).toBe(true);
    ptr('pointerup', ease(), 1, ...centre(ease()));
    expect(c.poll(0.05).ease).toBe(false);
    expect(q('.wa-controls').classList.contains('wa-easing')).toBe(false);
  });
  it('EASE and PUSH held together is an ease: braking beats pedalling', () => {
    const c = make();
    ptr('pointerdown', push(), 1, ...centre(push()));
    ptr('pointerdown', ease(), 2, ...centre(ease()));
    const s = c.poll(0.05);
    expect(s.ease).toBe(true);
    expect(s.push).toBe(false);
  });
  it('one thumb steers while the other pushes: the two jobs combine', () => {
    const c = make();
    ptr('pointerdown', left(), 1, LEFT_X);
    ptr('pointerdown', push(), 2, ...centre(push()));
    const s = settle(c);
    expect(s.steer).toBe(-1);
    expect(s.push).toBe(true);
  });
  it('flush drops a boost tap still waiting to be polled', () => {
    const c = make();
    ptr('pointerdown', button(), 1, ...centre(button()));
    c.flush();
    expect(c.poll(0.05).actionPressed).toBe(false);
  });
});

/*
 * The bug a real phone found: the old push band sat on top of each steering zone, so the thumb
 * that pushed was also a steering thumb. Now each touch belongs to the one control it landed on,
 * for as long as it is down, wherever it slides.
 */
describe('one touch, one job', () => {
  const others = () => [left(), right(), pad(), push(), ease(), button()];
  const slideOver = (id: number) => {
    for (const target of others()) ptr('pointermove', target, id, ...centre(target));
    for (const [x, y] of [
      [4, H - 4],
      [SPLIT, PAD_Y],
      [W - 4, H - 4],
      [W / 2, H / 2],
    ] as const)
      ptr('pointermove', q('.wa-controls'), id, x, y);
  };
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

  it('a steering thumb never pushes or eases, wherever it lands or slides', () => {
    for (const [x, y] of [
      [LEFT_X, PAD_Y],
      [RIGHT_X, PAD_Y],
      [LEFT_X, H - 120],
      [RIGHT_X, H - 120],
      [196, H - 4],
    ] as const) {
      const c = make();
      c.setAction('ATTACK');
      ptr('pointerdown', pad(), 1, x, y);
      const first = states(c);
      slideOver(1);
      const after = states(c);
      expect(first, `landed at ${x},${y}`).toEqual({
        steer: true,
        push: false,
        ease: false,
        action: false,
      });
      expect(after.push || after.ease || after.action, `slid from ${x},${y}`).toBe(false);
      c.dispose();
      tc = undefined;
    }
  });
  it('a PUSH thumb never steers, wherever it slides', () => {
    const c = make();
    c.setAction('ATTACK');
    ptr('pointerdown', push(), 1, ...centre(push()));
    slideOver(1);
    expect(states(c)).toEqual({ steer: false, push: true, ease: false, action: false });
    expect(settle(c).steer).toBe(0);
  });
  it('an EASE thumb never steers or pushes, wherever it slides', () => {
    const c = make();
    c.setAction('ATTACK');
    ptr('pointerdown', ease(), 1, ...centre(ease()));
    slideOver(1);
    expect(states(c)).toEqual({ steer: false, push: false, ease: true, action: false });
  });
  it('a BOOST thumb fires once and never steers, pushes or eases, wherever it slides', () => {
    const c = make();
    c.setAction('ATTACK');
    ptr('pointerdown', button(), 1, ...centre(button()));
    const first = states(c);
    slideOver(1);
    expect(first).toEqual({ steer: false, push: false, ease: false, action: true });
    expect(states(c)).toEqual({ steer: false, push: false, ease: false, action: false });
  });
  it('a steering thumb sliding onto BOOST keeps steering and fires nothing', () => {
    const c = make();
    c.setAction('ATTACK');
    ptr('pointerdown', left(), 1, LEFT_X);
    ptr('pointermove', button(), 1, ...centre(button()));
    const s = settle(c);
    expect(s.steer).toBe(1);
    expect(s.actionPressed).toBe(false);
  });
});

describe('action button', () => {
  it('press yields exactly one actionPressed and nothing else', () => {
    const c = make();
    c.setAction('ATTACK');
    ptr('pointerdown', button(), 1, ...centre(button()));
    expect(c.poll(0.05)).toEqual({ steer: 0, actionPressed: true, ease: false, push: false });
    expect(c.poll(0.05).actionPressed).toBe(false);
    ptr('pointerup', button(), 1, ...centre(button()));
    expect(c.poll(0.05).actionPressed).toBe(false);
    expect(settle(c).steer).toBe(0);
  });
  it('a tap released before the poll is still reported', () => {
    const c = make();
    c.setAction('ATTACK');
    ptr('pointerdown', button(), 1, ...centre(button()));
    ptr('pointerup', button(), 1, ...centre(button()));
    expect(c.poll(0.05).actionPressed).toBe(true);
  });
  it('can be pressed while steering and pushing with the other fingers', () => {
    const c = make();
    c.setAction('ATTACK');
    ptr('pointerdown', left(), 1, LEFT_X);
    ptr('pointerdown', push(), 2, ...centre(push()));
    ptr('pointerdown', button(), 3, ...centre(button()));
    const s = c.poll(0.05);
    expect(s.actionPressed).toBe(true);
    expect(s.steer).toBeLessThan(0);
    expect(s.push).toBe(true);
  });
  it('does nothing while disabled', () => {
    const c = make();
    ptr('pointerdown', button(), 1, ...centre(button()));
    expect(settle(c)).toEqual({ steer: 0, actionPressed: false, ease: false, push: false });
  });
});

describe('action label changes', () => {
  it('null to label while the button is already held counts as one press', () => {
    const c = make();
    ptr('pointerdown', button(), 1, ...centre(button()));
    expect(c.poll(0.05).actionPressed).toBe(false);
    c.setAction('ATTACK');
    expect(c.poll(0.05).actionPressed).toBe(true);
    expect(c.poll(0.05).actionPressed).toBe(false);
  });
  it('one press per touch: a finger left on the button never fires a second action', () => {
    const c = make();
    c.setAction('ATTACK');
    ptr('pointerdown', button(), 1, ...centre(button()));
    expect(c.poll(0.05).actionPressed).toBe(true);
    c.setAction(null);
    c.setAction('ARGUE');
    expect(c.poll(0.05).actionPressed).toBe(false);
    ptr('pointerup', button(), 1, ...centre(button()));
    ptr('pointerdown', button(), 2, ...centre(button()));
    expect(c.poll(0.05).actionPressed).toBe(true);
  });
  it('repeating the same label every frame while held does not repeat the press', () => {
    const c = make();
    ptr('pointerdown', button(), 1, ...centre(button()));
    expect(c.poll(0.05).actionPressed).toBe(false);
    for (let i = 0; i < 5; i++) {
      c.setAction('ATTACK');
      expect(c.poll(0.05).actionPressed).toBe(i === 0);
    }
  });
  it('shows ARGUE as a label', () => {
    const c = make();
    c.setAction('ARGUE');
    expect(button().textContent).toBe('ARGUE');
    ptr('pointerdown', button(), 1, ...centre(button()));
    expect(c.poll(0.05).actionPressed).toBe(true);
  });
});

describe('visibility and disposal', () => {
  it('setVisible(false) hides and releases held pointers', () => {
    const c = make();
    ptr('pointerdown', left(), 1, LEFT_X);
    ptr('pointerdown', push(), 2, ...centre(push()));
    c.poll(0.1);
    c.setVisible(false);
    expect(q('.wa-controls').hidden).toBe(true);
    const s = settle(c);
    expect(s.steer).toBe(0);
    expect(s.push).toBe(false);
    c.setVisible(true);
    expect(q('.wa-controls').hidden).toBe(false);
    expect(c.poll(0.1).steer).toBe(0);
  });
  it('setVisible(false) drops a pending press', () => {
    const c = make();
    c.setAction('ATTACK');
    ptr('pointerdown', button(), 1, ...centre(button()));
    c.setVisible(false);
    expect(c.poll(0.1).actionPressed).toBe(false);
  });
  it('dispose mid-press is clean and later pointer events are inert', () => {
    const c = make();
    c.setAction('ATTACK');
    const z = left();
    ptr('pointerdown', z, 1, LEFT_X);
    ptr('pointerdown', button(), 2, ...centre(button()));
    c.dispose();
    ptr('pointerup', z, 1, LEFT_X);
    ptr('pointercancel', z, 2, LEFT_X);
    expect(c.poll(0.1)).toEqual({ steer: 0, actionPressed: false, ease: false, push: false });
    tc = undefined;
  });
  it('dispose removes window and document listeners', () => {
    const winRemoved: string[] = [];
    const docRemoved: string[] = [];
    const w = vi
      .spyOn(window, 'removeEventListener')
      .mockImplementation((t) => void winRemoved.push(t));
    const d = vi
      .spyOn(document, 'removeEventListener')
      .mockImplementation((t) => void docRemoved.push(t));
    try {
      const c2 = createTouchControls(root);
      c2.dispose();
    } finally {
      w.mockRestore();
      d.mockRestore();
    }
    expect(winRemoved).toContain('blur');
    expect(docRemoved).toContain('visibilitychange');
  });
  it('dispose removes the DOM and all listeners', () => {
    const c = make();
    const z = left();
    c.dispose();
    expect(root.children).toHaveLength(0);
    ptr('pointerdown', z, 1, LEFT_X);
    expect(c.poll(0.1).steer).toBe(0);
    tc = undefined;
  });
});

describe('mobile hygiene', () => {
  it('prevents default on touchstart/touchmove, contextmenu and gesturestart', () => {
    make();
    for (const type of ['touchstart', 'touchmove', 'contextmenu', 'gesturestart']) {
      const e = new Event(type, { bubbles: true, cancelable: true });
      left().dispatchEvent(e);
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
        expect(target).toBe(q('.wa-controls'));
      }
    }
  });
  it('stops reacting to touch hygiene events after dispose', () => {
    const c = make();
    const z = left();
    c.dispose();
    const e = new Event('touchstart', { bubbles: true, cancelable: true });
    z.dispatchEvent(e);
    root.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
    tc = undefined;
  });
  it('never blocks touches on other UI inside root, visible or hidden', () => {
    const c = make();
    const other = document.createElement('button');
    root.append(other);
    const touch = (t: Element) => {
      const e = new Event('touchstart', { bubbles: true, cancelable: true });
      t.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(touch(other)).toBe(false);
    c.setVisible(false);
    expect(touch(other)).toBe(false);
    expect(touch(q('.wa-controls'))).toBe(false);
    expect(touch(left())).toBe(false);
    c.setVisible(true);
    expect(touch(left())).toBe(true);
  });
});

describe('root positioning', () => {
  it('makes a static root relative and restores it on dispose', () => {
    const c = make();
    expect(root.style.position).toBe('relative');
    c.dispose();
    expect(root.style.position).toBe('');
    tc = undefined;
  });
  it('leaves an already positioned root alone', () => {
    root.style.position = 'fixed';
    const c = make();
    expect(root.style.position).toBe('fixed');
    c.dispose();
    expect(root.style.position).toBe('fixed');
    tc = undefined;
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
