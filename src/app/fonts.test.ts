// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FONT_CSS, waitForBannerFont } from './fonts';

const sheets = (): NodeListOf<HTMLLinkElement> =>
  document.head.querySelectorAll<HTMLLinkElement>(`link[href="${FONT_CSS}"]`);

describe('waitForBannerFont', () => {
  afterEach(() => {
    vi.useRealTimers();
    document.head.innerHTML = '';
  });

  it('uses the stylesheet link the page already carries, not a second one', async () => {
    vi.useFakeTimers();
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = FONT_CSS;
    document.head.append(link);
    const waited = waitForBannerFont();
    await vi.advanceTimersByTimeAsync(1000);
    await waited;
    expect(sheets()).toHaveLength(1);
  });

  it('adds the stylesheet itself when the page did not, and still stops waiting', async () => {
    vi.useFakeTimers();
    const waited = waitForBannerFont();
    expect(sheets()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1000);
    await waited;
  });

  it('stops waiting at once when the page link has already arrived and the face is loaded', async () => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = FONT_CSS;
    document.head.append(link);
    // The page's own link finished before the code ran: its sheet exists.
    Object.defineProperty(link, 'sheet', { value: {} });
    Object.defineProperty(document, 'fonts', {
      value: { load: () => Promise.resolve([]) },
      configurable: true,
    });
    const started = Date.now();
    await waitForBannerFont();
    expect(Date.now() - started).toBeLessThan(200);
  });
});
