import type { ErrorLog } from './errorLog';
import type { FrameSource } from './capture';
import type { SnapshotSource } from './snapshot';

/** What the page lends the form: its facts, its picture, its errors, and a way to say it is closed. */
export interface FeedbackContext {
  /** Captured before loading the form, so focus cannot drift during the import. */
  opener?: HTMLElement | null;
  snapshot(): SnapshotSource;
  frame?: FrameSource;
  errors: ErrorLog;
  onClose(): void;
}

let isOpen = false;

/** Is the form open (or on its way)? The page's own key handlers stand aside while it is. */
export function feedbackOpen(): boolean {
  return isOpen;
}

/** Makes every other part of the page inert; the returned function undoes exactly what this did. */
function inertBeside(keep: Element): () => void {
  const changed = [...document.body.children].filter(
    (node) => node !== keep && !node.hasAttribute('inert'),
  );
  for (const node of changed) node.setAttribute('inert', '');
  return () => {
    for (const node of changed) node.removeAttribute('inert');
  };
}

/**
 * Opens the feedback form. This file is the only feedback code (besides the error log) in the first
 * page load: the form, its screenshot and send code and its styles arrive with the first press.
 * While the form is open the rest of the page is inert: no focus, no taps, no game keys behind it.
 */
export async function openFeedback(ctx: FeedbackContext): Promise<void> {
  if (isOpen) return;
  isOpen = true;
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const root = document.createElement('div');
  let restore = (): void => undefined;
  const done = (): void => {
    restore();
    root.remove();
    isOpen = false;
    ctx.onClose();
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  };
  try {
    const { mountFeedbackForm } = await import('./form');
    document.body.append(root);
    mountFeedbackForm(root, { ...ctx, opener, onClose: done });
    restore = inertBeside(root);
  } catch {
    // The form could not be fetched (offline): the page stays as it was.
    done();
  }
}
