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
  expect(view.root.textContent).toContain("DON'T CROSS THE CENTER LINE");
  expect(view.root.querySelector('svg')).not.toBeNull();
  view.update({
    state: 'WATCHING',
    direction: 'BEHIND',
    motion: 'RECEDING',
    over: false,
    busted: true,
    lesson: false,
  });
  expect(view.root.textContent).toContain('BUST · CENTER LINE');
  view.update(undefined);
  expect(view.root.hidden).toBe(true);
});

it('uses distinct eye shapes, arrows, and a separate lesson sub-label', () => {
  const view = createRefStatus();
  const shapes = new Set<string | null>();
  for (const state of ['CLEAR', 'APPROACHING', 'WATCHING'] as const) {
    view.update({
      state,
      direction: 'AHEAD',
      motion: 'CLOSING',
      over: false,
      busted: false,
      lesson: true,
    });
    shapes.add(view.root.querySelector('path')!.getAttribute('d'));
    expect(view.root.textContent).toContain('↑ AHEAD · CLOSING');
    expect(view.root.querySelector('.wr-ref-lesson')?.textContent).toBe('FREE LESSON');
  }
  expect(shapes.size).toBe(3);
  view.update({
    state: 'CLEAR',
    direction: 'BEHIND',
    motion: 'RECEDING',
    over: false,
    busted: false,
    lesson: false,
  });
  expect(view.root.textContent).toContain('↓ BEHIND · RECEDING');
  expect(view.root.querySelector<HTMLElement>('.wr-ref-lesson')?.hidden).toBe(true);
});
it('shows a separate BOXED IN label only while boxed, leaving the ref text intact', () => {
  const view = createRefStatus();
  const cue = {
    state: 'CLEAR',
    direction: 'AHEAD',
    motion: 'RECEDING',
    over: false,
    busted: false,
    lesson: false,
  } as const;
  view.update({ ...cue, boxedIn: true });
  expect(view.root.querySelector<HTMLElement>('.wr-ref-boxed')?.hidden).toBe(false);
  expect(view.root.querySelector('.wr-ref-boxed')?.textContent).toBe('BOXED IN');
  expect(view.root.textContent).toContain('CLEAR');
  view.update(cue);
  expect(view.root.querySelector<HTMLElement>('.wr-ref-boxed')?.hidden).toBe(true);
});
