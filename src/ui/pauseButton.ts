import { el } from './dom';

export interface PauseButton {
  readonly root: HTMLButtonElement;
  setVisible(visible: boolean): void;
}

/** The touch screen's way to pause: two bars in a corner, no words (the glyph is the label). */
export function createPauseButton(onPress: () => void): PauseButton {
  const root = el('button', 'pause-btn', el('i'), el('i'));
  root.type = 'button';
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
