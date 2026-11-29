/* global window, document */
// Annotated true side views of the round bike and rider at life proportions, head crops at three
// styles, and a cockpit close-up, through the dev-only ?riderlab view. Display only.
// usage: npm run build && node scripts/rider-lab-proportions.mjs <out-dir>
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { withBrowserAndServer } from './lib/harness.mjs';

const dir = resolve(process.argv[2] ?? 'look');
mkdirSync(dir, { recursive: true });

/** Draw dimension lines over the lab's canvas. Items are in the bike's lean space [y, z]. */
function annotate(page, items) {
  return page.evaluate((list) => {
    const lab = window.__riderlab;
    const d = lab.dims();
    const k = d.scale;
    const P = (p) => lab.project(0, p[0] * k, p[1] * k);
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('style', 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none');
    const add = (tag, attrs, text) => {
      const e = document.createElementNS(svgNS, tag);
      for (const [a, v] of Object.entries(attrs)) e.setAttribute(a, v);
      if (text !== undefined) e.textContent = text;
      svg.append(e);
    };
    const fmt = (m) => `${m.toFixed(3)} m`;
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const ctx = { d, P, add, fmt, dist, k };
    for (const item of list) {
      const a = P(item.a);
      const b = P(item.b);
      const color = item.color ?? '#d11';
      add('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: color, 'stroke-width': 2.5 });
      for (const e of [a, b]) add('circle', { cx: e.x, cy: e.y, r: 3.5, fill: color });
      const text = item.label.replace(/\{(\w+)\}/g, (_, key) => {
        if (key === 'len') return fmt(dist(item.a, item.b));
        return ctx[key] ?? '';
      });
      add(
        'text',
        {
          x: (a.x + b.x) / 2 + (item.dx ?? 6),
          y: (a.y + b.y) / 2 + (item.dy ?? -6),
          fill: color,
          'font-size': item.size ?? 15,
          'font-weight': 700,
          'font-family': 'system-ui,sans-serif',
          stroke: '#fff',
          'stroke-width': 3,
          'paint-order': 'stroke',
        },
        text,
      );
    }
    document.body.append(svg);
  }, items);
}

const LAB = 'riderlab&riders=round&style=0&kit=1&pose=seated&yaw=90&pitch=0&res=720';

async function snap(page, url, file, prep) {
  await page.goto(url);
  await page.waitForFunction(() => (window.__riderlab?.frames ?? 0) >= 4, null, {
    timeout: 60_000,
    polling: 50,
  });
  await page.evaluate(() => document.querySelector('div[style*="position: fixed"]')?.remove?.());
  if (prep) await prep(page);
  await page.waitForTimeout(250);
  await page.screenshot({ path: file });
}

await withBrowserAndServer(async ({ browser, url }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  // 1. The bike alone, annotated.
  await snap(
    page,
    `${url}?${LAB}&bare&crank=0&ortho=1.7&ty=0.78&tz=0`,
    resolve(dir, 'proportions-bike.png'),
    async (p) => {
      const d = await p.evaluate(() => window.__riderlab.dims());
      const b = d.bike;
      const wr = b.wheelRadius;
      const items = [
        { a: [0.02, b.rearAxle[1]], b: [0.02, b.frontAxle[1]], label: 'wheelbase {len}', dy: -8 },
        {
          a: [0, b.frontAxle[1] - wr - 0.06],
          b: [2 * wr, b.frontAxle[1] - wr - 0.06],
          label: 'wheel diameter {len}',
          dx: -150,
          dy: 5,
        },
        { a: b.bottomBracket, b: b.saddleTop, label: 'saddle height {len}', dx: 10 },
        { a: b.bottomBracket, b: b.seatTubeTop, label: '', color: '#06c' },
        {
          a: b.headTubeBottom,
          b: b.headTubeTop,
          label: 'head tube {len}, 73 deg',
          color: '#06c',
          dx: 14,
          dy: 14,
        },
        {
          a: b.headTubeTop,
          b: b.steererTop,
          label: 'steerer stack {len}',
          color: '#c60',
          dx: 10,
          dy: -10,
        },
        {
          a: b.steererTop,
          b: b.barClamp,
          label: 'stem {len}, level to slightly down',
          color: '#c60',
          dx: -80,
          dy: -14,
        },
        {
          a: [b.saddleTop[0], b.hood[1]],
          b: [b.hood[0], b.hood[1]],
          label: 'hoods {len} under saddle top',
          color: '#080',
          dx: 10,
          dy: 0,
        },
        {
          a: b.bottomBracket,
          b: [b.bottomBracket[0] + 0.1725, b.bottomBracket[1]],
          label: 'crank 0.1725',
          color: '#808',
          dx: -90,
          dy: 18,
        },
      ];
      await annotate(
        p,
        items.filter((i) => i.label !== ''),
      );
    },
  );
  // 2. Bike and rider, the right leg at the bottom of the stroke, then at the top.
  for (const [crank, name] of [
    [0, 'proportions-rider.png'],
    [180, 'proportions-rider-top.png'],
  ]) {
    await snap(
      page,
      `${url}?${LAB}&crank=${crank}&ortho=2.75&ty=1.3&tz=0`,
      resolve(dir, name),
      async (p) => {
        const d = await p.evaluate(() => window.__riderlab.dims());
        const knee = d.knee;
        const ang = (a, b, c) => {
          const v1 = [a[0] - b[0], a[1] - b[1]];
          const v2 = [c[0] - b[0], c[1] - b[1]];
          const cos = (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2));
          return (Math.acos(cos) * 180) / Math.PI;
        };
        const kneeBend = 180 - ang(d.hip, knee, d.ankle);
        const elbowBend = 180 - ang(d.shoulder, d.elbow, d.hand);
        const back =
          (Math.atan2(d.shoulder[0] - d.hip[0], d.hip[1] - d.shoulder[1]) * 180) / Math.PI;
        await annotate(p, [
          { a: d.hip, b: knee, label: 'thigh {len}', color: '#d11', dx: 10 },
          {
            a: knee,
            b: d.ankle,
            label: `shin {len}, knee bend ${kneeBend.toFixed(0)} deg`,
            color: '#d11',
            dx: 12,
          },
          {
            a: d.hip,
            b: d.shoulder,
            label: `trunk {len} (${(Math.hypot(d.shoulder[0] - d.hip[0], d.shoulder[1] - d.hip[1]) / d.thigh).toFixed(2)} x thigh), back ${back.toFixed(0)} deg`,
            color: '#06c',
            dx: -120,
            dy: -14,
          },
          { a: d.shoulder, b: d.elbow, label: 'upper arm {len}', color: '#080', dx: -10, dy: 20 },
          {
            a: d.elbow,
            b: d.hand,
            label: `forearm {len}, elbow bend ${elbowBend.toFixed(0)} deg`,
            color: '#080',
            dx: -30,
            dy: 24,
          },
        ]);
      },
    );
  }
  // 3. The cockpit up close, with and without hands.
  for (const [extra, name] of [
    ['', 'cockpit.png'],
    ['&bare', 'cockpit-bare.png'],
  ]) {
    await snap(
      page,
      `${url}?${LAB}&crank=0&ortho=0.6&ty=1.27&tz=-0.62${extra}`,
      resolve(dir, name),
      async (p) => {
        const d = await p.evaluate(() => window.__riderlab.dims());
        const b = d.bike;
        await annotate(p, [
          {
            a: b.headTubeTop,
            b: b.steererTop,
            label: 'steerer stack {len}',
            color: '#c60',
            dx: -150,
            dy: -8,
          },
          { a: b.steererTop, b: b.barClamp, label: 'stem {len}', color: '#c60', dx: -10, dy: -14 },
        ]);
      },
    );
  }
  // 4. The head at three styles from the front, three-quarter, side and low front.
  const views = [
    ['front', 180, 4],
    ['three-quarter', 145, 10],
    ['side', 90, 3],
    ['low front', 165, -18],
  ];
  const shots = [];
  for (const style of [0, 0.5, 1]) {
    for (const [name, yaw, pitch] of views) {
      const file = resolve(dir, `head-${style}-${name.replace(' ', '-')}.png`);
      await snap(
        page,
        `${url}?riderlab&riders=round&style=${style}&kit=1&pose=seated&crank=0&res=720&yaw=${yaw}&pitch=${pitch}&dist=1.1`,
        file,
        async (p) => {
          await p.evaluate(() => {
            const lab = window.__riderlab;
            const d = lab.dims();
            lab.set({ target: [0, d.head[0] * d.scale, d.head[1] * d.scale] });
          });
          await p.waitForTimeout(150);
        },
      );
      shots.push({ file, label: `style ${style}: ${name}` });
    }
  }
  await context.close();
  const html = `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;background:#15141a;color:#fff;font:600 14px/1.2 system-ui,sans-serif}
    h1{margin:0;padding:10px 14px;font-size:18px}
    .grid{display:grid;grid-template-columns:repeat(4,420px);gap:3px;padding:0 3px 3px}
    figure{margin:0;position:relative}img{display:block;width:420px;height:236px;object-fit:cover}
    figcaption{position:absolute;left:0;top:0;padding:4px 6px;background:rgba(0,0,0,.72)}
  </style><h1>Round rider head: style 0, 0.5 and 1</h1><div class="grid">${shots
    .map(
      (c) =>
        `<figure><img src="${pathToFileURL(c.file).href}"><figcaption>${c.label}</figcaption></figure>`,
    )
    .join('')}</div>`;
  const sheet = await browser.newContext({ viewport: { width: 4 * 423 + 3, height: 800 } });
  const sp = await sheet.newPage();
  const htmlFile = resolve(dir, 'head-sheet.html');
  writeFileSync(htmlFile, html);
  await sp.goto(pathToFileURL(htmlFile).href);
  await sp.waitForFunction(() => [...document.images].every((i) => i.complete));
  await sp.screenshot({ path: resolve(dir, 'head-crops.png'), fullPage: true });
  await sheet.close();
  console.log(`wrote ${dir}`);
});
