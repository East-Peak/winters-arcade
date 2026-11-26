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
