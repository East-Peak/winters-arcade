// Dev aid: does every menu fit every viewport? Prints card height vs viewport and saves screenshots.
// usage: node scripts/fit.mjs <outDir> [baseUrl]
import { chromium } from 'playwright';
/* global document, innerHeight, innerWidth -- used inside page.evaluate, which runs in the browser */
import { mkdirSync } from 'node:fs';

const [outDir = 'shots', base = 'http://localhost:5199/'] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const sizes = {
  'iphone13-portrait': [390, 844],
  'iphone13-landscape': [844, 390],
  'iphone13-landscape-toolbars': [750, 342],
  'iphone-se': [375, 667],
  'se-landscape': [667, 375],
  'instagram-inapp': [390, 664],
  pixel7: [412, 915],
  desktop: [1440, 810],
};
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
let failed = false;
for (const [name, [width, height]] of Object.entries(sizes)) {
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: name !== 'desktop',
    isMobile: name !== 'desktop',
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  const landscape = width > height && name !== 'desktop';
  if (landscape) {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', {
      insets: { left: 47, right: 47, bottom: 21 },
    });
  }
  const inset = landscape ? 21 : 0;
  for (const [screen, url] of [
    ['title', base],
    ['results', `${base}?probe&play&s=1983`],
  ]) {
    await page.goto(url);
    if (screen === 'results') {
      // The podium comes first. Wait out its early-tap guard, then skip to the results.
      await page.locator('.wp-skip').waitFor({ timeout: 60000 });
      await page.waitForTimeout(700);
      await page.locator('.wp-skip').click();
    }
    await page
      .locator(screen === 'title' ? '.screen .logo' : '.screen .board')
      .waitFor({ timeout: 60000 });
    await page.waitForTimeout(700);
    if (screen === 'results') {
      // Worst case: a penalty note under the time, and a home-indicator inset on phones on their side.
      await page.evaluate(() => {
        const time = document.querySelector('.result-time');
        if (time && !time.querySelector('small')) {
          const note = document.createElement('small');
          note.textContent = 'includes +15 s from the ref';
          time.append(note);
        }
      });
    }
    const fit = await page.evaluate(() => {
      const card = document.querySelector('.screen .card').getBoundingClientRect();
      return {
        top: Math.round(card.top),
        bottom: Math.round(card.bottom),
        vh: innerHeight,
        vw: innerWidth,
        right: Math.round(card.right),
      };
    });
    const ok = fit.top >= 0 && fit.bottom <= fit.vh - inset && fit.right <= fit.vw;
    failed ||= !ok;
    console.log(
      `${ok ? 'PASS' : 'FAIL'} ${name} ${screen}: card ${fit.top}…${fit.bottom} of ${fit.vh - inset}`,
    );
    await page.screenshot({ path: `${outDir}/${name}-${screen}.png` });
  }
  await context.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
