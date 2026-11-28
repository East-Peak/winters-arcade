/* global window, document, requestAnimationFrame, performance */
// The body layer's cost: frame times with the effect ON against the same page with it OFF, at the
// worst case, moving (the race runs, the heart beats, every layer is lit), with the slow tail.
// check-load.mjs compares the two courses with each other, which an equally expensive effect on
// both would pass; this compares the effect with itself removed.
// usage: npm run build && node scripts/check-body-load.mjs   (also run by `npm run check:load`)
// SwiftShader draws the 3D view on the CPU, so absolute frame times are not a phone's; the
// ratio between the two states is what counts. On and off alternate, so drift cancels.
import { devices } from 'playwright';
import { createLedger, withBrowserAndServer } from './lib/harness.mjs';

const ROUNDS = 3;
const WARM_MS = 3000;
const SAMPLE_MS = 8000;
/** Worst case: empty Legs, three boosts alight, the heart going (push pinned as burning). */
const QUERY = 'probe&play&s=1300&seed=1&legs=0.03&stack=3&burn=1';
/** "Off" is not a hidden layer: ?nobody leaves out the controller, its paint and its race hook. */
const OFF = '&nobody=1';
/** The effect may cost at most this much more per frame on average, and at the 99th percentile. */
const MEAN_LIMIT = 1.15;
const P99_LIMIT = 1.3;

const PROFILES = [
  { name: 'iPhone 13 landscape', options: devices['iPhone 13 landscape'], judged: true },
  { name: 'desktop 1280x720', options: { viewport: { width: 1280, height: 720 } }, judged: false },
];

const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];

async function sample(browser, url, options, off) {
  const context = await browser.newContext(options);
  try {
    const page = await context.newPage();
    await page.goto(`${url}?${QUERY}${off ? OFF : ''}`);
    await page.waitForFunction(() => (window.__wintersRendered ?? 0) > 10, null, {
      timeout: 60_000,
    });
    // The off page must really have no body path: no layer in the document.
    const layers = await page.evaluate(() => document.querySelectorAll('.body-layer').length);
    if (layers !== (off ? 0 : 1)) throw new Error(`body layer count ${layers} (off=${off})`);
    await page.waitForTimeout(WARM_MS);
    return await page.evaluate(
      (ms) =>
        new Promise((resolve) => {
          const gaps = [];
          let last = performance.now();
          const end = last + ms;
          const tick = (now) => {
            gaps.push(now - last);
            last = now;
            if (now < end) requestAnimationFrame(tick);
            else resolve(gaps);
          };
          requestAnimationFrame(tick);
        }),
      SAMPLE_MS,
    );
  } finally {
    await context.close();
  }
}

function summarize(gaps) {
  const sorted = [...gaps].sort((a, b) => a - b);
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  return {
    frames: gaps.length,
    mean,
    p95: pct(sorted, 0.95),
    p99: pct(sorted, 0.99),
    max: sorted[sorted.length - 1],
    slow: gaps.filter((g) => g > 50).length,
  };
}

const fmt = (s) =>
  `mean ${s.mean.toFixed(1)} ms, p95 ${s.p95.toFixed(1)}, p99 ${s.p99.toFixed(1)}, max ${s.max.toFixed(0)}, ${s.slow}/${s.frames} over 50 ms`;

async function main({ browser, url }) {
  const ledger = createLedger();
  for (const profile of PROFILES) {
    const on = [];
    const off = [];
    for (let round = 0; round < ROUNDS; round++) {
      // Alternate the order so a warming machine does not favor one side.
      const order = round % 2 === 0 ? [true, false] : [false, true];
      for (const isOff of order) {
        const gaps = await sample(browser, url, profile.options, isOff);
        (isOff ? off : on).push(...gaps);
      }
    }
    const a = summarize(on);
    const b = summarize(off);
    ledger.info(profile.name, 'effect on', fmt(a));
    ledger.info(profile.name, 'effect off', fmt(b));
    const meanRatio = a.mean / b.mean;
    const tailRatio = a.p99 / b.p99;
    const detail = `mean x${meanRatio.toFixed(3)}, p99 x${tailRatio.toFixed(3)}`;
    if (profile.judged) {
      ledger.check(meanRatio <= MEAN_LIMIT, profile.name, 'on/off mean frame time', detail);
      ledger.check(tailRatio <= P99_LIMIT, profile.name, 'on/off slow tail (p99)', detail);
    } else {
      ledger.info(profile.name, 'on/off (not judged)', detail);
    }
  }
  return ledger;
}

const ledger = await withBrowserAndServer(main);
const failed = ledger.count('FAIL');
console.log(`\n${ledger.count('PASS')} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
