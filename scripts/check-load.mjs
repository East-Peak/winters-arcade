/* global document, window, performance, setInterval, URL, requestAnimationFrame */
// Load budgets: actual cold menu + first-picker downloads and first frame on throttled "Fast 4G".
// Total dist includes deferred courses and is reported separately, not mistaken for a cold download.
// usage: npm run check:load   (builds first; serves dist/ with `vite preview`)
import { startupSnapshot } from './lib/load-timing.mjs';
import { devices } from 'playwright';
import { existsSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { createLedger, withBrowserAndServer } from './lib/harness.mjs';
import {
  initialLoadFiles,
  LIMIT,
  measureDist,
  requestedDistSize,
  serverResponseSize,
} from './lib/size.mjs';

// The commonly cited "Fast 4G" preset (Lighthouse/DevTools-style), plus a 4x CPU slowdown.
const NET = {
  latency: 170,
  downloadThroughput: (9 * 1024 * 1024) / 8,
  uploadThroughput: (1.5 * 1024 * 1024) / 8,
};
// Informational second pass: the commonly cited "Slow 4G" preset.
const SLOW_NET = {
  latency: 150,
  downloadThroughput: (1.6 * 1024 * 1024) / 8,
  uploadThroughput: (750 * 1024) / 8,
};
const CPU_RATE = 4;
const DEVICE = devices['iPhone 13']; // viewport, DPR, UA, touch: what a phone actually loads
const FIRST_FRAME_BUDGET_MS = 3000;
// The full lap's scene (ground, road, scenery) is built inside that first frame, on the throttled
// phone: it may take at most half of the budget, so the rest is still for everything else.
const LAP_BUILD_BUDGET_MS = FIRST_FRAME_BUDGET_MS / 2;
// Frame time on the full lap, sampled at five points round it, against the slice's, in one run.
const FRAME_RATIO_BUDGET = 1.3;
const LAP_POINTS = [0.1, 0.3, 0.5, 0.7, 0.9];
const RUNS = 3;

const ledger = createLedger();

// ---- Size ----
const { rows, total } = measureDist('dist');
const initial = new Set(initialLoadFiles('dist'));
const initialGz = rows.filter((r) => initial.has(r.file)).reduce((n, r) => n + r.gz, 0);
ledger.info('size', 'dist gzipped total (including deferred courses)', `${total} B`);
ledger.info(
  'size',
  'HTML-linked files gzipped',
  `${initialGz} B in ${initial.size} files: ${[...initial].join(', ')}`,
);
ledger.info('size', 'files not linked in HTML gzipped', `${total - initialGz} B`);
if (existsSync('dist-artifact/page.html')) {
  const artifact = gzipSync(readFileSync('dist-artifact/page.html')).length;
  ledger.info(
    'size',
    'single-file artifact (page.html) gzipped',
    `${artifact} B (limit ${LIMIT}; from the last build:artifact, may be stale)`,
  );
}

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
    const b = document.querySelector('button.race-play');
    const r = b?.getBoundingClientRect();
    if (r && r.width > 0 && r.height > 0) window.__t.button = performance.now();
  }, 10);
}

async function measure(browser, url, { blockFonts, net = NET, label }) {
  const context = await browser.newContext(DEVICE); // fresh context: cold cache
  try {
    const page = await context.newPage();
    const requested = new Set();
    const serverResponses = [];
    page.on('response', (response) => {
      const pending = serverResponseSize(response, url);
      void pending.catch(() => undefined); // observed below after the page settles
      serverResponses.push(pending);
    });
    page.on('request', (request) => requested.add(request.url()));
    if (blockFonts) await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await page.addInitScript(installFrameProbe);
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, ...net });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_RATE });
    await page.goto(url, { waitUntil: 'commit' });
    await page.waitForFunction(() => window.__t?.frame !== null, null, {
      timeout: 60_000,
      polling: 50,
    });
    const timing = await page.evaluate(() => ({
      frame: window.__t.frame,
      entries: performance.getEntries().map((entry) => entry.toJSON()),
    }));
    ledger.info(
      'first-frame',
      `startup ${label}`,
      JSON.stringify(startupSnapshot(timing.entries, timing.frame)),
    );
    await page.locator('[data-menu-id="single-race"]').click();
    await page.waitForFunction(() => window.__t?.button !== null);
    const t = await page.evaluate(() => ({
      ...window.__t,
      js: performance
        .getEntriesByType('resource')
        .filter((e) => /\.js(\?|$)/.test(e.name))
        .map((e) => ({
          name: e.name,
          duration: e.duration,
          bytes: e.transferSize || e.encodedBodySize,
        }))
        .sort((a, b) => b.bytes - a.bytes)[0],
      fonts: performance
        .getEntriesByType('resource')
        .filter((e) => /fonts\.(googleapis|gstatic)\.com/.test(e.name))
        .map((e) => ({ host: new URL(e.name).host, end: Math.round(e.responseEnd) })),
    }));
    await page
      .locator('.race-outline[data-ready="true"]')
      .waitFor({ state: 'visible', timeout: 15_000 });
    // Include late initialization and the first picker, not just the HTML-linked boot stub.
    await page.waitForLoadState('networkidle', { timeout: 15_000 });
    const served = (await Promise.all(serverResponses)).filter(Boolean);
    const download = requestedDistSize([...rows, ...served], [...requested], url);
    ledger.check(
      download.total < LIMIT,
      'size',
      'cold menu + picker downloads gzipped',
      `${download.total} B (must be < ${LIMIT}); ${download.files.length} files`,
    );
    ledger.info('size', 'requested dist files', download.files.join(', '));
    return t;
  } finally {
    await context.close();
  }
}

/** Loads `?probe` on a course and waits until its scene is built and the frame is being drawn. */
async function loadCourse(page, url, course, extra = '') {
  await page.goto(`${url}?probe&silent&course=${course}${extra}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__winters?.scene && window.__wintersRendered >= 1, null, {
    timeout: 60_000,
    polling: 50,
  });
  return page.evaluate(() => window.__winters);
}

/** Median time between frames over `frames` frames, after the page has had a moment to settle. */
async function medianFrameMs(page, frames = 90) {
  await page.waitForTimeout(500);
  // The page's own count of frames drawn without error must keep rising while we time it.
  const before = await page.evaluate(() => window.__wintersRendered);
  const median = await page.evaluate(
    (n) =>
      new Promise((resolve) => {
        const stamps = [];
        const tick = (t) => {
          stamps.push(t);
          if (stamps.length > n) {
            const gaps = stamps.slice(1).map((x, i) => x - stamps[i]);
            resolve(gaps.sort((x, y) => x - y)[Math.floor(gaps.length / 2)]);
          } else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    frames,
  );
  const after = await page.evaluate(() => window.__wintersRendered);
  if (!(after - before >= frames / 2)) {
    throw new Error(`rendering stopped: ${after - before} frames drawn while ${frames} were timed`);
  }
  return median;
}

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

await withBrowserAndServer(async ({ browser, url }) => {
  const table = [];
  for (const [label, blockFonts] of [
    ['live fonts', false],
    ['fonts blocked', true],
  ]) {
    const runs = [];
    for (let i = 0; i < RUNS; i++)
      runs.push(await measure(browser, url, { blockFonts, label: `${label} ${i + 1}/${RUNS}` }));
    const buttons = runs.map((r) => Math.round(r.button));
    const frames = runs.map((r) => Math.round(r.frame));
    table.push({ label, buttons, frames, fonts: runs[0].fonts, js: runs.map((r) => r.js) });
  }
  const live = table[0];
  const blocked = table[1];
  console.log(
    `\nDevice: iPhone 13 profile. Throttle: ${NET.latency} ms latency, ${(NET.downloadThroughput * 8) / 1048576} Mbit/s down, ${(NET.uploadThroughput * 8) / 1048576} Mbit/s up, CPU ${CPU_RATE}x slower, cold cache, ${RUNS} runs each (ms from navigation start)`,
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
  const worst = Math.max(...live.frames);
  ledger.info(
    'first-frame',
    'start button visible',
    `median ${median(live.buttons)} ms (live fonts), ${median(blocked.buttons)} ms (fonts blocked)`,
  );
  ledger.check(
    worst <= FIRST_FRAME_BUDGET_MS,
    'first-frame',
    `canvas non-blank frame (${DEVICE.viewport.width}x${DEVICE.viewport.height} iPhone 13)`,
    `WORST of ${RUNS} ${worst} ms, median ${median(live.frames)} ms, budget ${FIRST_FRAME_BUDGET_MS} ms (runs ${live.frames.join(', ')})`,
  );
  // Did the throttle really apply? The main JS chunk cannot arrive faster than latency + size / bandwidth.
  const slowest = live.js.filter(Boolean);
  const expected = NET.latency + ((slowest[0]?.bytes ?? 0) * 1000) / NET.downloadThroughput;
  const fastest = Math.min(...slowest.map((j) => j.duration));
  ledger.check(
    slowest.length === RUNS && fastest >= 0.9 * expected,
    'first-frame',
    'throttle took effect',
    slowest.length
      ? `main chunk ${slowest[0].name.split('/').pop()} ${slowest[0].bytes} B took >= ${Math.round(fastest)} ms; floor at ${NET.latency} ms RTT + 9 Mbit/s is ${Math.round(expected)} ms${fastest >= 0.9 * expected ? '' : ' -- THROTTLE NOT APPLIED'}`
      : 'no JS resource timing found -- THROTTLE NOT APPLIED',
  );
  const delta = median(live.frames) - median(blocked.frames);
  ledger.info(
    'first-frame',
    'waits on Google Fonts?',
    `${delta > 100 ? 'YES' : 'no'}: first frame ${delta >= 0 ? '+' : ''}${delta} ms with live fonts vs blocked; font requests ended at ${JSON.stringify(live.fonts)} (fonts are injected by JS and never block the first frame if this is ~0)`,
  );
  const slow = await measure(browser, url, {
    blockFonts: false,
    label: 'Slow 4G 1/1',
    net: SLOW_NET,
  });
  ledger.info(
    'first-frame',
    'Slow 4G (informational)',
    `${Math.round(slow.frame)} ms to first frame, start button ${Math.round(slow.button)} ms (${SLOW_NET.latency} ms RTT, 1.6 Mbit/s down, 750 kbit/s up, CPU ${CPU_RATE}x, 1 run)`,
  );

  // ---- The full lap loads and draws ----
  // Ready means the scene for that course is built, not just that some frame was drawn.
  {
    const context = await browser.newContext(DEVICE);
    try {
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_RATE });
      const w = await loadCourse(page, url, 'winters');
      ledger.check(
        w.courseId === 'winters' && w.scene?.course === 'winters',
        'full-lap',
        'winters scene confirmed ready',
        `probe course ${w.courseId}, scene built for ${w.scene?.course}`,
      );
      ledger.check(
        w.scene.ms <= LAP_BUILD_BUDGET_MS,
        'full-lap',
        'scene build time (CPU 4x slower)',
        `${Math.round(w.scene.ms)} ms, budget ${LAP_BUILD_BUDGET_MS} ms`,
      );
    } finally {
      await context.close();
    }
  }
  {
    // Frame time at five points round each course, one course then the other at each point, in the
    // same browser: a busy machine slows both together. The page's frame time is the median gap.
    const context = await browser.newContext(DEVICE);
    try {
      const page = await context.newPage();
      const pageErrors = [];
      page.on('pageerror', (e) => pageErrors.push(e.message));
      page.on('console', (m) => m.type() === 'error' && pageErrors.push(m.text()));
      const lengths = {};
      for (const course of ['slice', 'winters']) {
        lengths[course] = (await loadCourse(page, url, course, '&freeze')).course.raceDistance;
      }
      const times = { slice: [], winters: [] };
      for (const f of LAP_POINTS) {
        for (const course of ['slice', 'winters']) {
          await loadCourse(page, url, course, `&play&freeze&s=${Math.round(lengths[course] * f)}`);
          times[course].push(await medianFrameMs(page));
        }
      }
      const mean = (xs) => xs.reduce((x, y) => x + y, 0) / xs.length;
      for (const course of ['slice', 'winters']) {
        ledger.info(
          'full-lap',
          `${course} frame time at 5 points`,
          `${times[course].map((t) => t.toFixed(1)).join(', ')} ms, mean ${mean(times[course]).toFixed(1)} ms`,
        );
      }
      // Each of the five places must hold the budget: a bad place is not averaged away.
      const ratios = times.winters.map((t, i) => t / times.slice[i]);
      const worst = Math.max(...ratios);
      ledger.check(
        worst <= FRAME_RATIO_BUDGET,
        'full-lap',
        'frame time, winters vs slice, at every place',
        `worst ${worst.toFixed(2)}x (budget ${FRAME_RATIO_BUDGET}x each); per place ${ratios.map((r) => r.toFixed(2)).join(', ')}`,
      );
      ledger.check(
        pageErrors.length === 0,
        'full-lap',
        'no page errors while sampling',
        pageErrors.length ? pageErrors.slice(0, 2).join(' | ') : '0 errors',
      );
    } finally {
      await context.close();
    }
  }
});

const fail = ledger.count('FAIL');
console.log(`\n${ledger.count('PASS')} pass, ${fail} fail`);
process.exit(fail > 0 ? 1 : 0);
