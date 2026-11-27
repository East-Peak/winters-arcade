import type { AudioPort } from '../audioPort';
import { COPY } from './copy';
import { el } from './dom';

export interface MuteButton {
  readonly root: HTMLButtonElement;
  /** What a click, or the pause menu's Sound, does. */
  toggle(): void;
  /** Told whenever the sound is toggled, by any route; returns the unsubscribe. */
  onChange(listener: () => void): () => void;
}

/** The sound toggle in the corner of the stage (the M key clicks it). */
export function createMuteButton(audio: Pick<AudioPort, 'muted' | 'setMuted'>): MuteButton {
  const root = el('button', 'plate mute');
  root.type = 'button';
  const paint = (): void => {
    root.textContent = audio.muted ? COPY.soundOff : COPY.soundOn;
    root.setAttribute('aria-pressed', String(audio.muted));
  };
  const listeners = new Set<() => void>();
  const toggle = (): void => {
    audio.setMuted(!audio.muted);
    paint();
    for (const listener of [...listeners]) listener();
  };
  root.addEventListener('click', () => {
    toggle();
    // Don't leave focus on the toggle: a focused button would swallow the steering keys.
    root.blur();
  });
  paint();
  return {
    root,
    toggle,
    onChange(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
