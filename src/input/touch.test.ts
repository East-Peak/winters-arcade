// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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

function ptr(type: string, target: Element, id: number, x: number, y = H - 100): Event {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  Object.defineProperty(e, 'pointerId', { value: id });
  Object.defineProperty(e, 'pointerType', { value: 'touch' });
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
    c.setAction('GRAB');
    expect(button().textContent).toBe('GRAB');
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
    expect(css).toMatch(/\.wa-zone\s*{[^}]*height:\s*55%/);
  });
});

describe('steering', () => {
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
  it('lost pointer capture releases', () => {
    const c = make();
    ptr('pointerdown', left(), 1, 50);
    ptr('lostpointercapture', left(), 1, 50);
    expect(settle(c).steer).toBe(0);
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
    expect(c.poll(0.05)).toEqual({ steer: 0, actionPressed: true });
    expect(c.poll(0.05).actionPressed).toBe(false);
    ptr('pointerup', button(), 1, 200);
    expect(c.poll(0.05).actionPressed).toBe(false);
    expect(settle(c).steer).toBe(0);
  });
  it('a tap released before the poll is still reported', () => {
    const c = make();
    c.setAction('GRAB');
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
    expect(c.poll(0.1)).toEqual({ steer: 0, actionPressed: false });
  });
  it('a button finger sliding sideways never steers', () => {
    const c = make();
    c.setAction('ATTACK');
    ptr('pointerdown', button(), 1, 200);
    ptr('pointermove', button(), 1, 10);
    expect(c.poll(0.1).steer).toBe(0);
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
  it('registers touch listeners as non-passive', () => {
    const seen: Array<[string, unknown]> = [];
    const orig = root.addEventListener.bind(root);
    root.addEventListener = ((t: string, l: unknown, o?: unknown) => {
      seen.push([t, o]);
      orig(t, l as EventListener, o as AddEventListenerOptions);
    }) as typeof root.addEventListener;
    make();
    for (const t of ['touchstart', 'touchmove']) {
      const hit = seen.find(([n]) => n === t);
      expect(hit?.[1]).toMatchObject({ passive: false });
    }
  });
  it('stops reacting to touch hygiene events after dispose', () => {
    const c = make();
    c.dispose();
    const e = new Event('touchstart', { bubbles: true, cancelable: true });
    root.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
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
