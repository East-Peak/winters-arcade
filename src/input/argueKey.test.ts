// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { listenForArgueKey } from './argueKey';

let off: (() => void) | undefined;
afterEach(() => {
  off?.();
  off = undefined;
  document.body.replaceChildren();
});

function press(k: string, init: KeyboardEventInit = {}, target: EventTarget = window) {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(e);
  return e;
}

describe('the argue key', () => {
  it('Enter argues, and is taken when it did', () => {
    const argue = vi.fn(() => true);
    off = listenForArgueKey(window, argue);
    expect(press('Enter').defaultPrevented).toBe(true);
    expect(argue).toHaveBeenCalledOnce();
  });

  it('is left alone when there was nothing to argue', () => {
    off = listenForArgueKey(window, () => false);
    expect(press('Enter').defaultPrevented).toBe(false);
  });

  it('no other key argues: Space is the boost, and stays with the game', () => {
    const argue = vi.fn(() => true);
    off = listenForArgueKey(window, argue);
    for (const k of [' ', 'a', 'ArrowUp', 'Escape', 'Tab']) press(k);
    expect(argue).not.toHaveBeenCalled();
  });

  it('not held down, not with a modifier', () => {
    const argue = vi.fn(() => true);
    off = listenForArgueKey(window, argue);
    press('Enter', { repeat: true });
    press('Enter', { metaKey: true });
    press('Enter', { ctrlKey: true });
    press('Enter', { altKey: true });
    expect(argue).not.toHaveBeenCalled();
  });

  it('Enter on a button or a link presses that, as ever', () => {
    const argue = vi.fn(() => true);
    off = listenForArgueKey(window, argue);
    const button = document.createElement('button');
    document.body.append(button);
    expect(press('Enter', {}, button).defaultPrevented).toBe(false);
    expect(argue).not.toHaveBeenCalled();
  });

  it('stops listening when told', () => {
    const argue = vi.fn(() => true);
    listenForArgueKey(window, argue)();
    press('Enter');
    expect(argue).not.toHaveBeenCalled();
  });
});
