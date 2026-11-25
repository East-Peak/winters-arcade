/** Climb card: a TV-style lower third that slides in, holds, and leaves. */
import { el } from '../dom';
import { flagSetter } from './cache';

export const CARD_MS = 3000;

export interface ClimbCard {
  readonly root: HTMLElement;
  show(): void;
  hide(): void;
}

export function createCard(): ClimbCard {
  const root = el(
    'div',
    'wr-card',
    el('div', 'wr-card-big', 'CANTELOW'),
    el('div', 'wr-card-sub', '5 MI · KOM'),
  );
  const shown = flagSetter(root, 'wr-show');
  let timer: ReturnType<typeof setTimeout> | undefined;
  const hide = (): void => {
    clearTimeout(timer);
    timer = undefined;
    shown(false);
  };
  return {
    root,
    show() {
      clearTimeout(timer);
      shown(true);
      timer = setTimeout(hide, CARD_MS);
    },
    hide,
  };
}
