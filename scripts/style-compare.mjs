/* global window, document */
// The style dial side by side (display only, not part of any check): Life 0, Arcade 0.6 and Toy 1
// from the rider lab (side, three-quarter front, back, the race-view camera) and from the race's
// own chase camera at 540 lines (bunch close and far), then the moto ref at the three styles.
// usage: npm run build && node scripts/style-compare.mjs <out-file.png>
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { withBrowserAndServer } from './lib/harness.mjs';

const out = resolve(process.argv[2] ?? 'style-compare.png');
const dir = dirname(out);
mkdirSync(dir, { recursive: true });

const STYLES = [
  ['Life 0', 0],
  ['Arcade 0.5', 0.5],
  ['Toy 1', 1],
];
const LAB = 'riderlab&riders=round&res=540&kit=1&pose=seated&crank=20';
const cells = [];
const lab = (label, q, crop) => cells.push({ label, kind: 'lab', q, crop });
const race = (label, s, crop) => cells.push({ label, kind: 'race', s, crop });
for (const [name, style] of STYLES) {
  lab(`${name}: side`, `${LAB}&style=${style}&yaw=90&pitch=3&dist=5.2`);
  lab(`${name}: three-quarter front`, `${LAB}&style=${style}&yaw=145&pitch=12&dist=5.0`);
  lab(`${name}: back`, `${LAB}&style=${style}&yaw=0&pitch=14&dist=4.1`);
  lab(`${name}: race-view camera`, `${LAB}&style=${style}&cam=race`, [440, 360, 400, 360]);
  race(`${name}: chase, bunch close`, 1300, [520, 430, 300, 290]);
  race(`${name}: chase, bunch far`, 150, [560, 270, 240, 150]);
}
for (const [name, style] of STYLES) {
  lab(
    `Moto ref, ${name}`,
    `riderlab&riders=moto&res=540&style=${style}&yaw=135&pitch=10&dist=5.8&ty=1.0`,
  );
}

const SIZE = 360;
const COLS = 6;
await withBrowserAndServer(async ({ browser, url }) => {
  const shots = [];
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  for (const [i, c] of cells.entries()) {
    const file = resolve(dir, `style-${String(i).padStart(2, '0')}.png`);
    if (c.kind === 'lab') {
      await page.goto(`${url}?${c.q}`);
      await page.waitForFunction(() => (window.__riderlab?.frames ?? 0) >= 4, null, {
        timeout: 60_000,
        polling: 50,
      });
      await page.evaluate(() =>
        document.querySelector('div[style*="position: fixed"]')?.remove?.(),
      );
    } else {
      const style = STYLES[Math.floor(i / 6)]?.[1] ?? 0;
      await page.goto(
        `${url}?probe&play&s=${c.s}&freeze&seed=1&silent&picture=a&res=540&riders=round&style=${style}&course=winters`,
      );
      await page.waitForFunction(() => (window.__wintersRendered ?? 0) >= 6, null, {
        timeout: 60_000,
        polling: 50,
      });
    }
    await page.waitForTimeout(250);
    await page.screenshot({ path: file });
    shots.push({ ...c, file });
  }
  await context.close();
  const cell = (c) => {
    const src = pathToFileURL(c.file).href;
    if (!c.crop)
      return `<figure><img class="full" src="${src}"><figcaption>${c.label}</figcaption></figure>`;
    const [x, y, w, h] = c.crop;
    const k = SIZE / w;
    return `<figure><div class="crop" style="height:${h * k}px"><img src="${src}" style="width:${1280 * k}px;left:${-x * k}px;top:${-y * k}px"></div><figcaption>${c.label}</figcaption></figure>`;
  };
  const html = `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;background:#15141a;color:#fff;font:600 13px/1.2 system-ui,sans-serif}
    h1{margin:0;padding:10px 14px;font-size:18px}
    .grid{display:grid;grid-template-columns:repeat(${COLS},${SIZE}px);gap:3px;padding:0 3px 3px;align-items:start}
    figure{margin:0;position:relative}
    .full{display:block;width:${SIZE}px;height:${(SIZE * 720) / 1280}px;object-fit:cover}
    .crop{width:${SIZE}px;overflow:hidden;position:relative}
    .crop img{position:absolute;image-rendering:pixelated}
    figcaption{position:absolute;left:0;top:0;padding:4px 6px;background:rgba(0,0,0,.72)}
  </style><h1>Style dial: Life, Arcade, Toy</h1><div class="grid">${shots.map(cell).join('')}</div>`;
  const sheet = await browser.newContext({
    viewport: { width: COLS * (SIZE + 3) + 3, height: 800 },
  });
  const sp = await sheet.newPage();
  const htmlFile = resolve(dir, 'style-sheet.html');
  writeFileSync(htmlFile, html);
  await sp.goto(pathToFileURL(htmlFile).href);
  await sp.waitForFunction(() => [...document.images].every((i) => i.complete));
  await sp.screenshot({ path: out, fullPage: true });
  await sheet.close();
  console.log(`wrote ${out} (${cells.length} cells)`);
});
