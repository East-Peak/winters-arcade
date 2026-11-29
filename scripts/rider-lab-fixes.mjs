/* global window, document */
// Close-up sheet of the round rider through the dev-only ?riderlab view: every pose from the side,
// the hands on the bars, the hip from low behind, the pockets, each joint from four sides, feet,
// hands, helmet and the bar with and without hands. Display only, not part of any check.
// usage: npm run build && node scripts/rider-lab-fixes.mjs <out-file.png>
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { withBrowserAndServer } from './lib/harness.mjs';

const out = resolve(process.argv[2] ?? 'round-fixes.png');
const dir = dirname(out);
mkdirSync(dir, { recursive: true });

const cells = [];
// Targets below are in the bike's own space; the lab's world is 1.3 * 1.15 times that.
const SCALE = 1.3 * 1.15;
const cell = (label, q) =>
  cells.push({
    label,
    q: q.replace(
      /\bt([xyz])=(-?[\d.]+)/g,
      (_, axis, v) => `t${axis}=${(Number(v) * SCALE).toFixed(3)}`,
    ),
  });
const SIDE = 'yaw=90&pitch=3&dist=4.4';
for (const [pose, crank] of [
  ['seated', 20],
  ['working', 20],
  ['rivet', 20],
  ['windup', 20],
  ['drops', 20],
  ['corner-right', 180],
  ['corner-left', 0],
]) {
  cell(`pose ${pose}, side`, `pose=${pose}&crank=${crank}&${SIDE}`);
}
cell(
  'rivet, front: hands on the bars',
  'pose=rivet&crank=20&yaw=180&pitch=8&dist=2.8&tx=0&ty=1.1&tz=-0.4',
);
cell(
  'rivet, three-quarter: hands',
  'pose=rivet&crank=20&yaw=140&pitch=15&dist=1.7&tx=0.15&ty=1.05&tz=-0.45',
);
for (const crank of [0, 90, 180, 270]) {
  cell(
    `hip from low behind, crank ${crank}`,
    `pose=seated&crank=${crank}&yaw=0&pitch=-8&dist=1.9&tx=0&ty=0.95&tz=0.1`,
  );
}
cell(
  'hip from low back-left, rivet',
  'pose=rivet&crank=60&yaw=-35&pitch=-10&dist=1.9&tx=0&ty=0.95&tz=0.1',
);
cell(
  'hip from low back-right, windup',
  'pose=windup&crank=240&yaw=35&pitch=-10&dist=1.9&tx=0&ty=0.95&tz=0.1',
);
cell(
  'hip below and side, windup',
  'pose=windup&crank=120&yaw=70&pitch=-25&dist=1.9&tx=0&ty=0.95&tz=0.1',
);
cell(
  'pockets from behind and above',
  'pose=seated&crank=0&yaw=0&pitch=50&dist=1.3&tx=0&ty=1.4&tz=0.13',
);
const JOINTS = [
  ['ankle', 180, '-0.095', '0.25', '0.14', 1.0],
  ['knee', 0, '-0.095', '0.8', '-0.15', 1.4],
  ['elbow', 20, '0.28', '1.12', '-0.42', 1.4],
  ['wrist', 20, '0.2', '0.94', '-0.53', 1.1],
];
for (const [name, crank, x, y, z, dist] of JOINTS) {
  for (const yaw of [0, 90, 180, 270]) {
    cell(
      `${name}, yaw ${yaw}`,
      `pose=seated&crank=${crank}&yaw=${yaw}&pitch=8&dist=${dist}&tx=${x}&ty=${y}&tz=${z}`,
    );
  }
}
for (const [name, yaw, pitch] of [
  ['side', 90, 5],
  ['back', 0, 8],
  ['top', 90, 85],
]) {
  cell(
    `foot, ${name}`,
    `pose=seated&crank=180&yaw=${yaw}&pitch=${pitch}&dist=0.9&tx=-0.095&ty=0.2&tz=0.02`,
  );
}
for (const [name, yaw, pitch] of [
  ['side', 90, 5],
  ['front', 180, 10],
  ['three-quarter', 140, 20],
]) {
  cell(
    `hand, ${name}`,
    `pose=seated&crank=20&yaw=${yaw}&pitch=${pitch}&dist=0.8&tx=0.2&ty=0.94&tz=-0.53`,
  );
}
for (const [name, yaw, pitch] of [
  ['side', 90, 3],
  ['back', 0, 5],
  ['front', 180, 3],
  ['three-quarter', 145, 12],
]) {
  cell(
    `helmet, ${name}`,
    `pose=seated&crank=20&yaw=${yaw}&pitch=${pitch}&dist=0.85&tx=0&ty=1.56&tz=-0.42`,
  );
}
cell(
  'bar, side, with hands',
  'pose=seated&crank=20&yaw=90&pitch=4&dist=1.1&tx=0.2&ty=0.88&tz=-0.5',
);
cell('bar, side, bare', 'pose=seated&crank=20&yaw=90&pitch=4&dist=1.1&tx=0.2&ty=0.88&tz=-0.5&bare');
cell(
  'bar, side, hands in the drops',
  'pose=drops&crank=20&yaw=90&pitch=4&dist=1.1&tx=0.2&ty=0.88&tz=-0.5',
);

const SIZE = 340;
const COLS = 8;
await withBrowserAndServer(async ({ browser, url }) => {
  const context = await browser.newContext({ viewport: { width: SIZE, height: SIZE } });
  const page = await context.newPage();
  const shots = [];
  for (const [i, c] of cells.entries()) {
    const file = resolve(dir, `fix-${String(i).padStart(2, '0')}.png`);
    await page.goto(`${url}?riderlab&riders=round&res=540&kit=1&${c.q}`);
    await page.waitForFunction(() => (window.__riderlab?.frames ?? 0) >= 3, null, {
      timeout: 60_000,
      polling: 50,
    });
    await page.evaluate(() => document.querySelector('div[style*="position: fixed"]')?.remove?.());
    await page.waitForTimeout(120);
    await page.screenshot({ path: file });
    shots.push({ file, label: c.label });
  }
  await context.close();
  const html = `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;background:#15141a;color:#fff;font:600 13px/1.2 system-ui,sans-serif}
    h1{margin:0;padding:10px 14px;font-size:18px}
    .grid{display:grid;grid-template-columns:repeat(${COLS},${SIZE}px);gap:3px;padding:0 3px 3px}
    figure{margin:0;position:relative}img{display:block;width:${SIZE}px;height:${SIZE}px}
    figcaption{position:absolute;left:0;top:0;padding:4px 6px;background:rgba(0,0,0,.72)}
  </style><h1>Round rider fixes: poses, hands, hips, pockets, joints, feet, hands, helmet, bar</h1><div class="grid">${shots
    .map(
      (c) =>
        `<figure><img src="${pathToFileURL(c.file).href}"><figcaption>${c.label}</figcaption></figure>`,
    )
    .join('')}</div>`;
  const sheet = await browser.newContext({
    viewport: { width: COLS * (SIZE + 3) + 3, height: 600 },
  });
  const sp = await sheet.newPage();
  const htmlFile = resolve(dir, 'fixes-sheet.html');
  writeFileSync(htmlFile, html);
  await sp.goto(pathToFileURL(htmlFile).href);
  await sp.waitForFunction(() => [...document.images].every((i) => i.complete));
  await sp.screenshot({ path: out, fullPage: true });
  await sheet.close();
  console.log(`wrote ${out} (${cells.length} cells)`);
});
