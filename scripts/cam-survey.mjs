/* global window, document */
// Survey of the dev-only test cameras (?cam=side|front|heli|low) on one course, round riders at
// 540 lines, as one labelled 2 by 2 sheet. Display only, not part of any check.
// usage: npm run build && node scripts/cam-survey.mjs <out-file.png> [--course=winters] [--s=150]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { withBrowserAndServer } from './lib/harness.mjs';

const args = process.argv.slice(2);
const out = resolve(args.find((a) => !a.startsWith('--')) ?? 'cam-survey.png');
const flag = (name, fallback) =>
  args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;
const course = flag('course', 'winters');
const s = flag('s', '150');
const dir = dirname(out);
mkdirSync(dir, { recursive: true });
const CAMS = ['side', 'front', 'heli', 'low'];

await withBrowserAndServer(async ({ browser, url }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  const cells = [];
  for (const cam of CAMS) {
    const file = resolve(dir, `cam-${cam}.png`);
    await page.goto(
      `${url}?probe&play&s=${s}&freeze&seed=1&course=${course}&silent&picture=a&res=540&riders=round&cam=${cam}`,
    );
    await page.waitForFunction(() => (window.__wintersRendered ?? 0) >= 8, null, {
      timeout: 60_000,
      polling: 50,
    });
    await page.waitForTimeout(600);
    await page.screenshot({ path: file });
    cells.push({ file, cam });
  }
  await context.close();
  const html = `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;background:#15141a;color:#fff;font:600 20px/1 system-ui,sans-serif}
    h1{margin:0;padding:12px 16px;font-size:20px}
    .grid{display:grid;grid-template-columns:repeat(2,960px);gap:6px;padding:0 6px 6px}
    figure{margin:0;position:relative}img{display:block;width:960px;height:540px}
    figcaption{position:absolute;left:0;top:0;padding:8px 12px;background:rgba(0,0,0,.72)}
  </style><h1>Test cameras, ${course} course, s=${s} m, round riders at 540 lines</h1><div class="grid">${cells
    .map(
      (c) =>
        `<figure><img src="${pathToFileURL(c.file).href}"><figcaption>cam=${c.cam}</figcaption></figure>`,
    )
    .join('')}</div>`;
  const sheet = await browser.newContext({ viewport: { width: 1938, height: 1200 } });
  const sp = await sheet.newPage();
  const htmlFile = resolve(dir, 'cam-sheet.html');
  writeFileSync(htmlFile, html);
  await sp.goto(pathToFileURL(htmlFile).href);
  await sp.waitForFunction(() => [...document.images].every((i) => i.complete));
  await sp.screenshot({ path: out, fullPage: true });
  await sheet.close();
  console.log(`wrote ${out}`);
});
