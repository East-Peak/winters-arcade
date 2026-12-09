import { dismissOutside } from '../ui/overlay';
import { el } from '../ui/dom';
import { captureFrame, type FrameSource } from './capture';
import './feedback.css';
import type { FeedbackContext } from './open';
import { LIMITS, newReportId, type Report } from './report';
import { sendReport, type SendResult } from './send';
import { buildSnapshot } from './snapshot';

export const WORDS = {
  title: 'Feedback',
  message: 'What should we improve?',
  contact: 'Email for a reply (optional)',
  screenshot: 'Include game screenshot',
  notice:
    "Your message, game details and any screenshot go privately to the developer to improve the game. AI tools may help review them. Please don't include personal information.",
  send: 'Send',
  cancel: 'Cancel',
  close: 'Close',
  sending: 'Sending…',
  thanks: 'Thanks. Your feedback was sent.',
  failed: "That didn't send. Your text is still here.",
  off: 'Feedback is unavailable right now. Your text is still here.',
  retry: 'Try again',
  copy: 'Copy my text',
} as const;

/** The short privacy note, in a new tab so the player's half-written text stays put. */
function privacyLink(): HTMLAnchorElement {
  return Object.assign(el('a', '', 'Privacy'), {
    href: '/privacy.html',
    target: '_blank',
    rel: 'noopener',
  });
}

export interface FormDeps {
  send?: typeof sendReport;
  now?: () => number;
  /** Waits this many ms (injected so a test need not). */
  wait?: (ms: number) => Promise<void>;
  copy?: (text: string) => Promise<void>;
  capture?: (frame: FrameSource) => string | null;
}

const TABBABLE = 'a[href], button, input, textarea, select, [tabindex]';

type Phase = 'editing' | 'sending' | 'failed' | 'off' | 'done';

const copyToClipboard = (text: string): Promise<void> =>
  navigator.clipboard
    ? navigator.clipboard.writeText(text)
    : Promise.reject(new Error('no clipboard'));

/**
 * The feedback form, over whatever screen is up. It takes its picture and its snapshot first, then
 * adds itself to the page; it keeps the player's words through any failure; and it stops every key
 * at its own edge, so typing never reaches the game (Space, P, Escape and the arrows mean things
 * out there).
 */
export function mountFeedbackForm(
  root: HTMLElement,
  ctx: FeedbackContext,
  deps: FormDeps = {},
): { close(): void } {
  const send = deps.send ?? sendReport;
  const now = deps.now ?? (() => performance.now());
  const wait =
    deps.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const copy = deps.copy ?? copyToClipboard;
  const capture = deps.capture ?? captureFrame;

  // Before the form is on the page: what the player was looking at.
  const image = ctx.frame ? capture(ctx.frame) : null;
  const snapshot = buildSnapshot(ctx.snapshot());
  const openedAt = now();
  const before =
    ctx.opener ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);

  const message = el('textarea', 'fb-input fb-message');
  message.maxLength = 4000;
  message.rows = 5;
  message.id = 'fb-message';
  const contact = el('input', 'fb-input');
  contact.type = 'email';
  contact.maxLength = 254;
  contact.autocomplete = 'email';
  contact.id = 'fb-contact';
  const trap = el('input');
  trap.type = 'text';
  trap.name = 'website';
  trap.tabIndex = -1;
  trap.autocomplete = 'off';
  const shot = el('input');
  shot.type = 'checkbox';
  shot.checked = true;
  const status = el('p', 'fb-status');
  status.setAttribute('role', 'status');

  const field = (label: string, control: HTMLElement): HTMLElement => {
    const text = el('label', 'fb-label', label);
    text.htmlFor = control.id;
    return el('div', 'fb-field', text, control);
  };
  const action = (label: string, ghost: boolean, onClick: () => void): HTMLButtonElement => {
    const node = el('button', ghost ? 'btn ghost' : 'btn', label);
    node.type = 'button';
    node.addEventListener('click', onClick);
    return node;
  };

  const sendButton = el('button', 'btn', WORDS.send);
  sendButton.type = 'submit';
  const actions = el('div', 'row fb-actions');
  const fields = el(
    'div',
    'fb-fields',
    field(WORDS.message, message),
    field(WORDS.contact, contact),
    ...(image
      ? [
          el(
            'label',
            'fb-check',
            shot,
            el('span', '', WORDS.screenshot),
            Object.assign(el('img', 'fb-shot'), { src: image, alt: '' }),
          ),
        ]
      : []),
    el('p', 'fine', WORDS.notice, ' ', privacyLink()),
    el('div', 'fb-trap', trap),
  );
  fields.querySelector('.fb-trap')?.setAttribute('aria-hidden', 'true');

  const form = el(
    'form',
    'card feedback-card',
    el('h2', 'fb-title', WORDS.title),
    fields,
    status,
    actions,
  );
  form.noValidate = true;
  const screen = el('section', 'screen feedback', form);
  screen.setAttribute('role', 'dialog');
  screen.setAttribute('aria-modal', 'true');
  screen.setAttribute('aria-label', WORDS.title);

  let phase: Phase = 'editing';
  let closed = false;

  const text = (): string => message.value.trim();
  const paint = (): void => {
    const locked = phase === 'sending' || phase === 'done';
    message.disabled = contact.disabled = shot.disabled = locked;
    fields.hidden = phase === 'done';
    status.textContent =
      phase === 'sending'
        ? WORDS.sending
        : phase === 'failed'
          ? WORDS.failed
          : phase === 'off'
            ? WORDS.off
            : phase === 'done'
              ? WORDS.thanks
              : '';
    sendButton.disabled = text() === '' || locked;
    const buttons: HTMLButtonElement[] = [];
    if (phase === 'editing' || phase === 'sending') buttons.push(sendButton);
    if (phase === 'failed') {
      buttons.push(action(WORDS.retry, false, () => void submit()));
    }
    if (phase === 'failed' || phase === 'off') {
      buttons.push(action(WORDS.copy, true, () => void copy(text()).catch(() => undefined)));
    }
    const closer = action(phase === 'done' ? WORDS.close : WORDS.cancel, true, close);
    closer.classList.add('fb-close');
    buttons.push(closer);
    actions.replaceChildren(...buttons);
  };

  /** The report as the form stands now, with an id of its own. */
  const buildReport = (): Report => {
    const made: Report = {
      id: newReportId(),
      message: text(),
      snapshot,
      errors: ctx.errors.list(),
      openMs: now() - openedAt,
      website: trap.value,
    };
    const reply = contact.value.trim();
    if (reply) made.contact = reply;
    if (image && shot.checked) made.image = image;
    return made;
  };

  /** The report that did not get through: Try again sends exactly this, until the player edits. */
  let unsent: Report | null = null;

  async function submit(): Promise<void> {
    if (text() === '' || phase === 'sending' || phase === 'done') return;
    phase = 'sending';
    paint();
    // The server quietly drops a report from a form open under the minimum: never send one early.
    const early = LIMITS.minOpenMs - (now() - openedAt);
    if (early > 0) await wait(early);
    if (closed) return;
    const report = unsent ?? buildReport();
    unsent = report;
    let result: SendResult;
    try {
      result = await send(report);
    } catch {
      result = { ok: false, reason: 'network' };
    }
    if (closed) return;
    if (result.ok) unsent = null;
    phase = result.ok ? 'done' : result.reason === 'off' ? 'off' : 'failed';
    paint();
    // Keyboard and screen reader users follow the focus: to Close when it is over, else to their words.
    if (phase === 'done') actions.querySelector<HTMLElement>('.fb-close')?.focus();
    else message.focus({ preventScroll: true });
  }

  function close(): void {
    if (closed) return;
    closed = true;
    screen.remove();
    ctx.onClose();
    if (before?.isConnected) before.focus({ preventScroll: true });
  }

  dismissOutside(
    screen,
    close,
    () => message.value === '' && contact.value === '' && phase !== 'sending',
  );

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void submit();
  });
  message.addEventListener('input', paint);
  // An edit makes the next send a new report.
  const edited = (): void => void (unsent = null);
  for (const control of [message, contact]) control.addEventListener('input', edited);
  shot.addEventListener('change', edited);
  // Typing is the form's: nothing it hears goes on to the game's keys, the pause key or the title's.
  for (const type of ['keydown', 'keyup', 'keypress'] as const) {
    screen.addEventListener(type, (event) => {
      event.stopPropagation();
      if (type !== 'keydown') return;
      const key = event as KeyboardEvent;
      if (key.key === 'Escape') {
        event.preventDefault();
        close();
      } else if (key.key === 'Tab') keepTabInside(key);
    });
  }

  /** Tab and Shift+Tab go round the form's own controls and never out to the page behind it. */
  function keepTabInside(event: KeyboardEvent): void {
    const stops = [...screen.querySelectorAll<HTMLElement>(TABBABLE)].filter(
      (node) => !node.hasAttribute('disabled') && node.tabIndex >= 0 && !node.closest('[hidden]'),
    );
    const first = stops[0];
    const last = stops[stops.length - 1];
    if (!first || !last) return event.preventDefault();
    const at = document.activeElement;
    if (event.shiftKey && (at === first || !screen.contains(at))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (at === last || !screen.contains(at))) {
      event.preventDefault();
      first.focus();
    }
  }

  paint();
  root.append(screen);
  message.focus({ preventScroll: true });
  return { close };
}
