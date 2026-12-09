import { feedbackOpen } from '../feedback/open';
/** Modal cards own keyboard input, including the window's capture listeners. */
export const overlayOpen = (): boolean =>
  feedbackOpen() ||
  document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]') !== null;

/** A drag out of a card, a canceled pointer, or a synthetic click is not dismissal. */
export function dismissOutside(layer: HTMLElement, close: () => void, allowed = () => true): void {
  let pressed = false;
  let released = false;
  let pointer: number | undefined;
  layer.addEventListener('pointerdown', (event) => {
    pressed = event.target === layer;
    released = false;
    pointer = event.pointerId;
  });
  layer.addEventListener('pointerup', (event) => {
    released = pressed && event.target === layer && event.pointerId === pointer;
    pressed = false;
  });
  layer.addEventListener('pointercancel', () => {
    released = false;
    pressed = false;
  });
  layer.addEventListener('click', (event) => {
    const dismiss = released && event.target === layer && allowed();
    pressed = false;
    released = false;
    if (dismiss) close();
  });
}
