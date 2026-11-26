// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createMuteButton } from './muteButton';

function audio() {
  const a = { muted: false, setMuted: vi.fn((m: boolean) => void (a.muted = m)) };
  return a;
}

describe('the sound toggle', () => {
  it('says how the sound stands', () => {
    const a = audio();
    const button = createMuteButton(a);
    expect(button.root.textContent).toBe('Sound on');
    expect(button.root.getAttribute('aria-pressed')).toBe('false');
    button.toggle();
    expect(a.setMuted).toHaveBeenCalledWith(true);
    expect(button.root.textContent).toBe('Sound off');
    expect(button.root.getAttribute('aria-pressed')).toBe('true');
  });

  it('tells listeners when it is toggled, until they let go', () => {
    const button = createMuteButton(audio());
    const heard = vi.fn();
    const stop = button.onChange(heard);
    button.toggle();
    button.root.click();
    expect(heard).toHaveBeenCalledTimes(2);
    stop();
    button.toggle();
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it('clicking toggles and gives up the focus, so a focused button does not swallow the steering keys', () => {
    const a = audio();
    const button = createMuteButton(a);
    document.body.append(button.root);
    button.root.focus();
    button.root.click();
    expect(a.muted).toBe(true);
    expect(document.activeElement).not.toBe(button.root);
    button.root.remove();
  });
});
