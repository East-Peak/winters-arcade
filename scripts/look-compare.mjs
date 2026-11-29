/* global window, document, requestAnimationFrame */
// Look comparison (display only, not part of any check): the frame resolution (?res=) crossed with
// the rider model (?riders=fine), at two frozen moments, plus the frame cost of each combination.
// usage: npm run build && node scripts/look-compare.mjs <out-dir> [--close-s=<metres>] [--no-cost | --cost-only] [--rounds=<n>]
// Writes look-res<H>-<default|fine>.png (the far moment), look-close-res<H>-<model>.png (a bunch
// close to the camera), contact-far.png, contact-close.png and frame-cost.json into <out-dir>.
import { devices } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { withBrowserAndServer } from './lib/harness.mjs';

const args = process.argv.slice(2);
const outDir = resolve(args.find((a) => !a.startsWith('--')) ?? 'look');
const flag = (name) => args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
mkdirSync(outDir, { recursive: true });

const HEIGHTS = [360, 480, 540, 720];
const MODELS = ['default', 'fine'];
const FAR_S = 1300;
const VIEWPORT = { width: 1280, height: 720 };
/** Candidate places to look for a bunch close to the camera, metres into the race. */
const CLOSE_CANDIDATES = [150, 300, 450, 600, 800, 1000, 1500, 1800, 2200, 2600, 3000];
const COST_SECONDS = 5;
const COST_ROUNDS = Number(args.find((a) => a.startsWith('--rounds='))?.split('=')[1]) || 2;
const CPU_RATE = 4;

const query = (s, height, model, extra = '') =>
  `?probe&play&s=${s}&freeze&seed=1&silent&res=${height}${model === 'fine' ? '&riders=fine' : ''}${extra}`;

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

async function shoot(browser, url, s, height, model, file) {
  const context = await browser.newContext({ viewport: VIEWPORT });
  try {
    const page = await context.newPage();
    await page.goto(url + query(s, height, model));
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
async function frameGaps(browser, url, height, model) {
  const context = await browser.newContext(devices['iPhone 13']);
  try {
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_RATE });
    await page.goto(
      `${url}?probe&play&s=${FAR_S}&seed=1&silent&res=${height}${model === 'fine' ? '&riders=fine' : ''}`,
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

/** One contact sheet: a 4 by 2 grid (columns the heights, rows the models), each cell labelled. */
async function contactSheet(browser, files, title, out) {
  const cells = MODELS.flatMap((model) =>
    HEIGHTS.map((h) => {
      const src = pathToFileURL(files(h, model)).href;
      return `<figure><img src="${src}"><figcaption>${h}p internal, ${model} riders${
        h === 360 && model === 'default' ? ' (today)' : ''
      }</figcaption></figure>`;
    }),
  );
  const html = `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;background:#15141a;color:#fff;font:600 22px/1 system-ui,sans-serif}
    h1{margin:0;padding:14px 18px;font-size:22px}
    .grid{display:grid;grid-template-columns:repeat(4,960px);gap:6px;padding:0 6px 6px}
    figure{margin:0;position:relative}
    img{display:block;width:960px;height:540px}
    figcaption{position:absolute;left:0;top:0;padding:8px 12px;background:rgba(0,0,0,.72)}
  </style><h1>${title}</h1><div class="grid">${cells.join('')}</div>`;
  const context = await browser.newContext({ viewport: { width: 3870, height: 1200 } });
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

    const farFile = (h, m) => resolve(outDir, `look-res${h}-${m}.png`);
    const closeFile = (h, m) => resolve(outDir, `look-close-res${h}-${m}.png`);
    for (const model of MODELS) {
      for (const h of HEIGHTS) {
        await shoot(browser, url, FAR_S, h, model, farFile(h, model));
        await shoot(browser, url, closeS, h, model, closeFile(h, model));
      }
    }
    await contactSheet(
      browser,
      farFile,
      `Winters Arcade look options, s=${FAR_S} m`,
      resolve(outDir, 'contact-far.png'),
    );
    await contactSheet(
      browser,
      closeFile,
      `Winters Arcade look options, bunch close, s=${closeS} m`,
      resolve(outDir, 'contact-close.png'),
    );
  }

  if (args.includes('--no-cost')) return;
  // Frame cost: the eight combinations interleaved over a few rounds in one browser, so a busy
  // machine slows them together. Headless software rendering: read the ratios, not the ms.
  const samples = new Map();
  for (let round = 0; round < COST_ROUNDS; round++) {
    for (const model of MODELS) {
      for (const h of HEIGHTS) {
        const key = `${h}/${model}`;
        const gaps = await frameGaps(browser, url, h, model);
        samples.set(key, [...(samples.get(key) ?? []), ...gaps]);
      }
    }
  }
  const base = samples.get('360/default');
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
