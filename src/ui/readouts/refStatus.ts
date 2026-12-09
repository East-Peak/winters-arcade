import type { RefCue } from '../../game/refGamble';
import { el } from '../dom';
import { svg } from './svg';

export interface RefStatus extends RefCue {
  readonly over: boolean;
  readonly busted: boolean;
  readonly lesson: boolean;
}

/** Separate from radar labels: remains visible when the compact rail hides its chips. */
export function createRefStatus() {
  const eye = svg('svg', { viewBox: '0 0 24 16', width: 18, height: 12, 'aria-hidden': 'true' });
  eye.append(
    svg('path', {
      d: 'M1 8Q12 -5 23 8Q12 21 1 8Z',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 2,
    }),
    svg('circle', { cx: 12, cy: 8, r: 3, fill: 'currentColor' }),
  );
  const state = el('b');
  const heading = el('div', '', state);
  heading.prepend(eye);
  const motion = el('div');
  const line = el('div', 'wr-ref-line');
  const root = el('div', 'plate wr-ref-status', heading, motion, line);
  root.hidden = true;
  let last = '';
  return {
    root,
    update(cue?: RefStatus) {
      const key = cue ? JSON.stringify(cue) : '';
      if (key === last) return;
      last = key;
      root.hidden = !cue;
      if (!cue) return;
      root.dataset.state = cue.state;
      root.dataset.over = String(cue.over);
      state.textContent = cue.state;
      motion.textContent = `${cue.direction} · ${cue.motion}`;
      line.textContent = cue.busted
        ? 'BUST · YELLOW LINE'
        : cue.over
          ? 'OVER THE LINE'
          : cue.lesson
            ? 'FREE LESSON'
            : 'YELLOW LINE';
      root.classList.toggle('wr-ref-bust', cue.busted);
    },
  };
}
