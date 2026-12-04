/* global window, document */
// The cast sheet (display only, not part of any check): every roadside person the game can draw, close
// up at the game's own 540 lines (a figure fills a cell as he fills the screen from about 3 m), from the
// front, the front three-quarter, the side, the back, the back three-quarter and his face, at rest, half
// way into his reaction and fully into it (arms up for a spectator, out for a feed handler), as one
// labelled PNG per group, through the dev-only ?riderlab&cast view.
// usage: npm run build && node scripts/cast-sheet.mjs <out-dir> [--groups=standing,clapping,...] [--shirts=0,1] [--weights=0,0.5,1] [--views=front,side]
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { withBrowserAndServer } from './lib/harness.mjs';

const args = process.argv.slice(2);
const dir = resolve(args.find((a) => !a.startsWith('--')) ?? 'cast');
const flag = (name, fallback) =>
  args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;
const list = (name, fallback) => flag(name, fallback).split(',').filter(Boolean);
mkdirSync(resolve(dir, 'cells'), { recursive: true });

const POSES = ['standing', 'clapping', 'cheering', 'cheeringBoth', 'leaning'];
const ALL_VIEWS = ['front', 'front 3/4', 'side', 'back', 'back 3/4', 'face'];
const views = list('views', ALL_VIEWS.join(','));
const shirts = list('shirts', '0,1,2,3,4,5').map(Number);
const weights = list('weights', '0,0.5,1').map(Number);
const H = 540;

/** Each group is one sheet: rows of cells, a row per variant and reaction weight. */
const GROUPS = {
  ...Object.fromEntries(
    POSES.map((pose) => [
      pose,
      shirts.flatMap((s) =>
        weights.map((w) => ({ who: `spectator:${pose}:${s}`, w, label: `shirt ${s}, cheer ${w}` })),
      ),
    ]),
  ),
  handler: shirts.flatMap((s) =>
    weights.map((w) => ({ who: `handler:${s}`, w, label: `shirt ${s}, reach ${w}` })),
  ),
  far: POSES.flatMap((pose) =>
    shirts.map((s) => ({ who: `far:${pose}:${s}`, w: 0, label: `far ${pose}, shirt ${s}` })),
  ),
  // The same pose across the four builds, each short and tall: the crowd's variety.
  variety: ['standing', 'clapping', 'cheeringBoth', 'leaning'].map((pose) => ({
    who: `lineup:${pose}`,
    w: pose === 'standing' || pose === 'leaning' ? 0 : 1,
    label: `${pose}: slim, average, stocky, broad; each 0.90 and 1.08`,
    width: 1400,
    views: ['front', 'back'],
  })),
  others: [
    { who: 'broken', w: 0, label: 'broken bike', width: 760 },
    { who: 'driver', w: 0, label: 'tractor driver', width: 540 },
    { who: 'driver:far', w: 0, label: 'tractor driver, far', width: 540 },
  ],
};
const groups = list('groups', Object.keys(GROUPS).join(','));

await withBrowserAndServer(async ({ browser, url }) => {
  for (const group of groups) {
    const rows = GROUPS[group];
    const width = Math.max(...rows.map((r) => r.width ?? 400));
    const context = await browser.newContext({ viewport: { width, height: H } });
    const page = await context.newPage();
    page.on('pageerror', (e) => console.error('pageerror', e.message));
    const done = [];
    let loaded = '';
    for (const row of rows) {
      const w = row.width ?? 400;
      if (loaded !== row.who) {
        await page.goto(`${url}?riderlab&cast&who=${row.who}&w=${w}&h=${H}`);
        await page.waitForFunction(() => window.__cast?.ready, null, { timeout: 60_000 });
        // A first frame starts the textures (the photo head's) loading; give them a moment.
        await page.evaluate(() => window.__cast.shot('front', 0));
        await page.waitForTimeout(500);
        loaded = row.who;
      }
      const cells = [];
      for (const view of row.views ?? views) {
        const data = await page.evaluate(([v, k]) => window.__cast.shot(v, k), [view, row.w]);
        const file = resolve(
          dir,
          'cells',
          `${row.who.replace(/\W+/g, '-')}-w${row.w}-${view.replace(/\W+/g, '-')}.png`,
        );
        writeFileSync(file, Buffer.from(data.split(',')[1], 'base64'));
        cells.push({ file, view, w });
      }
      done.push({ label: row.label, w: row.w, cells });
      console.log(`${group}: ${row.label}`);
    }
    await context.close();

    // One sheet per reaction weight (a sheet of every row at once is too tall to shoot).
    const sheets = [...new Set(rows.map((r) => r.w))].flatMap((w) => {
      const all = done.filter((r) => r.w === w);
      return Array.from({ length: Math.ceil(all.length / 6) }, (_, k) => ({
        w,
        k,
        these: all.slice(k * 6, k * 6 + 6),
        parts: Math.ceil(all.length / 6),
      }));
    });
    for (const { w, k, these, parts } of sheets) {
      const html = `<!doctype html><meta charset="utf-8"><style>
        body{margin:0;background:#15141a;color:#fff;font:600 16px/1.2 system-ui,sans-serif}
        h1{margin:0;padding:10px 12px;font-size:20px}
        .row{display:flex;gap:3px;padding:0 3px 3px}
        figure{margin:0;position:relative}img{display:block;height:${H}px}
        figcaption{position:absolute;left:0;top:0;padding:4px 8px;background:rgba(0,0,0,.72)}
      </style><h1>Cast: ${group}, reaction ${w} (540 lines, the chase camera's lens)</h1>${these
        .map(
          (r) =>
            `<div class="row">${r.cells
              .map(
                (c) =>
                  `<figure><img src="${pathToFileURL(c.file).href}" width="${c.w}"><figcaption>${r.label} | ${c.view}</figcaption></figure>`,
              )
              .join('')}</div>`,
        )
        .join('')}`;
      const name = `cast-${group}${rows.some((r) => r.w !== 0) ? `-w${w}` : ''}${parts > 1 ? `-${k + 1}` : ''}`;
      const htmlFile = resolve(dir, `${name}.html`);
      writeFileSync(htmlFile, html);
      const sheet = await browser.newContext({
        viewport: {
          width: Math.max(...these.map((r) => r.cells.length)) * (width + 3) + 3,
          height: 600,
        },
      });
      const sp = await sheet.newPage();
      await sp.goto(pathToFileURL(htmlFile).href);
      await sp.waitForFunction(() => [...document.images].every((i) => i.complete));
      const out = resolve(dir, `${name}.png`);
      await sp.screenshot({ path: out, fullPage: true, timeout: 120_000 });
      await sheet.close();
      console.log(`wrote ${out}`);
    }
  }
});
