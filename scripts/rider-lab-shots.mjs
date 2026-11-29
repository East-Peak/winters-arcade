/* global window, document */
// Rider lab turntable (display only, not part of any check): one rider from several sides at
// several crank angles, through the dev-only ?riderlab view, as one labelled sheet.
// usage: npm run build && node scripts/rider-lab-shots.mjs <out-file.png> [--model=round] [--res=540] [--cranks=0,180] [--pose=seated] [--kit=1] [--views=back,side]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { withBrowserAndServer } from './lib/harness.mjs';

const args = process.argv.slice(2);
const out = resolve(args.find((a) => !a.startsWith('--')) ?? 'round-turntable.png');
const flag = (name, fallback) =>
  args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;
const model = flag('model', 'round');
const res = flag('res', '540');
const cranks = flag('cranks', '0,180').split(',').map(Number);
const pose = flag('pose', 'seated');
const only = flag('views', '')?.split(',').filter(Boolean) ?? [];
const kit = flag('kit', '1');
const dir = dirname(out);
mkdirSync(dir, { recursive: true });

const VIEWS = [
  { name: 'back', yaw: 0, pitch: 14, dist: 3.4 },
  { name: 'side (right)', yaw: 90, pitch: 4, dist: 4.4 },
  { name: 'three-quarter front', yaw: 145, pitch: 12, dist: 4.2 },
  { name: 'front', yaw: 180, pitch: 8, dist: 4.9 },
  { name: 'top', yaw: 0, pitch: 85, dist: 4.4 },
  { name: 'low back-left', yaw: -35, pitch: -8, dist: 3.4 },
];
const SIZE = 560;
const chosen = only.length ? VIEWS.filter((v) => only.some((o) => v.name.startsWith(o))) : VIEWS;

await withBrowserAndServer(async ({ browser, url }) => {
  const cells = [];
  const context = await browser.newContext({ viewport: { width: SIZE, height: SIZE } });
  const page = await context.newPage();
  for (const crank of cranks) {
    for (const v of chosen) {
      const file = resolve(dir, `lab-${model}-${v.name.replace(/\W+/g, '-')}-${crank}.png`);
      await page.goto(
        `${url}?riderlab&riders=${model}&res=${res}&kit=${kit}&pose=${pose}&crank=${crank}&yaw=${v.yaw}&pitch=${v.pitch}&dist=${v.dist}`,
      );
      await page.waitForFunction(() => (window.__riderlab?.frames ?? 0) >= 4, null, {
        timeout: 60_000,
        polling: 50,
      });
      await page.evaluate(() => {
        document.querySelector('div[style*="position: fixed"]')?.remove?.();
      });
      await page.waitForTimeout(150);
      await page.screenshot({ path: file });
      cells.push({ file, label: `${v.name}, crank ${crank} deg` });
    }
  }
  await context.close();
  const html = `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;background:#15141a;color:#fff;font:600 18px/1 system-ui,sans-serif}
    h1{margin:0;padding:12px 16px;font-size:20px}
    .grid{display:grid;grid-template-columns:repeat(${chosen.length},${SIZE}px);gap:4px;padding:0 4px 4px}
    figure{margin:0;position:relative}img{display:block;width:${SIZE}px;height:${SIZE}px}
    figcaption{position:absolute;left:0;top:0;padding:6px 10px;background:rgba(0,0,0,.72)}
  </style><h1>Rider lab: ${model} riders at ${res} lines</h1><div class="grid">${cells
    .map(
      (c) =>
        `<figure><img src="${pathToFileURL(c.file).href}"><figcaption>${c.label}</figcaption></figure>`,
    )
    .join('')}</div>`;
  const sheet = await browser.newContext({
    viewport: { width: chosen.length * (SIZE + 4) + 4, height: 600 },
  });
  const sp = await sheet.newPage();
  const htmlFile = resolve(dir, 'lab-sheet.html');
  writeFileSync(htmlFile, html);
  await sp.goto(pathToFileURL(htmlFile).href);
  await sp.waitForFunction(() => [...document.images].every((i) => i.complete));
  await sp.screenshot({ path: out, fullPage: true });
  await sheet.close();
  console.log(`wrote ${out}`);
});
