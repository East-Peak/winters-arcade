/* global window, document */
// Ride sheets: the whole lap as contact sheets, so what looks wrong anywhere can be seen without
// riding it. The race camera every 40 m, and a side-on view of the road every 200 m, each frame
// labeled with its distance, twelve to a sheet (3 across), the HUD off.
// usage: node scripts/ride-sheets.mjs --out <dir> [--step 40] [--side 200] [--per 12] [--to 5990] [--course winters]
//        (needs dist/: `npm run build` first)
import { mkdirSync, rmSync } from 'node:fs';
import { createLedger, withBrowserAndServer } from './lib/harness.mjs';
import { waitForBake } from './lib/bake.mjs';

const arg = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at >= 0 ? (process.argv[at + 1] ?? fallback) : fallback;
};
const out = arg('out', 'ride-sheets');
const step = Number(arg('step', 40));
const sideStep = Number(arg('side', 200));
const per = Number(arg('per', 12));
const to = Number(arg('to', 5990));
const course = arg('course', 'winters');
const COLUMNS = 3;
const SHOT = { width: 1120, height: 630 };
const THUMB = { width: 744, height: 419 };

mkdirSync(out, { recursive: true });
const ledger = createLedger();

const places = (every) => Array.from({ length: Math.floor(to / every) + 1 }, (_, i) => i * every);

/** One label and one picture per place, in order; returns the PNG bytes. */
async function frames(page, url, view, list) {
  const shots = [];
  for (const s of list) {
    await page.goto(`${url}?probe&play&s=${s}&freeze&seed=1&silent&course=${course}${view}`);
    await page.waitForFunction(() => (window.__wintersRendered ?? 0) >= 6, null, {
      timeout: 90_000,
      polling: 30,
    });
    await waitForBake(page, `${s} m`);
    // The clean view: only the canvas, none of the HUD, minimap or panels over it.
    await page.addStyleTag({ content: '#stage > :not(canvas) { display: none !important; }' });
    shots.push({
      s,
      png: (await page.screenshot({ type: 'jpeg', quality: 88 })).toString('base64'),
    });
  }
  return shots;
}

/** Lay `shots` out as a labeled grid and save it as one PNG. */
async function sheet(browser, shots, file, title) {
  const rows = Math.ceil(shots.length / COLUMNS);
  const page = await (
    await browser.newContext({
      viewport: { width: COLUMNS * (THUMB.width + 8) + 8, height: rows * (THUMB.height + 30) + 44 },
    })
  ).newPage();
  const cells = shots
    .map(
      (shot) =>
        `<figure><img src="data:image/jpeg;base64,${shot.png}" width="${THUMB.width}" height="${THUMB.height}"><figcaption>${shot.s} m</figcaption></figure>`,
    )
    .join('');
  await page.setContent(
    `<style>body{margin:0;background:#15181c;color:#e8e6df;font:600 15px system-ui}
h1{margin:0;padding:10px 8px 8px;font-size:16px}
main{display:grid;grid-template-columns:repeat(${COLUMNS},${THUMB.width}px);gap:0 8px;padding:0 8px}
figure{margin:0 0 6px}img{display:block}figcaption{padding:3px 2px;font-size:14px}</style>
<h1>${title}</h1><main>${cells}</main>`,
  );
  await page.waitForFunction(() => [...document.images].every((i) => i.complete));
  await page.screenshot({ path: file, fullPage: true });
  await page.context().close();
}

await withBrowserAndServer(async ({ browser, url }) => {
  const page = await (await browser.newContext({ viewport: SHOT })).newPage();
  page.on('pageerror', (e) => ledger.fail('page', 'no page errors', e.message));
  for (const [name, view, every] of [
    ['race', '', step],
    ['side', '&cam=side', sideStep],
  ]) {
    const list = places(every);
    const shots = await frames(page, url, view, list);
    for (let i = 0; i < shots.length; i += per) {
      const part = shots.slice(i, i + per);
      const file = `${out}/${name}-${String(part[0].s).padStart(4, '0')}-${String(part.at(-1).s).padStart(4, '0')}.png`;
      await sheet(
        browser,
        part,
        file,
        `${course}: ${name} camera, ${part[0].s} to ${part.at(-1).s} m`,
      );
      ledger.info('sheet', name, file);
    }
  }
});
rmSync(`${out}/.tmp`, { recursive: true, force: true });
console.log(`done: sheets in ${out}`);
