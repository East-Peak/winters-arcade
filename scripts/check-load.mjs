/* global document, window, performance, setInterval, URL */
// Load-budget checks: gzipped size of dist/ and time to first frame on throttled "Fast 4G".
// usage: npm run check:load   (builds first; serves dist/ with `vite preview`)
import { createLedger, withBrowserAndServer } from './lib/harness.mjs';
import { initialLoadFiles, LIMIT, measureDist } from './lib/size.mjs';

// The commonly cited "Fast 4G" preset (Lighthouse/DevTools-style), plus a 4x CPU slowdown.
const NET = {
  latency: 170,
  downloadThroughput: (9 * 1024 * 1024) / 8,
  uploadThroughput: (1.5 * 1024 * 1024) / 8,
};
const CPU_RATE = 4;
const FIRST_FRAME_BUDGET_MS = 3000;
const RUNS = 3;

const ledger = createLedger();

// ---- Size ----
const { rows, total } = measureDist('dist');
const initial = new Set(initialLoadFiles('dist'));
const initialGz = rows.filter((r) => initial.has(r.file)).reduce((n, r) => n + r.gz, 0);
ledger.check(total < LIMIT, 'size', 'dist gzipped total', `${total} B (< ${LIMIT})`);
ledger.info(
  'size',
  'initial load gzipped',
  `${initialGz} B in ${initial.size} files: ${[...initial].join(', ')}`,
);
ledger.info('size', 'lazy chunks gzipped', `${total - initialGz} B`);

/** Runs in the page at document start: stamps the first moment the start button and a non-flat canvas frame exist. */
function installFrameProbe() {
  window.__t = { button: null, frame: null };
  const sample = document.createElement('canvas');
  sample.width = sample.height = 8;
  const sctx = sample.getContext('2d', { willReadFrequently: true });
  const raf = window.requestAnimationFrame.bind(window);
  // Sample right after the app's own frame callback, while the WebGL drawing buffer is still valid.
  window.requestAnimationFrame = (cb) =>
    raf((t) => {
      cb(t);
      const view = document.getElementById('view');
      if (window.__t.frame === null && view && view.width > 0) {
        sctx.clearRect(0, 0, 8, 8);
        sctx.drawImage(view, 0, 0, 8, 8);
        const d = sctx.getImageData(0, 0, 8, 8).data;
        let lo = 255;
        let hi = 0;
        let opaque = 0;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] > 0) opaque++;
          for (let c = 0; c < 3; c++) {
            lo = Math.min(lo, d[i + c]);
            hi = Math.max(hi, d[i + c]);
          }
        }
        if (opaque > 0 && hi - lo > 12) window.__t.frame = performance.now();
      }
    });
  setInterval(() => {
    if (window.__t.button !== null) return;
    const b = [...document.querySelectorAll('button')].find((x) =>
      /tap to race/i.test(x.textContent),
    );
    const r = b?.getBoundingClientRect();
    if (r && r.width > 0 && r.height > 0) window.__t.button = performance.now();
  }, 10);
}

async function measure(browser, url, { blockFonts }) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 810 } }); // fresh context: cold cache
  try {
    const page = await context.newPage();
    if (blockFonts) await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await page.addInitScript(installFrameProbe);
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, ...NET });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_RATE });
    await page.goto(url, { waitUntil: 'commit' });
    await page.waitForFunction(() => window.__t?.frame !== null, null, {
      timeout: 60_000,
      polling: 50,
    });
    const t = await page.evaluate(() => ({
      ...window.__t,
      fonts: performance
        .getEntriesByType('resource')
        .filter((e) => /fonts\.(googleapis|gstatic)\.com/.test(e.name))
        .map((e) => ({ host: new URL(e.name).host, end: Math.round(e.responseEnd) })),
    }));
    return t;
  } finally {
    await context.close();
  }
}

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

await withBrowserAndServer(async ({ browser, url }) => {
  const table = [];
  for (const [label, blockFonts] of [
    ['live fonts', false],
    ['fonts blocked', true],
  ]) {
    const runs = [];
    for (let i = 0; i < RUNS; i++) runs.push(await measure(browser, url, { blockFonts }));
    const buttons = runs.map((r) => Math.round(r.button));
    const frames = runs.map((r) => Math.round(r.frame));
    table.push({ label, buttons, frames, fonts: runs[0].fonts });
  }
  const live = table[0];
  const blocked = table[1];
  console.log(
    `\nThrottle: ${NET.latency} ms latency, ${(NET.downloadThroughput * 8) / 1048576} Mbit/s down, ${(NET.uploadThroughput * 8) / 1048576} Mbit/s up, CPU ${CPU_RATE}x slower, cold cache, ${RUNS} runs each (ms from navigation start)`,
  );
  console.log(
    'variant'.padEnd(15),
    'start button (runs)'.padEnd(26),
    'first frame (runs)'.padEnd(26),
    'median frame',
  );
  for (const r of table) {
    console.log(
      r.label.padEnd(15),
      r.buttons.join(', ').padEnd(26),
      r.frames.join(', ').padEnd(26),
      median(r.frames),
    );
  }
  console.log('');
  const frame = median(live.frames);
  ledger.info(
    'first-frame',
    'start button visible',
    `median ${median(live.buttons)} ms (live fonts), ${median(blocked.buttons)} ms (fonts blocked)`,
  );
  ledger.check(
    frame <= FIRST_FRAME_BUDGET_MS,
    'first-frame',
    'canvas non-blank frame',
    `median ${frame} ms of ${FIRST_FRAME_BUDGET_MS} ms budget (runs ${live.frames.join(', ')})`,
  );
  const delta = median(live.frames) - median(blocked.frames);
  ledger.info(
    'first-frame',
    'waits on Google Fonts?',
    `${delta > 100 ? 'YES' : 'no'}: first frame ${delta >= 0 ? '+' : ''}${delta} ms with live fonts vs blocked; font requests ended at ${JSON.stringify(live.fonts)} (app waits at most 1200 ms for the banner face)`,
  );
});

const fail = ledger.count('FAIL');
console.log(`\n${ledger.count('PASS')} pass, ${fail} fail`);
process.exit(fail > 0 ? 1 : 0);
