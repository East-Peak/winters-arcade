// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createMuteButton } from './muteButton';

function sound() {
  const s = {
    isOff: false,
    off: () => s.isOff,
    toggle: vi.fn(() => void (s.isOff = !s.isOff)),
  };
  return s;
}

describe('the sound toggle', () => {
  it('says how the sound stands', () => {
    const a = sound();
    const button = createMuteButton(a);
    expect(button.root.textContent).toBe('Sound on');
    expect(button.root.getAttribute('aria-pressed')).toBe('false');
    button.toggle();
    expect(a.toggle).toHaveBeenCalledOnce();
    expect(button.root.textContent).toBe('Sound off');
    expect(button.root.getAttribute('aria-pressed')).toBe('true');
  });

  it('shows a remembered off from the start', () => {
    const a = sound();
    a.isOff = true;
    const button = createMuteButton(a);
    expect(button.root.textContent).toBe('Sound off');
    expect(button.root.getAttribute('aria-pressed')).toBe('true');
  });

  it('tells listeners when it is toggled, until they let go', () => {
    const button = createMuteButton(sound());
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
    const a = sound();
    const button = createMuteButton(a);
    document.body.append(button.root);
    button.root.focus();
    button.root.click();
    expect(a.isOff).toBe(true);
    expect(document.activeElement).not.toBe(button.root);
    button.root.remove();
  });
});
