/* global window, document */
// Near against far (display only, not part of any check): the same frozen frame of a race drawn twice,
// every rider as the near model (?lod=near) and every rider as the far one (?lod=far), from the chase
// camera and the survey cameras, at the game's own lines and in the sharp picture (?picture=d), cropped to
// the riders and laid side by side. For looking the far rider over before it ships.
// usage: npm run build && node scripts/rider-lod-sheet.mjs <out-dir> [--field 20] [--s 900] [--course winters]
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { withBrowserAndServer } from './lib/harness.mjs';
import { waitForBake } from './lib/bake.mjs';

const args = process.argv.slice(2);
const dir = resolve(args.find((a) => !a.startsWith('--')) ?? 'rider-lod');
const arg = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? (args[at + 1] ?? fallback) : fallback;
};
const field = arg('field', '20');
const s = arg('s', '900');
const course = arg('course', 'winters');
mkdirSync(resolve(dir, 'cells'), { recursive: true });

const [W, H] = [1920, 1080];
/** Each view: the camera, and the part of the frame the riders are in (as shares of it). */
const VIEWS = [
  { name: 'chase', query: '', crop: [0.36, 0.1, 0.3, 0.9] },
  { name: 'side', query: '&cam=side', crop: [0, 0.25, 1, 0.6] },
  { name: 'front', query: '&cam=front', crop: [0.25, 0.25, 0.5, 0.6] },
  { name: 'low', query: '&cam=low', crop: [0.1, 0.1, 0.8, 0.8] },
  { name: 'heli', query: '&cam=heli', crop: [0.2, 0.15, 0.6, 0.7] },
];
const PICTURES = [
  { name: 'the game (540 lines)', query: '' },
  { name: 'sharp (?picture=d)', query: '&picture=d' },
];

await withBrowserAndServer(async ({ browser, url }) => {
  const context = await browser.newContext({ viewport: { width: W, height: H } });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.error('pageerror', e.message));
  const rows = [];
  for (const picture of PICTURES) {
    for (const view of VIEWS) {
      const cells = [];
      for (const lod of ['near', 'far']) {
        await page.goto(
          `${url}?probe&play&s=${s}&freeze&seed=1&silent&course=${course}&field=${field}&lod=${lod}${view.query}${picture.query}`,
        );
        await page.waitForFunction(() => (window.__wintersRendered ?? 0) >= 6, null, {
          timeout: 90_000,
          polling: 30,
        });
        await waitForBake(page, `${view.name} ${lod}`);
        await page.waitForTimeout(400);
        const cost = await page.evaluate(() => ({
          ...window.__winters.frame,
          near: window.__winters.breakdown.riders ?? 0,
          far: window.__winters.breakdown['riders far'] ?? 0,
        }));
        const [x, y, w, h] = view.crop;
        const file = resolve(
          dir,
          'cells',
          `${picture.name.replace(/\W+/g, '-')}-${view.name}-${lod}.png`,
        );
        await page.locator('#view').screenshot({
          path: file,
          clip: undefined,
        });
        cells.push({ file, lod, cost, crop: { x, y, w, h } });
      }
      rows.push({ picture: picture.name, view: view.name, cells });
      console.log(`${picture.name}: ${view.name}`);
    }
  }
  await context.close();

  for (const picture of PICTURES) {
    const these = rows.filter((r) => r.picture === picture.name);
    const cellW = 940;
    const html = `<!doctype html><meta charset="utf-8"><style>
      body{margin:0;background:#15141a;color:#fff;font:600 15px/1.2 system-ui,sans-serif}
      h1{margin:0;padding:10px 12px;font-size:20px}
      .row{display:flex;gap:6px;padding:0 6px 6px}
      figure{margin:0;position:relative;overflow:hidden;width:${cellW}px}
      figure div{background-repeat:no-repeat;image-rendering:pixelated}
      figcaption{position:absolute;left:0;top:0;padding:4px 8px;background:rgba(0,0,0,.72)}
    </style><h1>Riders near against far: ${field} riders, ${course} at ${s} m, ${picture.name}. Left: every rider the near model. Right: every rider the far model.</h1>${these
      .map(
        (r) =>
          `<div class="row">${r.cells
            .map((c) => {
              const scale = cellW / (c.crop.w * W);
              return `<figure><div style="width:${cellW}px;height:${Math.round(c.crop.h * H * scale)}px;background-image:url('${pathToFileURL(c.file).href}');background-size:${W * scale}px ${H * scale}px;background-position:${-c.crop.x * W * scale}px ${-c.crop.y * H * scale}px"></div><figcaption>${r.view} | ${c.lod} | riders ${c.lod === 'near' ? c.cost.near : c.cost.far} triangles | frame ${c.cost.calls} draw calls</figcaption></figure>`;
            })
            .join('')}</div>`,
      )
      .join('')}`;
    const name = `riders-near-far-${picture.name.startsWith('sharp') ? 'sharp' : 'game'}`;
    const htmlFile = resolve(dir, `${name}.html`);
    writeFileSync(htmlFile, html);
    const sheet = await browser.newContext({ viewport: { width: cellW * 2 + 18, height: 800 } });
    const sp = await sheet.newPage();
    await sp.goto(pathToFileURL(htmlFile).href);
    await sp.waitForFunction(() => [...document.images].every((i) => i.complete));
    await sp.waitForTimeout(500);
    const out = resolve(dir, `${name}.png`);
    await sp.screenshot({ path: out, fullPage: true, timeout: 120_000 });
    await sheet.close();
    console.log(`wrote ${out}`);
  }
});
