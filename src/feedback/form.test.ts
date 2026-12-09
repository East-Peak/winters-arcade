// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FrameSource } from './capture';
import { mountFeedbackForm } from './form';
import type { FeedbackContext } from './open';
import { createErrorLog } from './errorLog';
import type { Report } from './report';
import type { SendResult } from './send';

const SHOT = 'data:image/jpeg;base64,QUJD';
const frame = {} as FrameSource;

function setup(opts: { results?: SendResult[]; shot?: string | null; withFrame?: boolean } = {}) {
  const results = [...(opts.results ?? [{ ok: true } as SendResult])];
  const sent: Report[] = [];
  const send = vi.fn(async (report: Report): Promise<SendResult> => {
    sent.push(report);
    return results.shift() ?? { ok: true };
  });
  const copy = vi.fn(async () => undefined);
  let clock = 1000;
  const waits: number[] = [];
  let hook: ((ms: number) => Promise<void>) | null = null;
  const wait = async (ms: number): Promise<void> => {
    if (hook) return hook(ms);
    waits.push(ms);
    clock += ms;
  };
  const onClose = vi.fn();
  const errors = createErrorLog();
  errors.record(new Error('earlier trouble'));
  const ctx: FeedbackContext = {
    snapshot: () => ({
      build: 'b1',
      screen: 'pause',
      userAgent: 'who knows',
      viewport: [800, 600],
      dpr: 1,
      input: 'keys',
    }),
    ...(opts.withFrame === false ? {} : { frame }),
    errors,
    onClose,
  };
  const root = document.createElement('div');
  document.body.append(root);
  const form = mountFeedbackForm(root, ctx, {
    send,
    copy,
    now: () => clock,
    wait,
    capture: () => (opts.shot === undefined ? SHOT : opts.shot),
  });
  const q = <T extends HTMLElement>(selector: string): T => root.querySelector<T>(selector)!;
  const button = (label: string): HTMLButtonElement | undefined =>
    [...root.querySelectorAll('button')].find((b) => b.textContent === label);
  const type = (text: string): void => {
    const box = q<HTMLTextAreaElement>('textarea');
    box.value = text;
    box.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const submit = async (): Promise<void> => {
    clock += 5000;
    button('Send')?.click();
    await vi.waitFor(() => expect(send).toHaveBeenCalled());
    await Promise.resolve();
    await Promise.resolve();
  };
  return {
    root,
    form,
    send,
    sent,
    copy,
    onClose,
    errors,
    waits,
    button,
    type,
    q,
    submit,
    tick: (ms: number) => (clock += ms),
    waitHook: (fn: (ms: number) => Promise<void>) => void (hook = fn),
  };
}

beforeEach(() => document.body.replaceChildren());
afterEach(() => document.body.replaceChildren());

describe('the feedback form', () => {
  it('uses the agreed words', () => {
    const t = setup();
    expect(t.q('h2').textContent).toBe('Feedback');
    const text = t.root.textContent ?? '';
    expect(text).toContain('What should we improve?');
    expect(text).toContain('Email for a reply (optional)');
    expect(text).toContain('Include game screenshot');
    expect(text).toContain(
      "Your message, game details and any screenshot go privately to the developer to improve the game. AI tools may help review them. Please don't include personal information.",
    );
    expect(t.button('Send')).toBeDefined();
    expect(t.button('Cancel')).toBeDefined();
  });

  it('keeps Send disabled until the message has a non-space character', () => {
    const t = setup();
    expect(t.button('Send')?.disabled).toBe(true);
    t.type('   \n ');
    expect(t.button('Send')?.disabled).toBe(true);
    t.type(' hi ');
    expect(t.button('Send')?.disabled).toBe(false);
  });

  it('sends once with the trimmed message, the snapshot, the open time and an empty trap', async () => {
    const t = setup();
    t.type('  The hill is too steep.  ');
    await t.submit();
    expect(t.send).toHaveBeenCalledOnce();
    const report = t.sent[0]!;
    expect(report.message).toBe('The hill is too steep.');
    expect(report.snapshot.v).toBe(1);
    expect(report.snapshot.screen).toBe('pause');
    expect(report.openMs).toBe(5000);
    expect(report.website).toBe('');
    expect(report.errors).toEqual(['Error: earlier trouble']);
    expect(report.image).toBe(SHOT);
    expect(report.id).toMatch(/^[a-z2-9]{8}$/);
  });

  it('sends the contact when given and leaves it out when blank', async () => {
    const t = setup();
    t.type('hello');
    t.q<HTMLInputElement>('input[type=email]').value = ' me@example.com ';
    await t.submit();
    expect(t.sent[0]?.contact).toBe('me@example.com');
    const u = setup();
    u.type('hello');
    await u.submit();
    expect('contact' in u.sent[0]!).toBe(false);
  });

  it('sends no image when the box is unchecked', async () => {
    const t = setup();
    t.type('hello');
    const box = t.q<HTMLInputElement>('input[type=checkbox]');
    expect(box.checked).toBe(true);
    box.checked = false;
    await t.submit();
    expect('image' in t.sent[0]!).toBe(false);
  });

  it('has no checkbox and no image when nothing was captured', async () => {
    for (const t of [setup({ shot: null }), setup({ withFrame: false })]) {
      expect(t.root.querySelector('input[type=checkbox]')).toBeNull();
      expect(t.root.textContent).not.toContain('Include game screenshot');
      t.type('hello');
      await t.submit();
      expect('image' in t.sent[0]!).toBe(false);
    }
  });

  it('has a hidden trap field a person never meets', () => {
    const trap = setup().q<HTMLInputElement>('input[name=website]');
    expect(trap.tabIndex).toBe(-1);
    expect(trap.autocomplete).toBe('off');
    expect(trap.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it('shows the thanks line and removes Send after success', async () => {
    const t = setup();
    t.type('hello');
    await t.submit();
    await vi.waitFor(() => expect(t.root.textContent).toContain('Thanks. Your feedback was sent.'));
    expect(t.button('Send')).toBeUndefined();
  });

  it('says Sending… while it waits and shows no thanks before the answer', async () => {
    let finish: (r: SendResult) => void = () => undefined;
    const t = setup();
    t.send.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    t.type('hello');
    t.tick(5000);
    t.button('Send')?.click();
    await vi.waitFor(() => expect(t.root.textContent).toContain('Sending…'));
    expect(t.root.textContent).not.toContain('Thanks');
    finish({ ok: true });
    await vi.waitFor(() => expect(t.root.textContent).toContain('Thanks'));
  });

  it('keeps the text on a network failure, and Try again sends the same report id', async () => {
    const t = setup({ results: [{ ok: false, reason: 'network' }, { ok: true }] });
    t.type('hello there');
    await t.submit();
    await vi.waitFor(() =>
      expect(t.root.textContent).toContain("That didn't send. Your text is still here."),
    );
    expect(t.root.textContent).not.toContain('Thanks');
    expect(t.q<HTMLTextAreaElement>('textarea').value).toBe('hello there');
    t.button('Try again')?.click();
    await vi.waitFor(() => expect(t.send).toHaveBeenCalledTimes(2));
    expect(t.sent[1]?.id).toBe(t.sent[0]?.id);
    await vi.waitFor(() => expect(t.root.textContent).toContain('Thanks'));
  });

  it('says feedback is unavailable when the server is off, keeping the text', async () => {
    const t = setup({ results: [{ ok: false, reason: 'off' }] });
    t.type('hello');
    await t.submit();
    await vi.waitFor(() =>
      expect(t.root.textContent).toContain(
        'Feedback is unavailable right now. Your text is still here.',
      ),
    );
    expect(t.q<HTMLTextAreaElement>('textarea').value).toBe('hello');
    expect(t.button('Copy my text')).toBeDefined();
    expect(t.button('Try again')).toBeUndefined();
  });

  it('passes the message to the copy function on Copy my text', async () => {
    const t = setup({ results: [{ ok: false, reason: 'network' }] });
    t.type(' keep this ');
    await t.submit();
    await vi.waitFor(() => expect(t.button('Copy my text')).toBeDefined());
    t.button('Copy my text')?.click();
    expect(t.copy).toHaveBeenCalledWith('keep this');
  });

  it('stops key events at the form so no game key reaches the window', () => {
    const t = setup();
    const heard = vi.fn();
    window.addEventListener('keydown', heard);
    window.addEventListener('keyup', heard);
    const box = t.q<HTMLTextAreaElement>('textarea');
    for (const key of ['Shift', 'ArrowLeft', ' ', 'p', 'Enter']) {
      box.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      box.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
    }
    window.removeEventListener('keydown', heard);
    window.removeEventListener('keyup', heard);
    expect(heard).not.toHaveBeenCalled();
  });

  it('closes on Escape, once, and Cancel does the same', () => {
    const t = setup();
    t.q('textarea').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(t.onClose).toHaveBeenCalledOnce();
    expect(t.root.querySelector('.feedback')).toBeNull();
    t.form.close();
    expect(t.onClose).toHaveBeenCalledOnce();
    const u = setup();
    u.button('Cancel')?.click();
    expect(u.onClose).toHaveBeenCalledOnce();
  });

  it('returns focus to what had it before opening', () => {
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    const t = setup();
    expect(document.activeElement).toBe(t.q('textarea'));
    t.form.close();
    expect(document.activeElement).toBe(opener);
  });
});

describe('retrying and editing', () => {
  it('resends the identical report on Try again, even if an error was recorded in between', async () => {
    const t = setup({ results: [{ ok: false, reason: 'network' }, { ok: true }] });
    t.type('hello');
    await t.submit();
    await vi.waitFor(() => expect(t.button('Try again')).toBeDefined());
    t.errors.record(new Error('a newer problem'));
    t.tick(3000);
    t.button('Try again')?.click();
    await vi.waitFor(() => expect(t.send).toHaveBeenCalledTimes(2));
    expect(t.sent[1]).toEqual(t.sent[0]);
    expect(t.sent[1]?.errors).toEqual(['Error: earlier trouble']);
  });

  it.each([
    ['the message', (t: ReturnType<typeof setup>) => t.type('hello, changed')],
    [
      'the contact',
      (t: ReturnType<typeof setup>) => {
        const box = t.q<HTMLInputElement>('input[type=email]');
        box.value = 'me@example.com';
        box.dispatchEvent(new Event('input', { bubbles: true }));
      },
    ],
    [
      'the screenshot box',
      (t: ReturnType<typeof setup>) => {
        const box = t.q<HTMLInputElement>('input[type=checkbox]');
        box.checked = false;
        box.dispatchEvent(new Event('change', { bubbles: true }));
      },
    ],
  ])('sends a new report with a new id after an edit of %s', async (_name, edit) => {
    const t = setup({ results: [{ ok: false, reason: 'network' }, { ok: true }] });
    t.type('hello');
    await t.submit();
    await vi.waitFor(() => expect(t.button('Try again')).toBeDefined());
    edit(t);
    t.button('Try again')?.click();
    await vi.waitFor(() => expect(t.send).toHaveBeenCalledTimes(2));
    expect(t.sent[1]?.id).not.toBe(t.sent[0]?.id);
    expect(t.sent[1]?.id).toMatch(/^[a-z2-9]{8}$/);
  });
});

describe('a send that is too early', () => {
  it('waits out the rest of the minimum open time, saying Sending…, then sends', async () => {
    const t = setup();
    let release: () => void = () => undefined;
    t.waits.length = 0;
    t.type('hello');
    t.tick(500);
    // Hold the wait open to see the form while it waits.
    const gate = new Promise<void>((resolve) => (release = resolve));
    t.waitHook(async (ms) => {
      t.waits.push(ms);
      await gate;
      t.tick(ms);
    });
    t.button('Send')?.click();
    await vi.waitFor(() => expect(t.waits).toEqual([1500]));
    expect(t.root.textContent).toContain('Sending…');
    expect(t.send).not.toHaveBeenCalled();
    release();
    await vi.waitFor(() => expect(t.send).toHaveBeenCalledOnce());
    expect(t.sent[0]?.openMs).toBeGreaterThanOrEqual(2000);
  });

  it('does not wait when the form has been open long enough', async () => {
    const t = setup();
    t.type('hello');
    await t.submit();
    expect(t.waits).toEqual([]);
  });

  it('waits for Enter in the contact box too', async () => {
    const t = setup();
    t.type('hello');
    t.q<HTMLFormElement>('form').dispatchEvent(new Event('submit', { cancelable: true }));
    await vi.waitFor(() => expect(t.send).toHaveBeenCalledOnce());
    expect(t.waits).toEqual([2000]);
  });
});

describe('keyboard and focus', () => {
  const tab = (target: Element, shiftKey = false): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey,
      bubbles: true,
      cancelable: true,
    });
    target.dispatchEvent(event);
    return event;
  };

  it('wraps Tab from the last control to the first', () => {
    const t = setup();
    t.type('hello');
    const last = t.button('Cancel')!;
    last.focus();
    const event = tab(last);
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(t.q('textarea'));
  });

  it('wraps Shift+Tab from the first control to the last', () => {
    const t = setup();
    t.type('hello');
    const first = t.q('textarea');
    first.focus();
    const event = tab(first, true);
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(t.button('Cancel'));
  });

  it('leaves Tab alone in the middle of the form', () => {
    const t = setup();
    t.type('hello');
    const mid = t.q('input[type=email]');
    mid.focus();
    expect(tab(mid).defaultPrevented).toBe(false);
  });

  it('puts focus back in the text box after a failure', async () => {
    const t = setup({ results: [{ ok: false, reason: 'network' }] });
    t.type('hello');
    await t.submit();
    await vi.waitFor(() => expect(t.button('Try again')).toBeDefined());
    expect(document.activeElement).toBe(t.q('textarea'));
  });

  it('puts focus on Close after success', async () => {
    const t = setup();
    t.type('hello');
    await t.submit();
    await vi.waitFor(() => expect(t.button('Close')).toBeDefined());
    expect(document.activeElement).toBe(t.button('Close'));
  });
});

describe('the privacy link', () => {
  it('sits in the notice and opens the privacy note in a new tab', () => {
    const { root } = setupForLink();
    const link = root.querySelector<HTMLAnchorElement>('p.fine a');
    expect(link?.textContent).toBe('Privacy');
    expect(link?.getAttribute('href')).toBe('/privacy.html');
    expect(link?.target).toBe('_blank');
    expect(link?.rel).toBe('noopener');
  });
});

function setupForLink(): { root: HTMLElement } {
  const root = document.createElement('div');
  document.body.append(root);
  mountFeedbackForm(
    root,
    {
      snapshot: () => ({
        build: 'b1',
        screen: 'title',
        userAgent: 'who knows',
        viewport: [800, 600],
        dpr: 1,
        input: 'keys',
      }),
      errors: createErrorLog(),
      onClose: () => undefined,
    },
    { capture: () => null },
  );
  return { root };
}

it('dismisses only an empty form after both press and release on the backdrop', () => {
  const f = setup();
  const layer = f.q<HTMLElement>('.feedback');
  const press = (node: HTMLElement) =>
    node.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
  layer.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
  layer.click();
  expect(f.onClose).not.toHaveBeenCalled();
  press(f.q('form'));
  layer.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
  layer.click();
  expect(f.onClose).not.toHaveBeenCalled();
  f.type('draft');
  press(layer);
  layer.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
  layer.click();
  expect(f.onClose).not.toHaveBeenCalled();
  f.type('');
  f.q<HTMLInputElement>('#fb-contact').value = 'a@b.com';
  press(layer);
  layer.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
  layer.click();
  expect(f.onClose).not.toHaveBeenCalled();
  f.q<HTMLInputElement>('#fb-contact').value = '';
  press(layer);
  layer.dispatchEvent(new Event('pointercancel'));
  layer.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
  layer.click();
  expect(f.onClose).not.toHaveBeenCalled();
  press(layer);
  layer.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
  layer.click();
  expect(f.onClose).toHaveBeenCalledOnce();
});
