import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FONT_CSS } from './app/fonts';

describe('index.html', () => {
  it('declares its own icon, so the browser never asks the server for /favicon.ico (a 404)', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    expect(html).toMatch(/<link\b[^>]*\brel="icon"[^>]*\bhref="data:/i);
  });

  it('starts the display-font fetch with the page, so the first frame does not wait on a round trip', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const links = html.match(/<link\b[^>]*>/gi) ?? [];
    const has = (re: RegExp) => links.some((tag) => re.test(tag));
    expect(has(/\brel="preconnect"[^>]*\bhref="https:\/\/fonts\.googleapis\.com"/i)).toBe(true);
    expect(
      has(/\brel="preconnect"[^>]*\bhref="https:\/\/fonts\.gstatic\.com"[^>]*\bcrossorigin/i),
    ).toBe(true);
    // A preload, not a stylesheet link: it fetches now without blocking the first paint.
    expect(
      has(
        new RegExp(
          `\\brel="preload"[^>]*\\bas="style"[^>]*\\bhref="${FONT_CSS.replace(/[?.+]/g, '\\$&')}"`,
          'i',
        ),
      ),
    ).toBe(true);
  });
});
