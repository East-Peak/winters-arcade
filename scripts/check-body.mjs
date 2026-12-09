/* global document, window, getComputedStyle, createImageBitmap, OffscreenCanvas, atob, Blob */
// Checks for the body layer (the pain-cave tunnel and the boost glow): where it mounts, that it
// takes no pointer, that it sits under every panel, and that the middle of the view stays clear.
// usage: npm run build && node scripts/check-body.mjs   (also run by `npm run check:screen`)
// The page is held on a frozen scene with the display pinned (?probe&legs=&stack=), so a
// screenshot with the layer and one without differ only where the layer draws.
import { devices } from 'playwright';
import { waitForBake } from './lib/bake.mjs';
import { createLedger, withBrowserAndServer } from './lib/harness.mjs';
import { mkdir, writeFile } from 'node:fs/promises';

/** The middle of the view that must stay clear, as a share of each side. */
const OUT = process.env.CHECK_OUTPUT_DIR || 'check-output';
const MIDDLE = 0.6;
/** Per-channel difference that counts as "changed" (the frozen scene still shimmers a little). */
const CHANGED = 12;
/** Share of the middle rectangle allowed to differ beyond what two layerless shots differ by. */
const SLACK = 0.002;

const PROFILES = [
  { name: 'desktop 1280x720', options: { viewport: { width: 1280, height: 720 } } },
  { name: 'iPhone 13 landscape', options: devices['iPhone 13 landscape'] },
];

/** The worst cases: empty Legs with three boosts alight (both layers at full), and empty alone. */
const WORST = ['legs=0', 'legs=0.05&stack=3', 'legs=0.05&stack=3&pad=1'];

async function open(browser, url, options, query) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  await page.goto(`${url}?probe&play&s=1300&freeze&seed=1&${query}`);
  await page.waitForFunction(() => (window.__wintersRendered ?? 0) > 20, null, {
    timeout: 60_000,
  });
  // Let the layer's easing settle (it runs on presentation time).
  await page.waitForTimeout(2500);
  // A phone shows its start instruction for a few seconds, in the middle in landscape. It must be
  // gone before the shots: one that expires between the shot with the layer and the shot without
  // reads as the layer drawing over the middle.
  await page.waitForFunction(() => document.querySelector('.wa-hint')?.hidden !== false, null, {
    timeout: 15_000,
  });
  // The ground and scenery away from the start are built in slices after the first frame. On a slow
  // machine a piece that arrives between the two shots reads as the layer drawing over the middle,
  // so the shots wait for all of it (the near pieces must come; the rest get a bounded wait).
  await waitForBake(page, 'the layer shots');
  await page
    .waitForFunction(() => window.__winters?.bakery?.pending === 0, null, { timeout: 90_000 })
    .catch(() => {});
  return { context, page };
}

/** How many pixels in the box differ between two PNGs by more than `CHANGED`, decoded in the page. */
function compare(page, a, b, box, vw) {
  return page.evaluate(
    async ({ a, b, box: cssBox, vw, changed }) => {
      const decode = async (base64) => {
        const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
        const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(bitmap, 0, 0);
        return { data: ctx.getImageData(0, 0, bitmap.width, bitmap.height).data, w: bitmap.width };
      };
      const [pa, pb] = await Promise.all([decode(a), decode(b)]);
      const k = pa.w / vw;
      const box = {
        l: Math.round(cssBox.l * k),
        r: Math.round(cssBox.r * k),
        t: Math.round(cssBox.t * k),
        b: Math.round(cssBox.b * k),
      };
      let diff = 0;
      let total = 0;
      // Where the changed pixels sit (CSS px), so a failure says what part of the screen moved.
      const at = { l: Infinity, t: Infinity, r: -1, b: -1 };
      for (let y = box.t; y < box.b; y++) {
        for (let x = box.l; x < box.r; x++) {
          const i = (y * pa.w + x) * 4;
          const d = Math.max(
            Math.abs(pa.data[i] - pb.data[i]),
            Math.abs(pa.data[i + 1] - pb.data[i + 1]),
            Math.abs(pa.data[i + 2] - pb.data[i + 2]),
          );
          total += 1;
          if (d > changed) {
            diff += 1;
            at.l = Math.min(at.l, x);
            at.r = Math.max(at.r, x);
            at.t = Math.min(at.t, y);
            at.b = Math.max(at.b, y);
          }
        }
      }
      const where =
        diff > 0
          ? `x ${Math.round(at.l / k)}-${Math.round(at.r / k)}, y ${Math.round(at.t / k)}-${Math.round(at.b / k)}`
          : 'nowhere';
      return { diff, total, where };
    },
    { a, b, box, vw, changed: CHANGED },
  );
}

const shot = async (page) => (await page.screenshot({ type: 'png' })).toString('base64');

async function main({ browser, url }) {
  const ledger = createLedger();
  for (const profile of PROFILES) {
    for (const query of WORST) {
      const scope = `${profile.name} ${query}`.slice(0, 18);
      const { context, page } = await open(browser, url, profile.options, query);
      try {
        const facts = await page.evaluate(() => {
          const layer = document.querySelector('.body-layer');
          if (!layer) return { missing: true };
          const z = (el) => Number(getComputedStyle(el).zIndex) || 0;
          const stage = document.querySelector('#stage');
          const hud = document.querySelector('.hud-layer');
          const readouts = document.querySelector('.wr-root');
          const order = [...stage.children];
          return {
            pointer: getComputedStyle(layer).pointerEvents,
            ariaHidden: layer.getAttribute('aria-hidden'),
            shown: getComputedStyle(layer).display !== 'none',
            sibling: layer.parentElement === stage,
            inHud: hud.contains(layer),
            inReadouts: readouts.contains(layer),
            underHud: z(layer) < z(hud),
            underReadouts: z(layer) < z(readouts),
            domBeforePanels: order.indexOf(layer) < order.indexOf(hud),
            vw: window.innerWidth,
            vh: window.innerHeight,
          };
        });
        ledger.check(!facts.missing, scope, 'layer mounted');
        if (facts.missing) continue;
        ledger.check(facts.pointer === 'none', scope, 'takes no pointer', facts.pointer);
        ledger.check(facts.ariaHidden === 'true', scope, 'aria-hidden');
        ledger.check(facts.shown, scope, 'shown while racing');
        ledger.check(
          facts.sibling && !facts.inHud && !facts.inReadouts,
          scope,
          'its own sibling on the stage',
        );
        ledger.check(facts.underHud && facts.underReadouts, scope, 'under the HUD and readouts');

        // The middle stays clear: with and without the layer, the middle matches; the edges do not.
        const box = {
          l: Math.round(facts.vw * (0.5 - MIDDLE / 2)),
          r: Math.round(facts.vw * (0.5 + MIDDLE / 2)),
          t: Math.round(facts.vh * (0.5 - MIDDLE / 2)),
          b: Math.round(facts.vh * (0.5 + MIDDLE / 2)),
        };
        const whole = { l: 0, t: 0, r: facts.vw, b: facts.vh };
        const withLayer = await shot(page);
        await page.addStyleTag({ content: '.body-layer{display:none !important}' });
        const without = await shot(page);
        const again = await shot(page);
        const noise = await compare(page, without, again, box, facts.vw);
        const mid = await compare(page, withLayer, without, box, facts.vw);
        const all = await compare(page, withLayer, without, whole, facts.vw);
        const allowed = noise.diff + SLACK * mid.total;
        ledger.check(
          mid.diff <= allowed,
          scope,
          'middle 60% clear',
          `${mid.diff} of ${mid.total} px changed (allowed ${Math.round(allowed)}) at ${mid.where}; noise at ${noise.where}`,
        );
        if (mid.diff > allowed) {
          // Keep both shots: the pair shows what moved between them.
          const name = `body-${scope.replace(/\W+/g, '-')}-${WORST.indexOf(query)}`;
          await mkdir(OUT, { recursive: true });
          await writeFile(`${OUT}/${name}-with.png`, Buffer.from(withLayer, 'base64'));
          await writeFile(`${OUT}/${name}-without.png`, Buffer.from(without, 'base64'));
        }
        ledger.check(
          all.diff > 0.05 * all.total,
          scope,
          'the layer is really drawn',
          `${all.diff} of ${all.total} px changed`,
        );
      } finally {
        await context.close();
      }
    }
  }
  return ledger;
}

const ledger = await withBrowserAndServer(main);
const failed = ledger.count('FAIL');
console.log(`\n${ledger.count('PASS')} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
