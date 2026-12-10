import type { RefCue } from '../../game/refGamble';
import { el } from '../dom';
import { refLayout } from './refLayout';
import { svg } from './svg';

export interface RefStatus extends RefCue {
  readonly boxedIn?: boolean;
  readonly over: boolean;
  readonly busted: boolean;
  readonly lesson: boolean;
}

/** Separate from radar labels: remains visible when the compact rail hides its chips. */
export function createRefStatus() {
  const eye = svg('svg', { viewBox: '0 0 24 16', width: 40, height: 28, 'aria-hidden': 'true' });
  const lid = svg('path', { fill: 'none', stroke: 'currentColor', 'stroke-width': 2 });
  const pupil = svg('circle', { cx: 12, cy: 8, r: 3, fill: 'currentColor' });
  eye.append(lid, pupil);
  const state = el('b');
  const heading = el('div', 'wr-ref-heading', state);
  heading.prepend(eye);
  const motion = el('div', 'wr-ref-motion');
  const lesson = el('small', 'wr-ref-lesson', 'FREE LESSON');
  const line = el('div', 'wr-ref-line');
  const boxed = el('b', 'wr-ref-boxed', 'BOXED IN');
  boxed.hidden = true;
  const root = el('div', 'plate wr-ref-status', heading, motion, lesson, line, boxed);
  root.hidden = true;
  let last = '';
  let observer: ResizeObserver | undefined;
  const layout = () => {
    const stage = root.closest<HTMLElement>('#stage');
    if (!stage) return;
    const bounds = stage.getBoundingClientRect();
    const compact = stage.classList.contains('touch');
    const bar = stage.querySelector(compact ? '.wr-road' : '.hud-effort');
    if (!bar) return;
    const box = refLayout(
      bounds.width,
      compact,
      bar.getBoundingClientRect().bottom - bounds.top,
      !boxed.hidden,
    );
    stage.style.setProperty('--ref-cue-bottom', `${box.top + box.height}px`);
    for (const [key, value] of Object.entries(box)) root.style.setProperty(key, `${value}px`);
  };
  const watchLayout = () => {
    if (observer || typeof ResizeObserver === 'undefined') return;
    const stage = root.closest<HTMLElement>('#stage');
    if (!stage) return;
    observer = new ResizeObserver(layout);
    observer.observe(stage);
    stage.querySelectorAll('.wr-road, .hud-effort').forEach((bar) => observer!.observe(bar));
    layout();
  };
  return {
    root,
    dispose() {
      observer?.disconnect();
    },
    update(cue?: RefStatus) {
      const key = cue ? JSON.stringify(cue) : '';
      if (key === last) return;
      last = key;
      root.hidden = !cue;
      if (!cue) return;
      boxed.hidden = !cue.boxedIn;
      root.classList.toggle('wr-is-boxed', !!cue.boxedIn);
      watchLayout();
      layout();
      const changed = root.dataset.state !== cue.state;
      if (changed) {
        root.dataset.pulse = root.dataset.pulse === 'a' ? 'b' : 'a';
        lid.setAttribute(
          'd',
          cue.state === 'WATCHING'
            ? 'M1 8Q12 -5 23 8Q12 21 1 8Z'
            : cue.state === 'APPROACHING'
              ? 'M1 8Q12 1 23 8Q12 15 1 8Z'
              : 'M1 6Q12 18 23 6M3 15L21 1',
        );
        pupil.style.display = cue.state === 'CLEAR' ? 'none' : '';
        pupil.setAttribute('r', cue.state === 'WATCHING' ? '4' : '2');
      }
      root.dataset.state = cue.state;
      root.dataset.over = String(cue.over);
      state.textContent = cue.state;
      motion.textContent = `${cue.direction === 'AHEAD' ? '↑' : '↓'} ${cue.direction} · ${cue.motion}`;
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
