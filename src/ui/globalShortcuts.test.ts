// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { listenForGlobalShortcuts } from './globalShortcuts';

it('the production capture listeners leave help and feedback keys alone, then resume', () => {
  const dialog = document.createElement('dialog');
  dialog.className = 'season-help-panel';
  document.body.append(dialog);
  const mute = vi.fn(),
    wake = vi.fn(),
    pause = vi.fn();
  let feedback = false;
  const stop = listenForGlobalShortcuts(
    window,
    () => 'racing',
    pause,
    mute,
    wake,
    () => feedback,
  );
  const key = (key: string) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    dialog.dispatchEvent(event);
    return event;
  };
  try {
    for (const overlay of ['help', 'feedback', 'sponsors']) {
      dialog.open = overlay === 'help';
      feedback = overlay === 'feedback';
      dialog.setAttribute('role', overlay === 'sponsors' ? 'dialog' : 'presentation');
      dialog.setAttribute('aria-modal', String(overlay === 'sponsors'));
      for (const k of [
        'm',
        'M',
        ' ',
        'Enter',
        'ArrowLeft',
        'ArrowRight',
        'ArrowUp',
        'ArrowDown',
        'r',
        'Escape',
        'p',
      ])
        expect(key(k).defaultPrevented).toBe(false);
      expect(mute).not.toHaveBeenCalled();
      expect(wake).not.toHaveBeenCalled();
      expect(pause).not.toHaveBeenCalled();
    }
    dialog.open = false;
    dialog.removeAttribute('aria-modal');
    feedback = false;
    key('m');
    key('Enter');
    key('p');
    expect(mute).toHaveBeenCalledOnce();
    expect(wake).toHaveBeenCalledOnce();
    expect(pause).toHaveBeenCalledOnce();
  } finally {
    stop();
    dialog.remove();
  }
});

it('pause owns Escape while pause and results retain mute and wake shortcuts', () => {
  let state: 'paused' | 'results' = 'paused';
  const pause = vi.fn(),
    mute = vi.fn(),
    wake = vi.fn();
  const stop = listenForGlobalShortcuts(
    window,
    () => state,
    pause,
    mute,
    wake,
    () => false,
  );
  try {
    for (const next of ['paused', 'results'] as const) {
      state = next;
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'm' }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    }
    expect(pause).toHaveBeenCalledOnce();
    expect(mute).toHaveBeenCalledTimes(2);
    // Pause consumes Escape before the wake listener.
    expect(wake).toHaveBeenCalledTimes(3);
  } finally {
    stop();
  }
});
