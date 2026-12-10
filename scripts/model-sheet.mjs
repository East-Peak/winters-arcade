/* global window, document, Image, URL */
// Run on the capture machine after npm run build. Optional: output directory, then existing preview URL.
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { startPreview, launchChromium } from './lib/harness.mjs';

const [output = 'model-sheet', base] = process.argv.slice(2);
const out = resolve(output);
let server;
let browser;
try {
  const preview = base ? { url: base } : await startPreview();
  server = preview.server;
  browser = await launchChromium();
  const page = await browser.newPage({
    viewport: { width: 1400, height: 1000 },
    deviceScaleFactor: 1,
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const url = new URL(preview.url);
  url.search = 'probe&models&silent';
  await page.goto(url.href);
  await page.waitForFunction(() => Boolean(window.__modelSheet), null, { timeout: 60000 });
  const entries = await page.evaluate(() => window.__modelSheet.entries);
  const manifest = [];
  for (const entry of entries) {
    const dir = join(out, entry.id);
    await mkdir(dir, { recursive: true });
    const tiles = [];
    for (const view of entry.views) {
      const metrics = await page.evaluate(({ id, view }) => window.__modelSheet.show(id, view), {
        id: entry.id,
        view,
      });
      const png = await page.screenshot({ path: join(dir, `${view}.png`) });
      tiles.push({ label: view, src: `data:image/png;base64,${png.toString('base64')}` });
      manifest.push({ model: entry.id, camera: view, ...metrics });
      if (errors.length) throw new Error(errors.join('\n'));
    }
    // Browser canvas composes the sheet: no extra native image dependency, no second WebGL scene.
    const sheet = await page.evaluate(async (tiles) => {
      const columns = 3,
        width = 560,
        height = 430;
      const canvas = document.createElement('canvas');
      canvas.width = columns * width;
      canvas.height = Math.ceil(tiles.length / columns) * height;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ddd';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < tiles.length; i++) {
        const img = new Image();
        img.src = tiles[i].src;
        await img.decode();
        const x = (i % columns) * width,
          y = Math.floor(i / columns) * height;
        ctx.drawImage(img, x, y, width, 400);
        ctx.fillStyle = '#111';
        ctx.font = '18px monospace';
        ctx.fillText(tiles[i].label, x + 8, y + 422);
      }
      return canvas.toDataURL('image/png').split(',')[1];
    }, tiles);
    await writeFile(join(dir, 'contact-sheet.png'), Buffer.from(sheet, 'base64'));
    console.log(`${entry.id}: ${entry.views.length} views + contact sheet`);
  }
  await writeFile(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));
  if (errors.length) throw new Error(errors.join('\n'));
} finally {
  await browser?.close();
  await server?.close();
}
