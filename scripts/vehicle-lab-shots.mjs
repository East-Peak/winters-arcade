/* global window, document */
// Vehicle look-development sheet (display only, not part of any check): the referee's moto and the
// four freeway vehicles in the same light, from the front three-quarter, the side and the rear
// three-quarter, as one labelled sheet, through the dev-only ?vehiclelab view.
// usage: npm run build && node scripts/vehicle-lab-shots.mjs <out-file.png> [--res=540] [--views=front,side,rear] [--who=moto,sedan,...] [--load] [--paint=2]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { withBrowserAndServer } from './lib/harness.mjs';

const args = process.argv.slice(2);
const out = resolve(args.find((a) => !a.startsWith('--')) ?? 'vehicles.png');
const flag = (name, fallback) =>
  args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;
const res = Number(flag('res', '480'));
const paint = flag('paint', '2');
const load = args.includes('--load') ? '&load' : '';
// Same distance for every vehicle, in metres as given (the truck, being long, gets the room it needs).
const abs = args.includes('--abs');
const paints = flag('paints', '');
const dir = dirname(out);
mkdirSync(dir, { recursive: true });

const WHO = {
  moto: { dist: 6.5, ty: 0.9 },
  sedan: { dist: 7, ty: 0.65 },
  pickup: { dist: 7.8, ty: 0.9 },
  van: { dist: 8, ty: 1.0 },
  truck: { dist: 13, ty: 1.4 },
};
const VIEWS = [
  { name: 'front 3/4', yaw: 35, pitch: 12 },
  { name: 'side', yaw: 90, pitch: 3 },
  { name: 'rear 3/4', yaw: 145, pitch: 12 },
];
const who = flag('who', Object.keys(WHO).join(',')).split(',');
const views = paints
  ? [
      { name: 'a', yaw: 0, pitch: 0 },
      { name: 'b', yaw: 0, pitch: 0 },
    ]
  : flag('views', '')
    ? VIEWS.filter((v) =>
        flag('views', '')
          .split(',')
          .some((o) => v.name.startsWith(o)),
      )
    : VIEWS;

await withBrowserAndServer(async ({ browser, url }) => {
  const cells = [];
  const only = paints ? paints.split(',') : null;
  const context = await browser.newContext({ viewport: { width: res, height: res } });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.error('pageerror', e.message));
  page.on('console', (m) => m.type() === 'error' && console.error('console', m.text()));
  for (const w of only ? [] : who) {
    for (const v of views) {
      const file = resolve(dir, `cell-${w}-${v.yaw}.png`);
      const o = WHO[w] ?? { dist: 10, ty: 1 };
      const d = abs ? (w === 'truck' ? 30 : flag('dist', 17)) : flag('dist', o.dist);
      const ty = abs ? (w === 'truck' ? 2 : 1.4) : flag('ty', o.ty);
      await page.goto(
        `${url}?vehiclelab&who=${w}&res=${res}&paint=${paint}&yaw=${v.yaw}&pitch=${v.pitch}&dist=${d}&ty=${ty}${load}${abs ? '&abs' : ''}`,
      );
      await page.waitForFunction(() => (window.__vlab?.frames ?? 0) >= 3, null, {
        timeout: 60_000,
        polling: 50,
      });
      await page.waitForTimeout(100);
      await page.screenshot({ path: file });
      cells.push({ file, label: `${w}, ${v.name}` });
    }
  }
  for (const p of only ?? []) {
    // One sedan in each color, near and at race distance.
    for (const [far, label] of [
      [1, 'near'],
      [3.2, 'race distance'],
    ]) {
      const file = resolve(dir, `cell-paint-${p}-${far}.png`);
      await page.goto(
        `${url}?vehiclelab&who=sedan&res=${res}&paint=${p}&yaw=35&pitch=14&dist=${7 * far}&ty=0.9`,
      );
      await page.waitForFunction(() => (window.__vlab?.frames ?? 0) >= 3, null, {
        timeout: 60_000,
        polling: 50,
      });
      await page.waitForTimeout(100);
      await page.screenshot({ path: file });
      cells.push({ file, label: `paint ${p}, ${label}` });
    }
  }
  await context.close();
  const html = `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;background:#15141a;color:#fff;font:600 16px/1 system-ui,sans-serif}
    .grid{display:grid;grid-template-columns:repeat(${views.length},${res}px);gap:4px;padding:4px}
    figure{margin:0;position:relative}img{display:block;width:${res}px;height:${res}px}
    figcaption{position:absolute;left:0;top:0;padding:5px 9px;background:rgba(0,0,0,.72)}
  </style><div class="grid">${cells
    .map(
      (c) =>
        `<figure><img src="${pathToFileURL(c.file).href}"><figcaption>${c.label}</figcaption></figure>`,
    )
    .join('')}</div>`;
  const sheet = await browser.newContext({
    viewport: { width: views.length * (res + 4) + 4, height: 600 },
  });
  const sp = await sheet.newPage();
  const htmlFile = resolve(dir, 'sheet.html');
  writeFileSync(htmlFile, html);
  await sp.goto(pathToFileURL(htmlFile).href);
  await sp.waitForFunction(() => [...document.images].every((i) => i.complete));
  await sp.screenshot({ path: out, fullPage: true });
  await sheet.close();
  console.log(`wrote ${out}`);
});
