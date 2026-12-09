// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createRefStatus } from './refStatus';
it('keeps all cue words outside the compact radar labels, with instant paint and cause feedback', () => {
  const view = createRefStatus();
  expect(view.root.hidden).toBe(true);
  view.update({
    state: 'APPROACHING',
    direction: 'AHEAD',
    motion: 'CLOSING',
    over: true,
    busted: false,
    lesson: false,
  });
  expect(view.root.textContent).toContain('APPROACHING');
  expect(view.root.textContent).toContain('AHEAD · CLOSING');
  expect(view.root.textContent).toContain('OVER THE LINE');
  expect(view.root.querySelector('svg')).not.toBeNull();
  view.update({
    state: 'WATCHING',
    direction: 'BEHIND',
    motion: 'RECEDING',
    over: false,
    busted: true,
    lesson: false,
  });
  expect(view.root.textContent).toContain('BUST · YELLOW LINE');
  view.update(undefined);
  expect(view.root.hidden).toBe(true);
});
