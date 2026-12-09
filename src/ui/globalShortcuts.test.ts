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
    for (const overlay of ['help', 'feedback']) {
      dialog.open = overlay === 'help';
      feedback = overlay === 'feedback';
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
