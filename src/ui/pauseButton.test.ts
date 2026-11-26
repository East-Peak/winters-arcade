// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createPauseButton } from './pauseButton';

describe('on-screen pause button', () => {
  it('is a plain button with a pause glyph, no words on screen, and a name for screen readers', () => {
    const { root } = createPauseButton(() => undefined);
    expect(root.tagName).toBe('BUTTON');
    expect(root.type).toBe('button');
    expect(root.textContent).toBe('');
    expect(root.querySelectorAll('i')).toHaveLength(2);
    expect(root.getAttribute('aria-label')).toBe('Pause');
  });

  it('pauses on a tap, and is out of the way (and untappable) until shown', () => {
    const onPress = vi.fn();
    const button = createPauseButton(onPress);
    expect(button.root.hidden).toBe(true);
    button.setVisible(true);
    expect(button.root.hidden).toBe(false);
    button.root.click();
    expect(onPress).toHaveBeenCalledOnce();
    button.setVisible(false);
    expect(button.root.hidden).toBe(true);
  });

  it('does not keep the focus: a focused button would take the next Space', () => {
    const button = createPauseButton(() => undefined);
    document.body.append(button.root);
    button.setVisible(true);
    button.root.focus();
    button.root.click();
    expect(document.activeElement).not.toBe(button.root);
    button.root.remove();
  });
});
