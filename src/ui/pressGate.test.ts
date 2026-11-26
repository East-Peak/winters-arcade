// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPressGate, PRESS_GRACE_MS, PRESS_QUIET_MS, trackKeys } from './pressGate';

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
  it('ignores presses for the grace period, then answers', () => {
    const gate = createPressGate();
    expect(gate.open()).toBe(false);
    vi.advanceTimersByTime(PRESS_GRACE_MS - 1);
    expect(gate.open()).toBe(false);
    vi.advanceTimersByTime(1);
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
    vi.advanceTimersByTime(PRESS_GRACE_MS + PRESS_QUIET_MS);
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
});
