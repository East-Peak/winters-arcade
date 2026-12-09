// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createErrorLog } from './errorLog';
import { feedbackOpen, openFeedback } from './open';

const context = (onClose: () => void) => ({
  snapshot: () => ({
    build: 'b1',
    screen: 'title' as const,
    userAgent: 'who knows',
    viewport: [800, 600] as [number, number],
    dpr: 1,
    input: 'keys' as const,
  }),
  errors: createErrorLog(),
  onClose,
});

afterEach(() => {
  document.querySelector<HTMLButtonElement>('.feedback .fb-close')?.click();
  document.body.replaceChildren();
});

describe('openFeedback', () => {
  it('says it is open from the press until the form closes', async () => {
    expect(feedbackOpen()).toBe(false);
    const onClose = vi.fn();
    const opening = openFeedback(context(onClose));
    expect(feedbackOpen()).toBe(true);
    await opening;
    expect(feedbackOpen()).toBe(true);
    document.querySelector<HTMLButtonElement>('.feedback .fb-close')?.click();
    expect(feedbackOpen()).toBe(false);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('ignores a second press while it is open', async () => {
    await openFeedback(context(() => undefined));
    await openFeedback(context(() => undefined));
    expect(document.querySelectorAll('.feedback')).toHaveLength(1);
  });

  it('makes the rest of the page inert while open, and restores exactly that', async () => {
    const stage = document.createElement('div');
    const aside = document.createElement('div');
    aside.setAttribute('inert', '');
    document.body.append(stage, aside);
    await openFeedback(context(() => undefined));
    const root = document.querySelector('.feedback')!.parentElement!;
    expect(stage.hasAttribute('inert')).toBe(true);
    expect(aside.hasAttribute('inert')).toBe(true);
    expect(root.hasAttribute('inert')).toBe(false);
    document.querySelector<HTMLButtonElement>('.feedback .fb-close')?.click();
    expect(stage.hasAttribute('inert')).toBe(false);
    // It was inert before the form opened, so it still is.
    expect(aside.hasAttribute('inert')).toBe(true);
    expect(root.isConnected).toBe(false);
  });
});

it('restores the opener from before the lazy import, even if focus moves during loading', async () => {
  const opener = document.createElement('button'),
    other = document.createElement('button');
  document.body.append(opener, other);
  opener.focus();
  const opening = openFeedback(context(() => undefined));
  other.focus();
  await opening;
  document.querySelector<HTMLButtonElement>('.fb-close')!.click();
  expect(document.activeElement).toBe(opener);
});
