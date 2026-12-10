// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createPanel, panelBox } from './panel';
import { beginLesson, LESSONS } from './director';
const state = beginLesson(LESSONS, 'line', {
  time: 0,
  onWheel: true,
  legs: 0.7,
  pushing: false,
  easing: false,
  place: 2,
  s: 30,
  corner: 200,
  racing: true,
});
it.each([
  [320, 568],
  [320, 320],
  [568, 320],
  [390, 844],
])('contains the panel inside %s × %s, above touch controls', (width, height) => {
  const b = panelBox(width, height);
  expect(b.width + 24).toBeLessThanOrEqual(width);
  expect(b.top + b.maxHeight + 100).toBeLessThanOrEqual(height);
  expect(b.maxHeight).toBeGreaterThanOrEqual(72);
});
it('offers tap and Enter, blocks repeat, isolates buttons, and disposes listeners', () => {
  const command = vi.fn();
  const quit = vi.fn();
  const panel = createPanel(command, quit, () => true);
  document.body.append(panel.root);
  panel.paint(state);
  const button = panel.root.querySelector<HTMLButtonElement>('[data-command]')!;
  button.click();
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true }));
  expect(command).toHaveBeenCalledTimes(2);
  panel.paint({ ...state, phase: 'nice', progress: 1 });
  expect(button.disabled).toBe(true);
  expect(panel.root.textContent).toContain('NICE');
  panel.dispose();
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  expect(command).toHaveBeenCalledTimes(2);
});
it('ignores keys while paused and highlights the real HUD element', () => {
  const command = vi.fn();
  const hud = document.createElement('div');
  hud.className = 'hud-legs';
  document.body.append(hud);
  const panel = createPanel(
    command,
    () => undefined,
    () => false,
  );
  panel.paint({ ...state, id: 'draft', phase: 'live' });
  expect(hud.classList.contains('tutorial-highlight')).toBe(true);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  expect(command).not.toHaveBeenCalled();
  panel.dispose();
  expect(hud.classList.contains('tutorial-highlight')).toBe(false);
});
