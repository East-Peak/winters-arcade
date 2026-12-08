import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FONT_CSS } from './app/fonts';

describe('index.html', () => {
  it('declares its own icon, so the browser never asks the server for /favicon.ico (a 404)', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    expect(html).toMatch(/<link\b[^>]*\brel="icon"[^>]*\bhref="data:/i);
  });

  // A pasted link (X, Messages, Slack) shows this picture and these words. The crawlers run no
  // script and want a full address, so the tags are plain markup in the page itself.
  it('carries a link preview: a large-picture card whose picture is a file of the site', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const content = (key: string): string | undefined =>
      new RegExp(`<meta\\s+(?:property|name)="${key}"\\s+content="([^"]+)"`, 'i').exec(html)?.[1];
    expect(content('twitter:card')).toBe('summary_large_image');
    expect(content('og:title')).toBe('Winters Road Race: The Game');
    expect(content('og:description')).toBeTruthy();
    expect(content('description')).toBe(content('og:description'));
    expect(content('og:image:alt')).toBeTruthy();
    const image = content('og:image');
    expect(image).toMatch(/^https:\/\/norcalracing\.bike\/share\.jpg(\?v=\d+)?$/);
    expect(existsSync(new URL('../public/share.jpg', import.meta.url))).toBe(true);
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

describe('visitor counts', () => {
  const sameOriginScript = /<script\b[^>]*\bdefer\b[^>]*\bsrc="\/_vercel\/insights\/script\.js"/i;

  it.each(['../index.html', '../public/privacy.html'])(
    '%s loads the cookie-free counter',
    (file) => {
      expect(readFileSync(new URL(file, import.meta.url), 'utf8')).toMatch(sameOriginScript);
    },
  );

  it('the privacy page says so under Playing, as its own paragraph', () => {
    const html = readFileSync(new URL('../public/privacy.html', import.meta.url), 'utf8');
    const playing = html.split('<h2>Playing</h2>')[1]?.split('<h2>')[0] ?? '';
    expect(playing).toMatch(
      /<p>\s*The site counts page visits without cookies and without identifying anyone\.\s*<\/p>/,
    );
  });
});

describe('being found in search', () => {
  const read = (file: string): string => readFileSync(new URL(file, import.meta.url), 'utf8');

  it('the page names its one true address', () => {
    expect(read('../index.html')).toMatch(
      /<link\s+rel="canonical"\s+href="https:\/\/norcalracing\.bike\/"\s*\/>/i,
    );
  });

  it('robots.txt lets crawlers in and points at the sitemap', () => {
    const robots = read('../public/robots.txt');
    expect(robots).toMatch(/^User-agent: \*$/m);
    expect(robots).toMatch(/^Allow: \/$/m);
    expect(robots).toMatch(/^Sitemap: https:\/\/norcalracing\.bike\/sitemap\.xml$/m);
  });

  it('the sitemap lists the game and the privacy page', () => {
    const locs = [...read('../public/sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map(
      (m) => m[1],
    );
    expect(locs).toEqual(['https://norcalracing.bike/', 'https://norcalracing.bike/privacy.html']);
  });
});
