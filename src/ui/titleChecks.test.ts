// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
const source = (file: string) => readFileSync(`scripts/${file}`, 'utf8');
it('checks the actual PLAY control and the Winters CTA after the chooser replacement', () => {
  for (const f of ['check-mobile.mjs', 'check-phone-smoke.mjs', 'check-load.mjs']) {
    expect(source(f)).not.toContain('button.choice');
    expect(source(f)).toContain('button.race-play');
  }
  expect(source('check-mobile.mjs')).toContain("document.querySelector('a.btn.link')");
});
it('measures the season card while allowing only the intentional tick-row horizontal clipping', () => {
  const s = source('check-mobile.mjs');
  expect(s).toContain("'.screen .season-card'");
  const code = s.slice(
    s.indexOf('function insideInPage('),
    s.indexOf('/** See `insideInPage`. */'),
  );
  const inspect = new Function(`${code};return insideInPage;`)() as (args: unknown) => {
    bad: unknown[];
    spill: unknown[];
  };
  const nav = document.createElement('nav');
  nav.className = 'race-ticks';
  const b = document.createElement('button');
  nav.append(b);
  document.body.append(nav);
  nav.getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: 320, bottom: 44, width: 320, height: 44 }) as DOMRect;
  b.getBoundingClientRect = () =>
    ({ left: 1500, top: 0, right: 1544, bottom: 44, width: 44, height: 44 }) as DOMRect;
  Object.defineProperty(nav, 'clientWidth', { value: 320 });
  Object.defineProperty(nav, 'scrollWidth', { value: 1800 });
  expect(
    inspect({
      selectors: ['nav'],
      insets: { left: 0, right: 0, top: 0, bottom: 0 },
      descend: true,
    }),
  ).toMatchObject({ bad: [], spill: [] });
  nav.className = '';
  expect(
    inspect({ selectors: ['nav'], insets: { left: 0, right: 0, top: 0, bottom: 0 }, descend: true })
      .bad,
  ).not.toHaveLength(0);
  document.body.replaceChildren();
});
it('drives Single Race before PLAY, and cycles the season picker with right arrows', () => {
  for (const f of [
    'check-mobile.mjs',
    'check-phone-smoke.mjs',
    'check-load.mjs',
    'play.mjs',
    'lib/pauseChecks.mjs',
  ]) {
    expect(source(f)).toContain('[data-menu-id="single-race"]');
    expect(source(f)).not.toContain('button.choice');
  }
  const mobile = source('check-mobile.mjs');
  expect(mobile).not.toContain('.title-card .btn.choice');
  expect(mobile).toContain("page.keyboard.press('ArrowRight')");
  expect(mobile).toContain('.race-tick.playable');
});
