import { UI_TARGETS } from './keyboard';

/**
 * Enter answers the ref while the bubble can be argued with: a second key beside Space, which is
 * the one the button names. It is not an input source and never reaches the race: the boost stays
 * on Space and nothing else (see keyboard.ts). `argue` says whether there was anything to argue;
 * only then is the key taken. Returns the way to stop listening.
 */
export function listenForArgueKey(target: Window, argue: () => boolean): () => void {
  const onKeyDown = (ev: KeyboardEvent) => {
    if (ev.key !== 'Enter' || ev.repeat) return;
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    // Enter on a button or a link presses it: the bubble's own button argues that way too.
    if (ev.target instanceof Element && ev.target.closest(UI_TARGETS)) return;
    if (argue()) ev.preventDefault();
  };
  target.addEventListener('keydown', onKeyDown);
  return () => target.removeEventListener('keydown', onKeyDown);
}
