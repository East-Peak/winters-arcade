// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createPressGate,
  PRESS_GRACE_MS,
  PRESS_QUIET_MS,
  PRESS_SETTLE_MS,
  trackKeys,
} from './pressGate';

let untrack: () => void;
const key = (type: 'keydown' | 'keyup', code: string, init: KeyboardEventInit = {}) =>
  window.dispatchEvent(new KeyboardEvent(type, { code, key: code, ...init }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  untrack = trackKeys(window);
});
afterEach(() => {
  untrack();
  vi.useRealTimers();
});

describe('a screen that must not answer a stray press', () => {
  it('ignores presses for the grace period and the settle period, then answers', () => {
    const gate = createPressGate();
    expect(gate.open()).toBe(false);
    vi.advanceTimersByTime(PRESS_GRACE_MS - 1);
    expect(gate.open()).toBe(false);
    vi.advanceTimersByTime(PRESS_SETTLE_MS - PRESS_GRACE_MS + 1);
    expect(gate.open()).toBe(true);
  });

  it('keeps ignoring a key that was already down when the screen appeared, until it is let go', () => {
    key('keydown', 'Space');
    const gate = createPressGate();
    vi.advanceTimersByTime(PRESS_GRACE_MS + 1000);
    expect(gate.open()).toBe(false);
    key('keyup', 'Space');
    vi.advanceTimersByTime(PRESS_QUIET_MS);
    expect(gate.open()).toBe(true);
  });

  it('does not count a key pressed after the screen appeared as held-over', () => {
    const gate = createPressGate();
    vi.advanceTimersByTime(PRESS_GRACE_MS + 1000);
    key('keydown', 'Space');
    expect(gate.open()).toBe(true);
  });

  it('ignores a press while the player is still mashing: another key-down just before', () => {
    const gate = createPressGate();
    vi.advanceTimersByTime(PRESS_GRACE_MS + 1000);
    key('keydown', 'Space');
    key('keyup', 'Space');
    vi.advanceTimersByTime(PRESS_QUIET_MS - 50);
    key('keydown', 'Space');
    expect(gate.open()).toBe(false);
  });

  it('is not put off by navigation keys: Tab then Enter is one deliberate press', () => {
    const gate = createPressGate();
    vi.advanceTimersByTime(PRESS_GRACE_MS + 1000);
    key('keydown', 'Tab');
    key('keyup', 'Tab');
    vi.advanceTimersByTime(100);
    key('keydown', 'Enter');
    expect(gate.open()).toBe(true);
  });

  it('is put off by the gameplay keys (Space, arrows, WASD) just before a press', () => {
    for (const code of ['Space', 'ArrowLeft', 'ArrowUp', 'KeyA', 'KeyW', 'KeyD', 'KeyS']) {
      untrack();
      untrack = trackKeys(window);
      const gate = createPressGate();
      vi.advanceTimersByTime(PRESS_GRACE_MS + 1000);
      key('keydown', code);
      key('keyup', code);
      vi.advanceTimersByTime(100);
      key('keydown', 'Enter');
      expect(gate.open(), code).toBe(false);
    }
  });

  it('is put off by the same key pressed twice quickly, whatever it is', () => {
    const gate = createPressGate();
    vi.advanceTimersByTime(PRESS_GRACE_MS + 1000);
    key('keydown', 'Enter');
    key('keyup', 'Enter');
    vi.advanceTimersByTime(100);
    key('keydown', 'Enter');
    expect(gate.open()).toBe(false);
  });

  it('answers a deliberate press after a pause', () => {
    const gate = createPressGate();
    vi.advanceTimersByTime(PRESS_GRACE_MS + 1000);
    key('keydown', 'Space');
    key('keyup', 'Space');
    vi.advanceTimersByTime(PRESS_QUIET_MS + 50);
    key('keydown', 'Space');
    expect(gate.open()).toBe(true);
  });

  it('forgets held keys when the window loses focus (a keyup may never arrive)', () => {
    key('keydown', 'Space');
    const gate = createPressGate();
    window.dispatchEvent(new Event('blur'));
    vi.advanceTimersByTime(PRESS_SETTLE_MS);
    expect(gate.open()).toBe(true);
  });

  it('still tells keys apart when the events carry no code', () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
    const gate = createPressGate();
    vi.advanceTimersByTime(PRESS_GRACE_MS + 1000);
    expect(gate.open()).toBe(false);
    window.dispatchEvent(new KeyboardEvent('keyup', { key: ' ' }));
    vi.advanceTimersByTime(PRESS_QUIET_MS);
    expect(gate.open()).toBe(true);
  });

  it('is not fooled by key auto-repeat of a held key', () => {
    key('keydown', 'Space');
    const gate = createPressGate();
    vi.advanceTimersByTime(PRESS_GRACE_MS + 1000);
    key('keydown', 'Space', { repeat: true });
    expect(gate.open()).toBe(false);
  });

  describe('a rhythm begun before the screen appeared', () => {
    /** Taps every `period` ms from before the screen; the first lands `lead` ms before it appears. */
    const tapper = (period: number, firstAfter: number, taps: number): boolean[] => {
      const gate = createPressGate();
      const answered: boolean[] = [];
      vi.advanceTimersByTime(firstAfter);
      for (let i = 0; i < taps; i++) {
        key('keydown', 'Space');
        answered.push(gate.open());
        key('keyup', 'Space');
        vi.advanceTimersByTime(period);
      }
      return answered;
    };

    it('never restarts for a 1.7 Hz tapper (every 590 ms), however long they keep going', () => {
      // The last pre-screen tap was 300 ms before the screen, so the next is 290 ms after it.
      expect(tapper(590, 290, 40).every((open) => !open)).toBe(true);
    });

    it('holds a 1 Hz tapper through the first beat, then takes the 1 s of quiet as a pause', () => {
      // The last pre-screen tap was 600 ms before the screen: the next lands at +400 ms (inside
      // the grace), and the one after has had 1 s of quiet before it, which is a choice.
      expect(tapper(1000, 400, 3)).toEqual([false, true, true]);
    });

    it('answers a deliberate press after a pause, first time', () => {
      const gate = createPressGate();
      key('keydown', 'Space');
      key('keyup', 'Space');
      vi.advanceTimersByTime(PRESS_GRACE_MS + PRESS_SETTLE_MS);
      key('keydown', 'Space');
      expect(gate.open()).toBe(true);
    });

    it('lets a keyboard user tab to the button and press Enter once the screen has settled', () => {
      const gate = createPressGate();
      vi.advanceTimersByTime(PRESS_SETTLE_MS - 200);
      key('keydown', 'Tab');
      key('keyup', 'Tab');
      vi.advanceTimersByTime(200);
      key('keydown', 'Enter');
      expect(gate.open()).toBe(true);
    });

    it('counts taps as well as keys', () => {
      const gate = createPressGate();
      for (let i = 0; i < 6; i++) {
        vi.advanceTimersByTime(590);
        window.dispatchEvent(new Event('pointerdown'));
      }
      expect(gate.open()).toBe(false);
    });
  });
});

describe('a menu the player opened on purpose', () => {
  it('answers after its own short grace, and a click does not count against itself', () => {
    const gate = createPressGate({ deliberateGraceMs: 250 });
    vi.advanceTimersByTime(249);
    expect(gate.open()).toBe(false);
    vi.advanceTimersByTime(2);
    window.dispatchEvent(new Event('pointerdown'));
    expect(gate.open()).toBe(true);
  });

  it('still holds against a key that was down when it appeared', () => {
    key('keydown', 'Space');
    const gate = createPressGate({ deliberateGraceMs: 250 });
    vi.advanceTimersByTime(1000);
    expect(gate.open()).toBe(false);
    key('keyup', 'Space');
    expect(gate.open()).toBe(true);
  });
});

describe('a menu the arrows move around in', () => {
  const MENU = { mashKey: /^(Space| )$/ };

  it('lets Enter follow an arrow at once: that is navigating, not mashing', () => {
    const gate = createPressGate(MENU);
    vi.advanceTimersByTime(PRESS_GRACE_MS + 1000);
    key('keydown', 'ArrowDown');
    key('keyup', 'ArrowDown');
    vi.advanceTimersByTime(100);
    key('keydown', 'Enter');
    expect(gate.open()).toBe(true);
  });

  it('while the same gate without the option still takes that for mashing', () => {
    const gate = createPressGate();
    vi.advanceTimersByTime(PRESS_GRACE_MS + 1000);
    key('keydown', 'ArrowDown');
    key('keyup', 'ArrowDown');
    vi.advanceTimersByTime(100);
    key('keydown', 'Enter');
    expect(gate.open()).toBe(false);
  });

  it('still ignores a press that follows Space closely, and Enter after Enter', () => {
    const gate = createPressGate(MENU);
    vi.advanceTimersByTime(PRESS_GRACE_MS + 1000);
    key('keydown', 'Space');
    key('keyup', 'Space');
    vi.advanceTimersByTime(100);
    key('keydown', 'Enter');
    expect(gate.open()).toBe(false);
    key('keyup', 'Enter');
    vi.advanceTimersByTime(100);
    key('keydown', 'Enter');
    expect(gate.open()).toBe(false);
  });
});
