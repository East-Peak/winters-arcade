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

function make(): TouchControls {
  tc = createTouchControls(root);
  return tc;
}
const q = (sel: string) => root.querySelector<HTMLElement>(sel)!;

function ptr(
  type: string,
  target: Element,
  id: number,
  x: number,
  y = H - 100,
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
const left = () => q('.wa-zone-left');
const right = () => q('.wa-zone-right');
const button = () => q('.wa-action');
const settle = (c: TouchControls) => {
  let s = c.poll(0);
  for (let i = 0; i < 60; i++) s = c.poll(0.05);
  return s;
};

describe('structure', () => {
  it('builds zones, button and one scoped style inside root', () => {
    make();
    expect(left()).toBeTruthy();
    expect(right()).toBeTruthy();
    expect(button()).toBeTruthy();
    expect(root.querySelectorAll('style')).toHaveLength(1);
    expect(q('.wa-chevron').textContent).toMatch(/[‹›]/);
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
  it('is at least 92px and above the zones in z-order', () => {
    make();
    const css = root.querySelector('style')!.textContent!;
    expect(css).toMatch(/touch-action:\s*none/);
    expect(css).toMatch(/-webkit-touch-callout:\s*none/);
    expect(css).toMatch(/-webkit-tap-highlight-color:\s*transparent/);
    expect(css).toMatch(/env\(safe-area-inset-bottom/);
    expect(css).toMatch(/--wa-ink/);
    expect(css).toMatch(/--wa-accent/);
    expect(css).toMatch(/--wa-font/);
    expect(css).toMatch(/\.wa-action\s*{[^}]*z-index:\s*2/);
    expect(css).toMatch(/\.wa-action\s*{[^}]*width:\s*max\(92px/);
    expect(css).toMatch(/\.wa-action\s*{[^}]*height:\s*max\(92px/);
    expect(css).toMatch(/\.wa-action\s*{[^}]*font-size:\s*calc\(/);
    expect(css).toMatch(/\.wa-zone\s*{[^}]*height:\s*55%/);
  });
});

describe('steering', () => {
  it('flush drops the smoothed steer: a finger lifted while paused does not steer on after resume', () => {
    const c = make();
    ptr('pointerdown', left(), 1, 50);
    for (let i = 0; i < 20; i++) c.poll(0.05);
    c.flush();
    ptr('pointerup', left(), 1, 50);
    expect(c.poll(0.05).steer).toBe(0);
  });
  it('left pointer steers negative over polls; release returns to 0', () => {
    const c = make();
    ptr('pointerdown', left(), 1, 50);
    const a = c.poll(0.05).steer;
    const b = c.poll(0.05).steer;
    expect(a).toBeLessThan(0);
    expect(b).toBeLessThan(a);
    ptr('pointerup', left(), 1, 50);
    expect(settle(c).steer).toBe(0);
  });
  it('right pointer steers positive', () => {
    const c = make();
    ptr('pointerdown', right(), 1, 350);
    expect(c.poll(0.1).steer).toBeGreaterThan(0);
  });
  it('highlights the pressed zone', () => {
    make();
    ptr('pointerdown', left(), 1, 50);
    expect(left().classList.contains('wa-down')).toBe(true);
    expect(right().classList.contains('wa-down')).toBe(false);
    ptr('pointerup', left(), 1, 50);
    expect(left().classList.contains('wa-down')).toBe(false);
  });
  it('a second pointer in the other zone cancels the target', () => {
    const c = make();
    ptr('pointerdown', left(), 1, 50);
    ptr('pointerdown', right(), 2, 350);
    expect(settle(c).steer).toBe(0);
    ptr('pointerup', left(), 1, 50);
    expect(settle(c).steer).toBe(1);
  });
  it('sliding across the midpoint flips direction', () => {
    const c = make();
    ptr('pointerdown', left(), 1, 50);
    expect(settle(c).steer).toBe(-1);
    ptr('pointermove', left(), 1, 300);
    expect(settle(c).steer).toBe(1);
  });
  it('pointercancel releases', () => {
    const c = make();
    ptr('pointerdown', left(), 1, 50);
    ptr('pointercancel', left(), 1, 50);
    expect(settle(c).steer).toBe(0);
  });
  it('a bubbling lostpointercapture does not drop an active pointer', () => {
    const c = make();
    const captured: number[] = [];
    left().setPointerCapture = (id: number) => void captured.push(id);
    ptr('pointerdown', left(), 1, 50);
    expect(captured).toEqual([1]);
    ptr('lostpointercapture', left(), 1, 50);
    expect(settle(c).steer).toBe(-1);
  });
  it('captures on the element that was pressed', () => {
    make();
    const calls: string[] = [];
    left().setPointerCapture = () => void calls.push('left');
    button().setPointerCapture = () => void calls.push('button');
    ptr('pointerdown', left(), 1, 50);
    ptr('pointerdown', button(), 2, 200);
    expect(calls).toEqual(['left', 'button']);
  });
  it('window blur releases all pointers', () => {
    const c = make();
    ptr('pointerdown', left(), 1, 50);
    window.dispatchEvent(new Event('blur'));
    expect(settle(c).steer).toBe(0);
  });
  it('document visibilitychange to hidden releases all pointers', () => {
    const c = make();
    ptr('pointerdown', left(), 1, 50);
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    expect(settle(c).steer).toBe(0);
  });
  it('visibilitychange to visible does not release', () => {
    const c = make();
    ptr('pointerdown', left(), 1, 50);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(settle(c).steer).toBe(-1);
  });
  it('has a dead band around the midpoint', () => {
    const c = make();
    ptr('pointerdown', left(), 1, 50);
    ptr('pointermove', left(), 1, W / 2 + 2);
    expect(settle(c).steer).toBe(-1);
    ptr('pointermove', left(), 1, W / 2 + 0.1 * W);
    expect(settle(c).steer).toBe(1);
    ptr('pointermove', left(), 1, W / 2 - 2);
    expect(settle(c).steer).toBe(1);
    ptr('pointermove', left(), 1, W / 2 - 0.1 * W);
    expect(settle(c).steer).toBe(-1);
  });
  it('a finger sliding from a zone onto the button keeps steering', () => {
    const c = make();
    c.setAction('ATTACK');
    ptr('pointerdown', left(), 1, 50);
    ptr('pointermove', button(), 1, 190);
    const s = settle(c);
    expect(s.steer).toBe(-1);
    expect(s.actionPressed).toBe(false);
  });
  it('a stale pointer moving after re-show is ignored', () => {
    const c = make();
    ptr('pointerdown', left(), 1, 50);
    c.setVisible(false);
    c.setVisible(true);
    ptr('pointermove', left(), 1, 350);
    expect(settle(c).steer).toBe(0);
  });
  it('ignores a non-primary mouse button', () => {
    const c = make();
    ptr('pointerdown', left(), 1, 50, H - 100, { pointerType: 'mouse', button: 2 });
    expect(c.poll(0.1).steer).toBe(0);
    ptr('pointerdown', left(), 2, 50, H - 100, { pointerType: 'mouse', button: 0 });
    expect(c.poll(0.1).steer).toBeLessThan(0);
  });
  it('ignores moves from unknown pointers', () => {
    const c = make();
    ptr('pointermove', left(), 9, 50);
    expect(c.poll(0.1).steer).toBe(0);
  });
});

describe('action button', () => {
  it('press yields exactly one actionPressed and no steer', () => {
    const c = make();
    c.setAction('ATTACK');
    ptr('pointerdown', button(), 1, 200);
    expect(c.poll(0.05)).toEqual({ steer: 0, actionPressed: true, ease: false, push: false });
    expect(c.poll(0.05).actionPressed).toBe(false);
    ptr('pointerup', button(), 1, 200);
    expect(c.poll(0.05).actionPressed).toBe(false);
    expect(settle(c).steer).toBe(0);
  });
  it('a tap released before the poll is still reported', () => {
    const c = make();
    c.setAction('ARGUE');
    ptr('pointerdown', button(), 1, 200);
    ptr('pointerup', button(), 1, 200);
    expect(c.poll(0.016).actionPressed).toBe(true);
  });
  it('can be pressed while steering with another finger', () => {
    const c = make();
    c.setAction('ATTACK');
    ptr('pointerdown', left(), 1, 50);
    ptr('pointerdown', button(), 2, 200);
    const s = c.poll(0.1);
    expect(s.actionPressed).toBe(true);
    expect(s.steer).toBeLessThan(0);
  });
  it('does nothing while disabled, and still does not steer', () => {
    const c = make();
    c.setAction(null);
    ptr('pointerdown', button(), 1, 200);
    expect(c.poll(0.1)).toEqual({ steer: 0, actionPressed: false, ease: false, push: false });
  });
  it('a button finger sliding sideways never steers', () => {
    const c = make();
    c.setAction('ATTACK');
    ptr('pointerdown', button(), 1, 200);
    ptr('pointermove', button(), 1, 10);
    expect(c.poll(0.1).steer).toBe(0);
  });
});

describe('action label changes', () => {
  it('null to label while the button is already held counts as one press', () => {
    const c = make();
    c.setAction(null);
    ptr('pointerdown', button(), 1, 200);
    expect(c.poll(0.05).actionPressed).toBe(false);
    c.setAction('ARGUE');
    expect(c.poll(0.05).actionPressed).toBe(true);
    expect(c.poll(0.05).actionPressed).toBe(false);
  });
  it('one press per touch: a finger left on the button never fires a second action', () => {
    const c = make();
    c.setAction('ATTACK');
    ptr('pointerdown', button(), 1, 200);
    expect(c.poll(0.05).actionPressed).toBe(true);
    // The attack is spent, the button goes dark, then lights up again four seconds later.
    c.setAction(null);
    c.setAction('ATTACK');
    expect(c.poll(0.05).actionPressed).toBe(false);
    c.setAction('ARGUE');
    expect(c.poll(0.05).actionPressed).toBe(false);
    // A fresh press works as usual.
    ptr('pointerup', button(), 1, 200);
    ptr('pointerdown', button(), 2, 200);
    expect(c.poll(0.05).actionPressed).toBe(true);
  });
  it('repeating the same label every frame while held does not repeat the press', () => {
    const c = make();
    c.setAction('ATTACK');
    ptr('pointerdown', button(), 1, 200);
    expect(c.poll(0.05).actionPressed).toBe(true);
    for (let i = 0; i < 5; i++) {
      c.setAction('ATTACK');
      expect(c.poll(0.05).actionPressed).toBe(false);
    }
  });
  it('shows ARGUE as a label', () => {
    const c = make();
    c.setAction('ARGUE');
    expect(button().textContent).toBe('ARGUE');
    ptr('pointerdown', button(), 1, 200);
    expect(c.poll(0.05).actionPressed).toBe(true);
  });
  it('left and right held together stay at 0', () => {
    const c = make();
    ptr('pointerdown', left(), 1, 50);
    ptr('pointerdown', right(), 2, 350);
    expect(settle(c).steer).toBe(0);
  });
});

describe('visibility and disposal', () => {
  it('setVisible(false) hides and releases held pointers', () => {
    const c = make();
    ptr('pointerdown', left(), 1, 50);
    c.poll(0.1);
    c.setVisible(false);
    expect(q('.wa-controls').hidden).toBe(true);
    expect(settle(c).steer).toBe(0);
    c.setVisible(true);
    expect(q('.wa-controls').hidden).toBe(false);
    expect(c.poll(0.1).steer).toBe(0);
  });
  it('setVisible(false) drops a pending press', () => {
    const c = make();
    c.setAction('ATTACK');
    ptr('pointerdown', button(), 1, 200);
    c.setVisible(false);
    expect(c.poll(0.1).actionPressed).toBe(false);
  });
  it('dispose mid-press is clean and later pointer events are inert', () => {
    const c = make();
    c.setAction('ATTACK');
    const z = left();
    ptr('pointerdown', z, 1, 50);
    ptr('pointerdown', button(), 2, 200);
    c.dispose();
    ptr('pointerup', z, 1, 50);
    ptr('pointercancel', z, 2, 50);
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
    ptr('pointerdown', z, 1, 50);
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

describe('easing off on a phone', () => {
  it('both thumbs down means ease off: no steer, ease held', () => {
    const c = make();
    ptr('pointerdown', left(), 1, 50);
    expect(c.poll(0.05).ease).toBe(false);
    ptr('pointerdown', right(), 2, 350);
    const both = settle(c);
    expect(both.ease).toBe(true);
    expect(both.steer).toBe(0);
    ptr('pointerup', right(), 2, 350);
    expect(c.poll(0.05).ease).toBe(false);
  });

  it('marks the controls while easing, so the chevrons can show it', () => {
    const c = make();
    ptr('pointerdown', left(), 1, 50);
    ptr('pointerdown', right(), 2, 350);
    c.poll(0.05);
    expect(q('.wa-controls').classList.contains('wa-easing')).toBe(true);
    ptr('pointerup', left(), 1, 50);
    c.poll(0.05);
    expect(q('.wa-controls').classList.contains('wa-easing')).toBe(false);
  });
});

describe('pushing on, on a phone', () => {
  // The root is 800 px tall; the steering zones are its lower 55% (y 360…800).
  const HIGH = 420;
  const LOW = H - 100;

  it('a thumb high in a steering zone steers and pushes; low in the zone only steers', () => {
    const c = make();
    ptr('pointerdown', left(), 1, 50, LOW);
    expect(c.poll(0.05).push).toBe(false);
    ptr('pointermove', left(), 1, 50, HIGH);
    const state = c.poll(0.05);
    expect(state.push).toBe(true);
    expect(state.steer).toBeLessThan(0);
    ptr('pointermove', left(), 1, 50, LOW);
    expect(c.poll(0.05).push).toBe(false);
  });

  it('starts pushing straight away when the thumb lands high', () => {
    const c = make();
    ptr('pointerdown', right(), 1, 350, HIGH);
    expect(c.poll(0.05).push).toBe(true);
    ptr('pointerup', right(), 1, 350, HIGH);
    expect(c.poll(0.05).push).toBe(false);
  });

  it('marks the controls while pushing, and never pushes while easing off', () => {
    const c = make();
    ptr('pointerdown', left(), 1, 50, HIGH);
    c.poll(0.05);
    expect(q('.wa-controls').classList.contains('wa-pushing')).toBe(true);
    // Both thumbs down low is ease; one high and one low is still a push with no steer.
    ptr('pointerdown', right(), 2, 350, LOW);
    const mixed = c.poll(0.05);
    expect(mixed.push).toBe(true);
    expect(mixed.ease).toBe(false);
    ptr('pointermove', left(), 1, 50, LOW);
    const both = c.poll(0.05);
    expect(both.ease).toBe(true);
    expect(both.push).toBe(false);
  });

  it('shows where to push', () => {
    make();
    expect(root.querySelectorAll('.wa-push-hint')).toHaveLength(2);
  });

  it('flush drops a boost tap still waiting to be polled', () => {
    const c = make();
    ptr('pointerdown', button(), 1, 350);
    c.flush();
    expect(c.poll(0.05).actionPressed).toBe(false);
  });
});
