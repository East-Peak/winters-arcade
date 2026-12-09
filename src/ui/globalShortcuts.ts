import { overlayOpen } from './overlay';
import { listenForPause } from '../app/pageEvents';
import type { ScreenState } from '../app/screenFlow';

/** The production capture listeners, shared with their DOM integration test. */
export function listenForGlobalShortcuts(
  win: Window,
  state: () => ScreenState,
  pause: () => void,
  mute: () => void,
  wake: () => void,
  feedbackOpen: () => boolean,
): () => void {
  const blocked = () => feedbackOpen() || overlayOpen();
  const stopPause = listenForPause(win, state, pause, blocked);
  const onKey = (event: KeyboardEvent) => {
    if (blocked()) return;
    if (event.key.toLowerCase() === 'm') mute();
    else wake();
  };
  win.addEventListener('keydown', onKey, true);
  return () => {
    stopPause();
    win.removeEventListener('keydown', onKey, true);
  };
}
