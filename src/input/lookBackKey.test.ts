// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { createLookBackKey, type LookBackKey } from './lookBackKey';

let look: LookBackKey | undefined;
afterEach(() => {
  look?.dispose();
  look = undefined;
});

function key(
  type: 'keydown' | 'keyup',
  k: string,
  init: KeyboardEventInit = {},
  on: EventTarget = window,
) {
  const e = new KeyboardEvent(type, { key: k, bubbles: true, cancelable: true, ...init });
  on.dispatchEvent(e);
  return e;
}

describe('look-back key', () => {
  it('is held while either Shift or C is down', () => {
    look = createLookBackKey(window, document);
    expect(look.held()).toBe(false);
    key('keydown', 'Shift', { code: 'ShiftLeft', shiftKey: true });
    expect(look.held()).toBe(true);
    key('keyup', 'Shift', { code: 'ShiftLeft' });
    expect(look.held()).toBe(false);
    key('keydown', 'Shift', { code: 'ShiftRight', shiftKey: true });
    expect(look.held()).toBe(true);
    key('keyup', 'Shift', { code: 'ShiftRight' });
    key('keydown', 'c');
    expect(look.held()).toBe(true);
    key('keyup', 'c');
    expect(look.held()).toBe(false);
  });

  it('takes a capital C (Shift down, or Caps Lock) the same', () => {
    look = createLookBackKey(window, document);
    key('keydown', 'C', { shiftKey: true });
    expect(look.held()).toBe(true);
    key('keyup', 'C', { shiftKey: true });
    expect(look.held()).toBe(false);
  });

  it('stays held until every key that holds it is up', () => {
    look = createLookBackKey(window, document);
    key('keydown', 'Shift', { shiftKey: true });
    key('keydown', 'c', { shiftKey: true });
    key('keyup', 'Shift');
    expect(look.held()).toBe(true);
    key('keyup', 'c');
    expect(look.held()).toBe(false);
  });

  it('ignores other keys, and C or Shift with Ctrl, Meta or Alt down', () => {
    look = createLookBackKey(window, document);
    for (const k of ['w', 'a', ' ', 'ArrowUp', 'x']) key('keydown', k);
    expect(look.held()).toBe(false);
    for (const mod of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      key('keydown', 'c', mod);
      key('keydown', 'Shift', { ...mod, shiftKey: true });
      expect(look.held()).toBe(false);
    }
  });

  it('lets a form keep its own C', () => {
    look = createLookBackKey(window, document);
    const field = document.createElement('input');
    document.body.append(field);
    key('keydown', 'c', {}, field);
    expect(look.held()).toBe(false);
    field.remove();
  });

  it('lets go when the window loses focus or the page is hidden', () => {
    look = createLookBackKey(window, document);
    key('keydown', 'c');
    window.dispatchEvent(new Event('blur'));
    expect(look.held()).toBe(false);
    key('keydown', 'Shift', { shiftKey: true });
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    expect(look.held()).toBe(false);
  });

  it('lets go when Cmd goes down (macOS swallows the keyups)', () => {
    look = createLookBackKey(window, document);
    key('keydown', 'c');
    key('keydown', 'Meta', { metaKey: true });
    expect(look.held()).toBe(false);
  });

  it('lets go of Shift when a later key says Shift is up (a keyup the browser never delivered)', () => {
    look = createLookBackKey(window, document);
    key('keydown', 'Shift', { code: 'ShiftLeft', shiftKey: true });
    // Still down: another key pressed with Shift held reports it.
    key('keydown', 'ArrowUp', { shiftKey: true });
    expect(look.held()).toBe(true);
    // The keyup for Shift is lost. The next key event without Shift proves it is up.
    key('keydown', 'ArrowUp', { shiftKey: false });
    expect(look.held()).toBe(false);
  });

  it('lets go of Shift on a lost keyup when a key is released or the pointer moves without it', () => {
    look = createLookBackKey(window, document);
    key('keydown', 'Shift', { shiftKey: true });
    key('keyup', 'ArrowLeft', { shiftKey: false });
    expect(look.held()).toBe(false);
    key('keydown', 'Shift', { shiftKey: true });
    window.dispatchEvent(new MouseEvent('pointermove', { shiftKey: false }));
    expect(look.held()).toBe(false);
  });

  it('a lost Shift keyup does not let go of C, and C held does not hide that Shift is up', () => {
    look = createLookBackKey(window, document);
    key('keydown', 'Shift', { shiftKey: true });
    key('keydown', 'C', { shiftKey: true });
    key('keydown', 'c', { shiftKey: false });
    expect(look.held()).toBe(true);
    key('keyup', 'c');
    expect(look.held()).toBe(false);
  });

  it('does not swallow the keys: Shift and C keep their native behaviour', () => {
    look = createLookBackKey(window, document);
    expect(key('keydown', 'c').defaultPrevented).toBe(false);
    expect(key('keydown', 'Shift', { shiftKey: true }).defaultPrevented).toBe(false);
  });

  it('stops listening when disposed', () => {
    look = createLookBackKey(window, document);
    look.dispose();
    key('keydown', 'c');
    expect(look.held()).toBe(false);
  });
});
