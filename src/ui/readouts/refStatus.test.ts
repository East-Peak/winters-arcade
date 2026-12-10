// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { refDisplay } from '../../app/refDisplay';
import { createRefStatus } from './refStatus';

afterEach(() => {
  document.body.replaceChildren();
});
const cue = {
  direction: 'AHEAD',
  motion: 'CLOSING',
  over: false,
  busted: false,
  lesson: false,
} as const;
it.each([
  [15, 0, 'WATCHING', 'Referee watching', '4'],
  [16, -0.5, 'APPROACHING', 'Referee approaching', '2'],
  [16.01, -0.5, 'CLEAR', 'Referee not watching', '0'],
] as const)(
  'maps sight at %s to a wordless eye and accessible label',
  (offset, velocity, state, label, radius) => {
    const view = createRefStatus();
    view.update({ ...cue, ...refDisplay('gamble', offset, velocity, 1, 400)! });
    expect(view.root.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe(label);
    expect(view.root.querySelector('svg')?.getAttribute('data-state')).toBe(state);
    expect(view.root.querySelector('circle')?.getAttribute('r')).toBe(radius);
    expect(view.root.textContent).not.toMatch(
      /CLEAR|APPROACHING|WATCHING|AHEAD|BEHIND|CLOSING|RECEDING|BOXED IN/,
    );
  },
);
it('uses three shapes and retains only warning, bust and lesson text', () => {
  const view = createRefStatus();
  const shapes = new Set();
  for (const state of ['CLEAR', 'APPROACHING', 'WATCHING'] as const) {
    view.update({ ...cue, state, over: true, lesson: true });
    shapes.add(view.root.querySelector('path')?.getAttribute('d'));
    expect(view.root.textContent).toBe("FREE LESSONDON'T CROSS THE CENTER LINE");
  }
  expect(shapes.size).toBe(3);
  view.update({ ...cue, state: 'WATCHING', busted: true });
  expect(view.root.querySelector('.wr-ref-line')?.textContent).toBe('BUST · CENTER LINE');
  expect(view.root.querySelector<HTMLElement>('.wr-ref-lesson')?.hidden).toBe(true);
  view.update();
  expect(view.root.hidden).toBe(true);
});
it.each([false, true])(
  'places one eye beside the moto or in the phone top bar (compact=%s)',
  (compact) => {
    const stage = document.createElement('div');
    stage.id = 'stage';
    stage.classList.toggle('touch', compact);
    stage.innerHTML =
      '<div class="wr-moto"></div><div class="wr-road"></div><div class="hud-effort"></div>';
    const view = createRefStatus();
    stage.append(view.root);
    document.body.append(stage);
    view.update({ ...cue, state: 'WATCHING' });
    const eye = stage.querySelector('svg')!;
    expect(eye.parentElement).toBe(compact ? view.root : stage.querySelector('.wr-moto'));
    expect(eye.getAttribute('width')).toBe(compact ? '28' : '24');
    view.update();
    expect(eye.style.display).toBe('none');
  },
);
