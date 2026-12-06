import type { ErrorLog } from './errorLog';
import type { FrameSource } from './capture';
import type { SnapshotSource } from './snapshot';

/** What the page lends the form: its facts, its picture, its errors, and a way to say it is closed. */
export interface FeedbackContext {
  snapshot(): SnapshotSource;
  frame?: FrameSource;
  errors: ErrorLog;
  onClose(): void;
}

let isOpen = false;

/**
 * Opens the feedback form. This file is the only feedback code (besides the error log) in the first
 * page load: the form, its screenshot and send code and its styles arrive with the first press.
 */
export async function openFeedback(ctx: FeedbackContext): Promise<void> {
  if (isOpen) return;
  isOpen = true;
  const root = document.createElement('div');
  const done = (): void => {
    root.remove();
    isOpen = false;
    ctx.onClose();
  };
  try {
    const { mountFeedbackForm } = await import('./form');
    document.body.append(root);
    mountFeedbackForm(root, { ...ctx, onClose: done });
  } catch {
    // The form could not be fetched (offline): the page stays as it was.
    done();
  }
}
