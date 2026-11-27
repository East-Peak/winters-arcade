import { COPY } from './copy';
import { el } from './dom';

export interface PauseButton {
  readonly root: HTMLButtonElement;
  setVisible(visible: boolean): void;
}

/** The touch screen's way to pause: two bars in a corner, named for screen readers only. */
export function createPauseButton(onPress: () => void): PauseButton {
  const root = el('button', 'plate pause-btn', el('i'), el('i'));
  root.type = 'button';
  root.setAttribute('aria-label', COPY.pause);
  root.hidden = true;
  root.addEventListener('click', () => {
    // Don't leave focus here: a focused button would swallow the next Space.
    root.blur();
    onPress();
  });
  return {
    root,
    setVisible(visible) {
      root.hidden = !visible;
    },
  };
}
