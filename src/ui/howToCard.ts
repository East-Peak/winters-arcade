import type { CourseId } from '../track';
import { COPY } from './copy';
import { el } from './dom';
import { keyboardControls, touchControls } from './howToControls';
import { raceCraft } from './howToIllustrations';
import './howToCard.css';

export const howToOpen = (): boolean =>
  document.querySelector('dialog.season-help-panel[open]') !== null;

export function createHowToCard(touch: boolean, extras: readonly HTMLElement[]) {
  const trigger = el('button', 'season-help', COPY.howToPlay);
  trigger.type = 'button';
  trigger.setAttribute('aria-haspopup', 'dialog');
  const heading = el('h2', '', COPY.howToPlay);
  heading.id = 'howto-heading';
  heading.tabIndex = -1;
  const close = el('button', 'howto-close', COPY.howToCard.close);
  close.type = 'button';
  const controls = el('section', 'howto-controls', el('h3', '', COPY.howToCard.controls));
  const columns = el('div', 'howto-columns', controls);
  const body = el('div', 'howto-body', columns, ...extras);
  const probe = el('i', 'howto-safe-area');
  const dialog = el(
    'dialog',
    'season-help-panel',
    el('header', 'howto-header', heading, close),
    body,
    probe,
  );
  dialog.setAttribute('aria-labelledby', heading.id);
  let course: CourseId | undefined;
  const paint = () => {
    const style = getComputedStyle(probe);
    const insets = {
      top: parseFloat(style.paddingTop) || 0,
      right: parseFloat(style.paddingRight) || 0,
      bottom: parseFloat(style.paddingBottom) || 0,
      left: parseFloat(style.paddingLeft) || 0,
    };
    controls.replaceChildren(
      el('h3', '', COPY.howToCard.controls),
      touch ? touchControls(insets) : keyboardControls(),
    );
    columns.querySelector('.howto-craft')?.remove();
    columns.append(raceCraft(course));
  };
  const dismiss = () => dialog.close();
  trigger.addEventListener('click', () => {
    paint();
    dialog.showModal();
    heading.focus({ preventScroll: true });
    window.addEventListener('resize', paint);
  });
  close.addEventListener('click', dismiss);
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    dismiss();
  });
  dialog.addEventListener('close', () => {
    window.removeEventListener('resize', paint);
    if (trigger.isConnected) trigger.focus({ preventScroll: true });
  });
  // Keep the native key defaults (Tab, Space on Close, Escape) while isolating game input.
  dialog.addEventListener('keydown', (event) => event.stopPropagation());
  dialog.addEventListener('keyup', (event) => event.stopPropagation());
  let pressedBackdrop = false;
  const outside = (event: MouseEvent) => {
    const box = dialog.getBoundingClientRect();
    return (
      event.target === dialog &&
      (event.clientX < box.left ||
        event.clientX > box.right ||
        event.clientY < box.top ||
        event.clientY > box.bottom)
    );
  };
  dialog.addEventListener('pointerdown', (event) => {
    pressedBackdrop = outside(event);
  });
  dialog.addEventListener('pointercancel', () => {
    pressedBackdrop = false;
  });
  dialog.addEventListener('click', (event) => {
    if (pressedBackdrop && outside(event)) dismiss();
    pressedBackdrop = false;
  });
  return {
    trigger,
    dialog,
    update(next: CourseId | undefined) {
      course = next;
      paint();
    },
    dispose() {
      window.removeEventListener('resize', paint);
      if (dialog.open) dialog.close();
    },
  };
}
