// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { createKeyboardInput } from './keyboard';
import type { InputSource } from './core';

let input: InputSource | undefined;
afterEach(() => {
  input?.dispose();
  input = undefined;
});

function key(type: 'keydown' | 'keyup', k: string, init: KeyboardEventInit = {}) {
  const e = new KeyboardEvent(type, { key: k, bubbles: true, cancelable: true, ...init });
  window.dispatchEvent(e);
  return e;
}

describe('keyboard input', () => {
  it('keeps every key working with Shift held (the look-back key): W/A/S/D, arrows, Space', () => {
    input = createKeyboardInput(window);
    key('keydown', 'Shift', { shiftKey: true });
    key('keydown', 'W', { shiftKey: true });
    expect(input.poll(0.016).push).toBe(true);
    key('keyup', 'W', { shiftKey: true });
    expect(input.poll(0.016).push).toBe(false);
    key('keydown', 'S', { shiftKey: true });
    expect(input.poll(0.016).ease).toBe(true);
    key('keyup', 'S', { shiftKey: true });
    key('keydown', 'A', { shiftKey: true });
    expect(input.poll(0.1).steer).toBeLessThan(0);
    // Shift let go first, then the letter comes up as lower case: the key is not left stuck.
    key('keyup', 'Shift');
    key('keyup', 'a');
    for (let i = 0; i < 20; i++) input.poll(0.05);
    expect(input.poll(0.05).steer).toBe(0);
    key('keydown', 'Shift', { shiftKey: true });
    key('keydown', 'ArrowUp', { shiftKey: true });
    expect(input.poll(0.016).push).toBe(true);
    key('keyup', 'ArrowUp', { shiftKey: true });
    key('keydown', ' ', { shiftKey: true });
    expect(input.poll(0.016).actionPressed).toBe(true);
    key('keyup', ' ', { shiftKey: true });
  });
  it('does not mistake Shift or C for a race key', () => {
    input = createKeyboardInput(window);
    key('keydown', 'Shift', { shiftKey: true });
    key('keydown', 'c', { shiftKey: true });
    expect(input.poll(0.016)).toEqual({ steer: 0, actionPressed: false, ease: false, push: false });
  });

  it('steers left and right, smoothed', () => {
    input = createKeyboardInput(window);
    key('keydown', 'ArrowLeft');
    expect(input.poll(0.1).steer).toBeCloseTo(-0.6, 6);
    key('keyup', 'ArrowLeft');
    key('keydown', 'd');
    expect(input.poll(0.05).steer).toBeGreaterThan(-0.6);
    for (let i = 0; i < 60; i++) input.poll(0.05);
    expect(input.poll(0.05).steer).toBe(1);
  });
  it('matches keys case-insensitively', () => {
    input = createKeyboardInput(window);
    key('keydown', 'A');
    expect(input.poll(0.1).steer).toBeLessThan(0);
  });
  it('both directions cancel and release returns to 0', () => {
    input = createKeyboardInput(window);
    key('keydown', 'ArrowLeft');
    key('keydown', 'ArrowRight');
    expect(input.poll(0.1).steer).toBe(0);
    key('keyup', 'ArrowLeft');
    key('keyup', 'ArrowRight');
    expect(input.poll(0.1).steer).toBe(0);
  });
  it('a held direction survives releasing its alias key only when another still down', () => {
    input = createKeyboardInput(window);
    key('keydown', 'a');
    key('keydown', 'ArrowLeft');
    key('keyup', 'a');
    expect(input.poll(0.1).steer).toBeLessThan(0);
  });
  it.each([' '])('action key %j fires once', (k) => {
    input = createKeyboardInput(window);
    key('keydown', k);
    expect(input.poll(0.016).actionPressed).toBe(true);
    expect(input.poll(0.016).actionPressed).toBe(false);
    key('keyup', k);
  });
  it('ignores auto-repeat and holding', () => {
    input = createKeyboardInput(window);
    key('keydown', ' ');
    input.poll(0.016);
    key('keydown', ' ', { repeat: true });
    expect(input.poll(0.016).actionPressed).toBe(false);
  });
  it('reports a tap released before the poll', () => {
    input = createKeyboardInput(window);
    key('keydown', ' ');
    key('keyup', ' ');
    expect(input.poll(0.016).actionPressed).toBe(true);
  });
  it('prevents default on handled keys only', () => {
    input = createKeyboardInput(window);
    for (const k of [' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'a', 'd', 'w', 's']) {
      expect(key('keydown', k).defaultPrevented).toBe(true);
    }
    expect(key('keydown', 'PageDown').defaultPrevented).toBe(false);
    expect(key('keydown', 'x').defaultPrevented).toBe(false);
  });
  it('does not hijack browser shortcuts', () => {
    input = createKeyboardInput(window);
    const e = key('keydown', 'a', { ctrlKey: true });
    expect(e.defaultPrevented).toBe(false);
    expect(input.poll(0.1).steer).toBe(0);
  });
  it('blur releases everything', () => {
    input = createKeyboardInput(window);
    key('keydown', 'ArrowLeft');
    input.poll(0.1);
    window.dispatchEvent(new Event('blur'));
    for (let i = 0; i < 40; i++) input.poll(0.05);
    expect(input.poll(0.05).steer).toBe(0);
  });
  it('works on an element target', () => {
    const el = document.createElement('div');
    input = createKeyboardInput(el);
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(input.poll(0.1).steer).toBeGreaterThan(0);
  });
  it('dispose removes listeners', () => {
    const i = createKeyboardInput(window);
    i.dispose();
    const e = key('keydown', 'ArrowLeft');
    expect(e.defaultPrevented).toBe(false);
    expect(i.poll(0.1).steer).toBe(0);
  });
  it('ignores keys aimed at buttons, links, inputs and editable content', () => {
    input = createKeyboardInput(window);
    const mk = (tag: string, attrs: Record<string, string> = {}) => {
      const e = document.createElement(tag);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
      document.body.append(e);
      return e;
    };
    const targets = [
      mk('button'),
      mk('a', { href: '#' }),
      mk('input'),
      mk('textarea'),
      mk('select'),
      mk('div', { contenteditable: 'true' }),
    ];
    for (const t of targets) {
      for (const k of [' ', 'a', 'ArrowLeft']) {
        const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
        t.dispatchEvent(e);
        expect(e.defaultPrevented, `${t.tagName} ${k}`).toBe(false);
      }
      t.remove();
    }
    const s = input.poll(0.1);
    expect(s.steer).toBe(0);
    expect(s.actionPressed).toBe(false);
  });
  it('still handles keys aimed at a plain element inside the page', () => {
    input = createKeyboardInput(window);
    const div = document.createElement('div');
    document.body.append(div);
    const e = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    div.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    expect(input.poll(0.1).actionPressed).toBe(true);
    div.remove();
  });
  it('does not throw on events without a key', () => {
    input = createKeyboardInput(window);
    const errors: unknown[] = [];
    const onError = (e: ErrorEvent) => {
      e.preventDefault();
      errors.push(e.error);
    };
    window.addEventListener('error', onError);
    window.dispatchEvent(new Event('keydown'));
    window.dispatchEvent(new Event('keyup'));
    window.removeEventListener('error', onError);
    expect(errors).toEqual([]);
    expect(input.poll(0.1)).toEqual({ steer: 0, actionPressed: false, ease: false, push: false });
  });
  it('a Meta keydown clears held keys (macOS drops keyups under Cmd)', () => {
    input = createKeyboardInput(window);
    key('keydown', 'ArrowLeft');
    input.poll(0.1);
    key('keydown', 'Meta', { metaKey: true });
    for (let i = 0; i < 40; i++) input.poll(0.05);
    expect(input.poll(0.05).steer).toBe(0);
  });
  it('keyup without keydown is inert', () => {
    input = createKeyboardInput(window);
    const e = key('keyup', ' ');
    expect(e.defaultPrevented).toBe(false);
    expect(input.poll(0.1)).toEqual({ steer: 0, actionPressed: false, ease: false, push: false });
  });
});

describe('easing off', () => {
  it('holds ease while S or the down arrow is held, and releases with the key', () => {
    const input = createKeyboardInput(window);
    expect(input.poll(0.016).ease).toBe(false);
    key('keydown', 's');
    expect(input.poll(0.016).ease).toBe(true);
    expect(input.poll(0.016).ease).toBe(true);
    key('keyup', 's');
    expect(input.poll(0.016).ease).toBe(false);
    key('keydown', 'ArrowDown');
    expect(input.poll(0.016).ease).toBe(true);
    key('keyup', 'ArrowDown');
    input.dispose();
  });

  it('never scrolls the page with the down arrow, and lets go on blur', () => {
    const input = createKeyboardInput(window);
    const e = key('keydown', 'ArrowDown');
    expect(e.defaultPrevented).toBe(true);
    window.dispatchEvent(new Event('blur'));
    expect(input.poll(0.016).ease).toBe(false);
    input.dispose();
  });

  it('eases and steers at the same time', () => {
    const input = createKeyboardInput(window);
    key('keydown', 's');
    key('keydown', 'a');
    const state = input.poll(0.1);
    expect(state.ease).toBe(true);
    expect(state.steer).toBeLessThan(0);
    input.dispose();
  });
});

describe('boost only on Space; W and the up arrow push', () => {
  it.each(['Enter', 'ArrowUp', 'w', 'W'])('%j never fires the boost', (k) => {
    const input = createKeyboardInput(window);
    key('keydown', k);
    expect(input.poll(0.016).actionPressed).toBe(false);
    key('keyup', k);
    input.dispose();
  });

  it('holds push while W or the up arrow is held', () => {
    const input = createKeyboardInput(window);
    expect(input.poll(0.016).push).toBe(false);
    key('keydown', 'w');
    expect(input.poll(0.016).push).toBe(true);
    expect(input.poll(0.016).push).toBe(true);
    key('keyup', 'w');
    expect(input.poll(0.016).push).toBe(false);
    const e = key('keydown', 'ArrowUp');
    expect(e.defaultPrevented).toBe(true);
    expect(input.poll(0.016).push).toBe(true);
    key('keyup', 'ArrowUp');
    input.dispose();
  });

  it('can push, steer and boost together', () => {
    const input = createKeyboardInput(window);
    key('keydown', 'w');
    key('keydown', 'd');
    key('keydown', ' ');
    const state = input.poll(0.1);
    expect(state.push).toBe(true);
    expect(state.steer).toBeGreaterThan(0);
    expect(state.actionPressed).toBe(true);
    input.dispose();
  });

  describe('flush: the start gesture is consumed', () => {
    it('drops a Space press that is waiting to be polled', () => {
      input = createKeyboardInput(window);
      key('keydown', ' ');
      input.flush();
      expect(input.poll(0.05).actionPressed).toBe(false);
    });
    it('ignores a key still held from the start until it is let go, then answers it again', () => {
      input = createKeyboardInput(window);
      key('keydown', 'ArrowUp');
      key('keydown', ' ');
      input.flush();
      expect(input.poll(0.05)).toMatchObject({ actionPressed: false, push: false });
      key('keydown', ' ', { repeat: true });
      expect(input.poll(0.05).actionPressed).toBe(false);
      key('keyup', ' ');
      key('keyup', 'ArrowUp');
      key('keydown', ' ');
      expect(input.poll(0.05).actionPressed).toBe(true);
    });
    it('drops the smoothed steer too: a key let go while paused does not steer on after resume', () => {
      input = createKeyboardInput(window);
      key('keydown', 'ArrowLeft');
      for (let i = 0; i < 20; i++) input.poll(0.05);
      input.flush();
      key('keyup', 'ArrowLeft');
      expect(input.poll(0.05).steer).toBe(0);
    });
    it('does not eat a different key pressed after the flush', () => {
      input = createKeyboardInput(window);
      key('keydown', ' ');
      input.flush();
      key('keydown', 'ArrowLeft');
      expect(input.poll(0.1).steer).toBeLessThan(0);
    });
  });
});
