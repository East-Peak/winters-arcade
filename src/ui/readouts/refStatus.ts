import type { RefCue } from '../../game/refGamble';
import { el } from '../dom';
import { refLayout } from './refLayout';
import { svg } from './svg';

export interface RefStatus extends RefCue {
  readonly over: boolean;
  readonly busted: boolean;
  readonly lesson: boolean;
}

/** One wordless eye follows the moto; compact phones keep it at the top bar's edge. */
export function createRefStatus() {
  const eye = svg('svg', {
    viewBox: '0 0 24 16',
    width: 24,
    height: 24,
    'aria-hidden': 'true',
    class: 'wr-ref-eye',
  });
  const lid = svg('path', { fill: 'none', stroke: 'currentColor', 'stroke-width': 2 });
  const pupil = svg('circle', { cx: 12, cy: 8, r: 0, fill: 'currentColor' });
  eye.append(lid, pupil);
  // The radar is decorative. Keep its accessible equivalent outside that hidden subtree.
  const accessible = el('span', 'wr-ref-accessible');
  accessible.setAttribute('role', 'img');
  const lesson = el('small', 'wr-ref-lesson', 'FREE LESSON');
  const line = el('div', 'wr-ref-line');
  const feedback = el('div', 'wr-ref-feedback', lesson, line);
  const root = el('div', 'wr-ref-status', eye, accessible, feedback);
  root.hidden = true;
  eye.style.display = 'none';
  let last = '';
  let observer: ResizeObserver | undefined;
  const layout = () => {
    const stage = root.closest<HTMLElement>('#stage');
    if (!stage) return;
    const compact = stage.classList.contains('touch');
    const parent = compact ? root : stage.querySelector('.wr-moto');
    if (parent && eye.parentElement !== parent) parent.append(eye);
    const bounds = stage.getBoundingClientRect();
    const bar = stage.querySelector(compact ? '.wr-road' : '.hud-effort')?.getBoundingClientRect();
    const bottom = bar ? bar.bottom - bounds.top : 0;
    const box = refLayout(bar ? bar.right - bounds.left : bounds.width, compact, bottom);
    for (const [key, value] of Object.entries(box)) eye.style.setProperty(key, `${value}px`);
    eye.setAttribute('width', String(box.width));
    eye.setAttribute('height', String(box.height));
    feedback.style.top = `${bottom + 6}px`;
    stage.style.setProperty('--ref-cue-bottom', `${bottom + 46}px`);
  };
  return {
    root,
    dispose() {
      observer?.disconnect();
    },
    update(cue?: RefStatus) {
      const key = cue
        ? JSON.stringify([cue, root.closest('#stage')?.classList.contains('touch')])
        : '';
      if (key === last) return;
      last = key;
      root.hidden = !cue;
      eye.style.display = cue ? '' : 'none';
      if (!cue) return;
      if (!observer && typeof ResizeObserver !== 'undefined') {
        const stage = root.closest<HTMLElement>('#stage');
        if (stage) {
          observer = new ResizeObserver(layout);
          observer.observe(stage);
          stage.querySelectorAll('.wr-road, .hud-effort').forEach((bar) => observer!.observe(bar));
        }
      }
      layout();
      eye.dataset.state = cue.state;
      accessible.setAttribute(
        'aria-label',
        cue.state === 'WATCHING'
          ? 'Referee watching'
          : cue.state === 'APPROACHING'
            ? 'Referee approaching'
            : 'Referee not watching',
      );
      lid.setAttribute(
        'd',
        cue.state === 'WATCHING'
          ? 'M1 8Q12 -5 23 8Q12 21 1 8Z'
          : cue.state === 'APPROACHING'
            ? 'M1 8Q12 1 23 8Q12 15 1 8Z'
            : 'M1 6Q12 18 23 6',
      );
      pupil.setAttribute(
        'r',
        cue.state === 'WATCHING' ? '4' : cue.state === 'APPROACHING' ? '2' : '0',
      );
      line.textContent = cue.busted
        ? 'BUST · CENTER LINE'
        : cue.over
          ? "DON'T CROSS THE CENTER LINE"
          : '';
      line.hidden = !line.textContent;
      lesson.hidden = !cue.lesson;
      root.classList.toggle('wr-ref-bust', cue.busted);
    },
  };
}
