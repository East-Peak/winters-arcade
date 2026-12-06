/* global window, document, requestAnimationFrame */
// The pop-out check: ride each course on the race camera at a fixed step and, at each place, read from the page
// (window.__wintersDebug.objects(), with ?probe) every person, vehicle, building, barrier, lamp and tree near the
// camera: its stable id, kind, which model of it is drawn (near / far / distant / hidden) and where its box falls
// on the canvas. The rules (scripts/lib/popout.mjs, tested) fail on an object that VANISHES while its box is
// still wholly on screen, a FAR model drawn taller on screen than its kind's limit, and a person, vehicle or
// building that FLICKERS between near and far. Reported by course, s and object id.
// usage: npm run check:popout   (builds first)  or  node scripts/check-popout.mjs [--step 5] [--course winters,slice]
//        [--from 0] [--to <lap length - 10>] [--width 960] [--height 540] [--show 40] [--field 20]
import { createLedger, withBrowserAndServer } from './lib/harness.mjs';
import { waitForBake } from './lib/bake.mjs';
import { summary, violations } from './lib/popout.mjs';

const arg = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at >= 0 ? (process.argv[at + 1] ?? fallback) : fallback;
};
const step = Number(arg('step', 5));
const courses = arg('course', 'winters,slice').split(',');
const from = Number(arg('from', 0));
const toArg = arg('to', '');
const width = Number(arg('width', 960));
const height = Number(arg('height', 540));
const show = Number(arg('show', 40));
// `--field 20`: ride with a bigger field (the riders are followed like everything else).
const field = arg('field', '') === '' ? '' : `&field=${arg('field', '')}`;

const ledger = createLedger();
const started = Date.now();

await withBrowserAndServer(async ({ browser, url }) => {
  for (const course of courses) {
    const page = await (await browser.newContext({ viewport: { width, height } })).newPage();
    page.on('pageerror', (e) => ledger.fail(course, 'no page errors', e.message));
    await page.goto(`${url}?probe&play&s=${from}&freeze&seed=1&silent&course=${course}${field}`);
    await page.waitForFunction(() => (window.__wintersRendered ?? 0) >= 6, null, {
      timeout: 90_000,
      polling: 30,
    });
    await waitForBake(page, `${course} at ${from} m`);
    const lap = await page.evaluate(() => window.__winters.course.lapLength);
    const to = toArg === '' ? Math.floor(lap - 10) : Number(toArg);
    const screen = await page.evaluate(() => {
      const canvas = document.querySelector('canvas');
      return { width: canvas.width, height: canvas.height };
    });
    const frames = [];
    for (let s = from; s <= to; s += step) {
      // Move there, then let frames draw until the near models close to the camera are baked (as a rider would find
      // them: the check measures the settled picture, never the moment before the bakery has caught up).
      const objects = await page.evaluate(async (at) => {
        const w = window;
        w.__wintersDebug.seek(at);
        const first = w.__wintersRendered ?? 0;
        for (let i = 0; i < 4000; i++) {
          if (
            (w.__wintersRendered ?? 0) >= first + 3 &&
            (w.__winters?.bakery?.pendingNear ?? 1) === 0
          )
            return w.__wintersDebug.objects();
          await new Promise((r) => requestAnimationFrame(r));
        }
        throw new Error(`the near models were not baked at ${at} m`);
      }, s);
      // Riders are followed to within 60 m of the line: past it the ones already home stand where they finished
      // and the player rides through them (in the game the race ends there and the podium takes over).
      frames.push({
        s,
        objects: s > lap - 60 ? objects.filter((o) => o.kind !== 'riders') : objects,
      });
    }
    const seen = new Set(frames.flatMap((f) => f.objects.map((o) => o.id))).size;
    const found = violations(frames, screen);
    ledger.info(
      course,
      'ridden',
      `${frames.length} places every ${step} m, ${from} to ${to} m, ${seen} objects followed, canvas ${screen.width}x${screen.height}`,
    );
    for (const [kind, k] of [...summary(frames, screen)].sort(
      (a, b) => b[1].objects - a[1].objects,
    )) {
      ledger.info(
        course,
        `  ${kind}`,
        `${k.objects} objects; sightings near ${k.near}, far ${k.far}, hidden ${k.hidden}; tallest far ${Math.round(k.tallestFar)} px`,
      );
    }
    for (const rule of ['vanished', 'far-but-tall', 'flicker']) {
      const mine = found.filter((v) => v.rule === rule);
      ledger.check(
        mine.length === 0,
        course,
        `no ${rule}`,
        mine.length === 0 ? '0' : `${mine.length}`,
      );
      for (const v of mine.slice(0, show)) {
        ledger.fail(course, `  ${rule}`, `s=${v.s} m  ${v.kind}  ${v.id}  ${v.detail}`);
      }
      if (mine.length > show)
        ledger.info(course, `  ${rule}`, `... and ${mine.length - show} more`);
    }
    await page.context().close();
  }
});

console.log(
  `${ledger.count('PASS')} pass, ${ledger.count('FAIL')} fail (${Math.round((Date.now() - started) / 1000)} s)`,
);
process.exit(ledger.count('FAIL') > 0 ? 1 : 0);
