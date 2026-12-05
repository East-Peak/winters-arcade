/* global window */
// Frame budget: what one frame costs the GPU, at every 20 m of the lap, with the whole field in view.
// Triangles and draw calls come from the renderer's own count (the probe's `frame`). A 100 m step
// missed a 120k peak in the small valley once; the 20 m step does not.
// usage: npm run check:budget   (builds first; serves dist/ with `vite preview`)
//        node scripts/check-budget.mjs [--step 20] [--from 0] [--to 5990] [--course winters] [--field 20]
import { createLedger, withBrowserAndServer } from './lib/harness.mjs';
import { waitForBake } from './lib/bake.mjs';

/**
 * The most triangles and draw calls one frame may cost, anywhere on the lap. The triangle limit is a tripwire
 * only (detail comes first; a performance pass trims later); the call limit still holds.
 */
const MAX_TRIANGLES = 200_000;
const MAX_CALLS = 345;

const arg = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at >= 0 ? (process.argv[at + 1] ?? fallback) : fallback;
};
const step = Number(arg('step', 20));
const from = Number(arg('from', 0));
const to = Number(arg('to', 5990));
const course = arg('course', 'winters');
// `--field 20`: the same budget with a bigger field on the road.
const field = arg('field', '') === '' ? '' : `&field=${arg('field', '')}`;

const ledger = createLedger();

await withBrowserAndServer(async ({ browser, url }) => {
  const page = await (
    await browser.newContext({ viewport: { width: 1280, height: 720 } })
  ).newPage();
  page.on('pageerror', (e) => ledger.fail('page', 'no page errors', e.message));
  const worst = { triangles: { at: 0, n: 0 }, calls: { at: 0, n: 0 } };
  // The frame with the most people in it (near and far), and what they cost: the crowd's own worst case.
  const crowd = { at: 0, n: 0, kinds: {} };
  let looked = 0;
  for (let s = from; s <= to; s += step) {
    await page.goto(`${url}?probe&play&s=${s}&freeze&seed=1&silent&course=${course}${field}`);
    await page.waitForFunction(() => (window.__wintersRendered ?? 0) >= 6, null, {
      timeout: 90_000,
      polling: 30,
    });
    await waitForBake(page, `${s} m`);
    const frame = await page.evaluate(() => window.__winters.frame);
    looked++;
    if (frame.triangles > worst.triangles.n) {
      worst.triangles = { at: s, n: frame.triangles };
      worst.breakdown = await page.evaluate(() => window.__winters.breakdown);
    }
    if (frame.calls > worst.calls.n) worst.calls = { at: s, n: frame.calls };
    const kinds = await page.evaluate(() => window.__winters.breakdown);
    const people = Object.entries(kinds).filter(([k]) => k.startsWith('people'));
    const n = people.reduce((a, [, v]) => a + v, 0);
    if (n > crowd.n) Object.assign(crowd, { at: s, n, kinds: Object.fromEntries(people) });
  }
  ledger.info('budget', 'places looked at', `${looked} (every ${step} m, ${from} to ${to})`);
  // Where the worst frame's triangles are, by kind, biggest first.
  for (const [kind, n] of Object.entries(worst.breakdown ?? {}).sort((a, b) => b[1] - a[1])) {
    ledger.info('budget', `  ${kind}`, `${n}`);
  }
  ledger.info(
    'budget',
    'most people in a frame',
    `${crowd.n} triangles at ${crowd.at} m (${Object.entries(crowd.kinds)
      .map(([k, v]) => `${k} ${v}`)
      .join(', ')})`,
  );
  ledger.check(
    worst.triangles.n <= MAX_TRIANGLES,
    'budget',
    'triangles in one frame',
    `worst ${worst.triangles.n} at ${worst.triangles.at} m (limit ${MAX_TRIANGLES})`,
  );
  ledger.check(
    worst.calls.n <= MAX_CALLS,
    'budget',
    'draw calls in one frame',
    `worst ${worst.calls.n} at ${worst.calls.at} m (limit ${MAX_CALLS})`,
  );
});

console.log(`${ledger.count('PASS')} pass, ${ledger.count('FAIL')} fail`);
process.exit(ledger.count('FAIL') > 0 ? 1 : 0);
