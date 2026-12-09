/** Climb card: a TV-style lower third that slides in, holds, and leaves. */
import type { CourseLabels } from '../../track/course';
import { el } from '../dom';
import { createTimers } from '../timers';
import { flagSetter } from './cache';

export const CARD_MS = 3000;

export interface ClimbCard {
  readonly root: HTMLElement;
  show(): void;
  hide(): void;
  /** The pause menu is up: the hold stops running down. */
  pause(): void;
  resume(): void;
}

export function createCard(labels: CourseLabels['card']): ClimbCard {
  const root = el(
    'div',
    'plate wr-card',
    el('div', 'wr-card-big', labels.name),
    el('div', 'wr-card-sub', labels.facts),
  );
  if (labels.dedication) {
    root.classList.add('wr-card-with-dedication');
    root.append(el('div', 'wr-card-dedication', labels.dedication));
  }
  const shown = flagSetter(root, 'wr-show');
  const timers = createTimers();
  const hide = (): void => {
    timers.clear();
    shown(false);
  };
  return {
    root,
    show() {
      timers.clear();
      shown(true);
      timers.after(hide, CARD_MS);
    },
    hide,
    pause: timers.pause,
    resume: timers.resume,
  };
}
