// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { pauseScreen } from '../ui/screens';
it('adds explicit tutorial pause actions without changing the ordinary menu', () => {
  const now = vi.spyOn(performance, 'now').mockReturnValue(0);
  const skip = vi.fn();
  const toggle = {
    label: () => '',
    off: () => false,
    toggle: () => undefined,
    subscribe: () => () => undefined,
  };
  const handlers = {
    onResume: vi.fn(),
    onRestart: vi.fn(),
    onQuit: vi.fn(),
    sound: toggle,
    music: toggle,
  };
  const menu = pauseScreen({ ...handlers, onSkipLesson: skip });
  document.body.append(menu);
  const buttons = [...menu.querySelectorAll('button')];
  expect(buttons.map((b) => b.textContent)).toContain('Skip lesson');
  expect(buttons.map((b) => b.textContent)).toContain('Restart lesson');
  expect(buttons.map((b) => b.textContent)).toContain('Quit tutorial');
  now.mockReturnValue(1000);
  buttons.find((b) => b.textContent === 'Skip lesson')!.click();
  expect(skip).toHaveBeenCalledOnce();
  expect(pauseScreen(handlers).textContent).not.toContain('lesson');
  now.mockRestore();
});
