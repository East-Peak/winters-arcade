import { isRaceScreen, type ScreenState } from './screenFlow';

export function consumesPause(state: ScreenState, event: KeyboardEvent): boolean {
  return isRaceScreen(state) && isPauseKey(event);
}

export function listenForPause(
  win: Window,
  state: () => ScreenState,
  toggle: () => void,
  blocked: () => boolean = () => false,
): () => void {
  const onKey = (event: KeyboardEvent): void => {
    if (blocked() || !consumesPause(state(), event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    toggle();
  };
  win.addEventListener('keydown', onKey, true);
  return () => win.removeEventListener('keydown', onKey, true);
}

/** Esc or P. A held key repeating, or a chord (Cmd-P prints), is not a pause. */
export function isPauseKey(event: KeyboardEvent): boolean {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return false;
  return event.key === 'Escape' || event.key.toLowerCase() === 'p';
}

/**
 * Calls `onLeave` when the player can no longer see or reach the game: the page is hidden
 * (another tab, the app switcher, the screen locking) or the window loses focus. Returns
 * the stop function.
 */
export function watchPageLeave(win: Window, doc: Document, onLeave: () => void): () => void {
  const onVisibility = (): void => {
    if (doc.visibilityState === 'hidden') onLeave();
  };
  doc.addEventListener('visibilitychange', onVisibility);
  win.addEventListener('blur', onLeave);
  return () => {
    doc.removeEventListener('visibilitychange', onVisibility);
    win.removeEventListener('blur', onLeave);
  };
}
