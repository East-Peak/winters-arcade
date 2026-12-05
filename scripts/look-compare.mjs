/* global window, document, requestAnimationFrame */
// Look comparison (display only, not part of any check): five variants (today's default; fine at
// 540 lines; round at 540, 720 and today's 360), at two frozen moments, plus each one's frame cost.
// usage: npm run build && node scripts/look-compare.mjs <out-dir> [--close-s=<metres>] [--no-cost | --cost-only] [--rounds=<n>]
//        [--crop-close=x,y,w,h] [--crop-far=x,y,w,h] [--prefix=round]
// Writes look-<variant>.png (the far moment), look-close-<variant>.png (a bunch close to the
// camera), <prefix>-far.png and <prefix>-close.png (labelled, cropped contact sheets) and
// frame-cost.json into <out-dir>.
import { devices } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { withBrowserAndServer } from './lib/harness.mjs';

const args = process.argv.slice(2);
const outDir = resolve(args.find((a) => !a.startsWith('--')) ?? 'look');
const flag = (name) => args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
mkdirSync(outDir, { recursive: true });

const VARIANTS = [
  { id: 'default-360', label: 'today: default riders, 360 lines', model: 'default', height: 360 },
  { id: 'fine-540', label: 'fine riders, 540 lines', model: 'fine', height: 540 },
  { id: 'round-540', label: 'round riders, 540 lines', model: 'round', height: 540 },
  { id: 'round-720', label: 'round riders, 720 lines', model: 'round', height: 720 },
  { id: 'round-360', label: "round riders, today's 360 lines", model: 'round', height: 360 },
  {
    id: 'toy-540',
    label: 'round riders, Toy style 1, 540 lines, with the moto',
    model: 'round',
    height: 540,
    style: 1,
  },
];
const prefix = flag('prefix') ?? 'round';
const cropOf = (name, fallback) => (flag(name) ?? fallback).split(',').map(Number);
const FAR_S = 1300;
const VIEWPORT = { width: 1280, height: 720 };
/** Candidate places to look for a bunch close to the camera, metres into the race. */
const CLOSE_CANDIDATES = [150, 300, 450, 600, 800, 1000, 1500, 1800, 2200, 2600, 3000];
const COST_SECONDS = 5;
const COST_ROUNDS = Number(args.find((a) => a.startsWith('--rounds='))?.split('=')[1]) || 2;
const CPU_RATE = 4;

const riders = (model) => (model === 'default' ? '' : `&riders=${model}`);
const query = (s, height, model, extra = '') =>
  `?probe&play&s=${s}&freeze&seed=1&silent&picture=a&res=${height}${riders(model)}${extra}`;
const styleOf = (v) => (v.style ? `&style=${v.style}` : '');

async function ready(page, frames = 5) {
  await page.waitForFunction((n) => (window.__wintersRendered ?? 0) >= n, frames, {
    timeout: 60_000,
    polling: 50,
  });
}

/** How many riders are within `reach` metres ahead of the player at this place. */
async function bunchAt(page, url, s) {
  await page.goto(`${url}?probe&play&s=${s}&freeze&seed=1&silent`);
  await ready(page, 2);
  return page.evaluate(() => {
    const [me, ...rest] = window.__winters.riders;
    return rest.filter((r) => r.s - me.s > 0 && r.s - me.s <= 15).length;
  });
}

async function shoot(browser, url, s, height, model, file, extra = '') {
  const context = await browser.newContext({ viewport: VIEWPORT });
  try {
    const page = await context.newPage();
    await page.goto(url + query(s, height, model, extra));
    await ready(page, 8);
    await page.waitForTimeout(600);
    await page.screenshot({ path: file });
  } finally {
    await context.close();
  }
}

const percentile = (xs, p) => {
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
};

/** Frame gaps over `seconds` of unfrozen play, from the same place, on the throttled phone. */
async function frameGaps(browser, url, height, model, extra = '') {
  const context = await browser.newContext(devices['iPhone 13']);
  try {
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_RATE });
    await page.goto(
      `${url}?probe&play&s=${FAR_S}&seed=1&silent&picture=a&res=${height}${riders(model)}${extra}`,
    );
    await ready(page, 10);
    await page.waitForTimeout(500);
    return await page.evaluate(
      (ms) =>
        new Promise((resolveGaps) => {
          const stamps = [];
          const tick = (t) => {
            stamps.push(t);
            if (t - stamps[0] < ms) requestAnimationFrame(tick);
            else resolveGaps(stamps.slice(1).map((x, i) => x - stamps[i]));
          };
          requestAnimationFrame(tick);
        }),
      COST_SECONDS * 1000,
    );
  } finally {
    await context.close();
  }
}

/** One contact sheet: the variants side by side, each cropped to `crop` and enlarged, each labelled. */
async function contactSheet(browser, files, title, crop, out) {
  const [cx, cy, cw, ch] = crop;
  const SCALE = 3;
  const cells = VARIANTS.map((v) => {
    const src = pathToFileURL(files(v)).href;
    return `<figure><div class="crop"><img src="${src}"></div><figcaption>${v.label}</figcaption></figure>`;
  });
  const html = `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;background:#15141a;color:#fff;font:600 20px/1 system-ui,sans-serif}
    h1{margin:0;padding:12px 16px;font-size:20px}
    .grid{display:grid;grid-template-columns:repeat(3,${cw * SCALE}px);gap:6px;padding:0 6px 6px}
    figure{margin:0;position:relative}
    .crop{width:${cw * SCALE}px;height:${ch * SCALE}px;overflow:hidden;position:relative}
    img{position:absolute;left:${-cx * SCALE}px;top:${-cy * SCALE}px;width:${VIEWPORT.width * SCALE}px;height:${VIEWPORT.height * SCALE}px;image-rendering:pixelated}
    figcaption{position:absolute;left:0;top:0;padding:8px 12px;background:rgba(0,0,0,.72)}
  </style><h1>${title}</h1><div class="grid">${cells.join('')}</div>`;
  const context = await browser.newContext({
    viewport: { width: cw * SCALE * 3 + 24, height: 800 },
  });
  try {
    const page = await context.newPage();
    const htmlFile = resolve(outDir, 'sheet.html');
    writeFileSync(htmlFile, html);
    await page.goto(pathToFileURL(htmlFile).href);
    await page.waitForFunction(() => [...document.images].every((i) => i.complete));
    await page.screenshot({ path: out, fullPage: true });
  } finally {
    await context.close();
  }
}

await withBrowserAndServer(async ({ browser, url }) => {
  if (!args.includes('--cost-only')) {
    // The bunch close to the camera: the first candidate with at least three riders within 15 m ahead.
    let closeS = Number(flag('close-s')) || null;
    if (closeS === null) {
      const context = await browser.newContext({ viewport: VIEWPORT });
      const page = await context.newPage();
      for (const s of CLOSE_CANDIDATES) {
        const n = await bunchAt(page, url, s);
        console.log(`s=${s}: ${n} riders within 15 m ahead`);
        if (n >= 3) {
          closeS = s;
          break;
        }
      }
      await context.close();
    }
    if (closeS === null) throw new Error('no candidate place has three riders within 15 m ahead');
    console.log(`close moment: s=${closeS}`);

    const farFile = (v) => resolve(outDir, `look-${v.id}.png`);
    const closeFile = (v) => resolve(outDir, `look-close-${v.id}.png`);
    for (const v of VARIANTS) {
      await shoot(browser, url, FAR_S, v.height, v.model, farFile(v), styleOf(v));
      await shoot(browser, url, closeS, v.height, v.model, closeFile(v), styleOf(v));
    }
    await contactSheet(
      browser,
      farFile,
      `Winters Arcade riders, far, s=${FAR_S} m`,
      cropOf('crop-far', '580,520,240,135'),
      resolve(outDir, `${prefix}-far.png`),
    );
    await contactSheet(
      browser,
      closeFile,
      `Winters Arcade riders, bunch close, s=${closeS} m`,
      cropOf('crop-close', '600,280,200,113'),
      resolve(outDir, `${prefix}-close.png`),
    );
  }

  if (args.includes('--no-cost')) return;
  // Frame cost: the eight combinations interleaved over a few rounds in one browser, so a busy
  // machine slows them together. Headless software rendering: read the ratios, not the ms.
  const samples = new Map();
  for (let round = 0; round < COST_ROUNDS; round++) {
    for (const v of VARIANTS) {
      const gaps = await frameGaps(browser, url, v.height, v.model, styleOf(v));
      samples.set(v.id, [...(samples.get(v.id) ?? []), ...gaps]);
    }
  }
  const base = samples.get('default-360');
  const baseMedian = percentile(base, 0.5);
  const baseP95 = percentile(base, 0.95);
  const rows = [...samples].map(([key, gaps]) => ({
    combo: key,
    frames: gaps.length,
    medianMs: +percentile(gaps, 0.5).toFixed(2),
    p95Ms: +percentile(gaps, 0.95).toFixed(2),
    medianRatio: +(percentile(gaps, 0.5) / baseMedian).toFixed(2),
    p95Ratio: +(percentile(gaps, 0.95) / baseP95).toFixed(2),
  }));
  writeFileSync(resolve(outDir, 'frame-cost.json'), JSON.stringify(rows, null, 2));
  console.log('\ncombo            frames  median ms  p95 ms  median x  p95 x');
  for (const r of rows) {
    console.log(
      `${r.combo.padEnd(16)} ${String(r.frames).padStart(6)} ${String(r.medianMs).padStart(10)} ${String(r.p95Ms).padStart(7)} ${String(r.medianRatio).padStart(9)} ${String(r.p95Ratio).padStart(6)}`,
    );
  }
});
