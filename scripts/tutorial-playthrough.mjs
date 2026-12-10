/* global window */
// Run on the claimed worker, from the built checkout; never builds or changes saved progress.
// PATH="$LOOK_WORKER_NODE:$PATH" PLAYWRIGHT_BROWSERS_PATH="$LOOK_WORKER_BROWSERS" \
//   LOOK_WORKER=1 node scripts/tutorial-playthrough.mjs --out /absolute/evidence/tutorial
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, relative, isAbsolute } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createLedger, withBrowserAndServer } from './lib/harness.mjs';
import { keysForLesson, outcome, rideMetrics } from './lib/tutorial-driver.mjs';

if (process.env.LOOK_WORKER !== '1')
  throw new Error('Run on the claimed worker with LOOK_WORKER=1');
const outArg = process.argv.indexOf('--out');
if (outArg < 0 || !process.argv[outArg + 1]) throw new Error('--out is required');
const out = resolve(process.argv[outArg + 1]);
const inside = relative(process.cwd(), out);
if (!inside || (!inside.startsWith('..') && !isAbsolute(inside)))
  throw new Error('Evidence must be outside the checkout');
await mkdir(out, { recursive: true });
const ledger = createLedger();
// These are all ten entries in the shipped script: nine skills plus graduation.
const ids = [
  'line',
  'wind',
  'draft',
  'matches',
  'boost',
  'center-line',
  'move-up',
  'corners',
  'sprint',
  'graduation',
];
const report = { url: '?tutorial', lessons: [], errors: [], complete: false };
let current = null;
let page;
const held = new Set();
async function release() {
  for (const key of held) await page.keyboard.up(key);
  held.clear();
}
async function input(keys) {
  for (const key of held) {
    if (!keys.includes(key)) {
      await page.keyboard.up(key);
      held.delete(key);
    }
  }
  for (const key of keys) {
    if (key === 'Enter') {
      await page.keyboard.press(key);
    } else if (!held.has(key)) {
      await page.keyboard.down(key);
      held.add(key);
    }
  }
}
async function read() {
  // Navigation to graduation is performed by the application itself. A new document has no
  // snapshot until its real world is ready; no injection, seek, bypass, or state mutation.
  try {
    return await page.evaluate(() => window.__tutorial ?? null);
  } catch (error) {
    if (/Execution context was destroyed|Cannot find context/.test(String(error))) return null;
    throw error;
  }
}
async function screenshot(name) {
  const file = resolve(out, `${name}.png`);
  try {
    await page.screenshot({ path: file, fullPage: true, timeout: 15_000 });
    return file;
  } catch (error) {
    report.errors.push(`Screenshot: ${error}`);
    return null;
  }
}
try {
  await withBrowserAndServer(async ({ browser, url }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    page = await context.newPage();
    page.setDefaultTimeout(15_000);
    page.on('pageerror', (error) => report.errors.push(String(error)));
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) held.clear();
    });
    try {
      await page.goto(`${url}?tutorial`);
      await page.waitForFunction(() => Boolean(window.__tutorial), {}, { timeout: 90_000 });
      current = await read();
      if (JSON.stringify(current.lessonIds) !== JSON.stringify(ids))
        throw new Error('Lesson inventory changed');
      if (
        current.state.id !== 'line' ||
        current.state.completed.length ||
        current.state.skipped.length
      )
        throw new Error('Expected a fresh public tutorial');
      for (const id of ids) {
        const started = Date.now();
        let liveStart = null;
        let status = null;
        const metrics = rideMetrics();
        // Wall deadline covers slow SwiftShader and frozen clocks, including the guided demo.
        const wallLimit = id === 'graduation' ? 45 * 60_000 : 15 * 60_000;
        while (!status && Date.now() - started < wallLimit) {
          const next = await read();
          if (!next) {
            await delay(100);
            continue;
          }
          current = next;
          if (current.course !== 'early-birds' || !current.widthProfile || current.widthKnots < 2)
            throw new Error('Measured Early Birds width profile is not active');
          if (report.errors.length) throw new Error('Page error');
          // The preceding NICE interval is allowed to end naturally. Never press Enter in live.
          if (current.state.id !== id && ids.indexOf(current.state.id) < ids.indexOf(id)) {
            await release();
            await delay(100);
            continue;
          }
          if (id === 'graduation' && (current.laps !== 3 || current.riders.length !== 12))
            throw new Error('Graduation is not the public twelve-rider three-lap race');
          if (current.state.phase === 'live' && liveStart === null)
            liveStart = current.observation.time;
          metrics.sample(current);
          status = metrics.result().stalled ? 'stall' : outcome(current, id);
          if (status) break;
          await input(keysForLesson(current));
          await delay(60);
        }
        await release();
        status ??= 'wall deadline';
        if (
          status === 'completed' &&
          ['line', 'draft', 'corners'].includes(id) &&
          metrics.result().meanKph < 42
        )
          status = 'pace below 42 km/h';
        const completed = status === 'completed';
        const result = {
          id,
          metrics: metrics.result(),
          completed,
          status,
          wallSeconds: (Date.now() - started) / 1000,
          raceSeconds: liveStart === null ? 0 : current.observation.time - liveStart,
          snapshot: current,
          screenshot: completed ? null : await screenshot(id),
        };
        report.lessons.push(result);
        ledger.check(
          completed,
          id,
          status,
          `${result.raceSeconds.toFixed(2)} race seconds; ${result.wallSeconds.toFixed(2)} wall seconds`,
        );
        await writeFile(resolve(out, 'report.json'), JSON.stringify(report, null, 2));
        if (!completed) break;
      }
    } catch (error) {
      report.errors.push(String(error));
      await screenshot('failure');
    } finally {
      await release().catch(() => undefined);
      await context.close();
    }
  });
} catch (error) {
  report.errors.push(String(error));
} finally {
  for (const id of ids) {
    if (!report.lessons.some((lesson) => lesson.id === id))
      report.lessons.push({
        id,
        completed: false,
        status: 'blocked by earlier failure',
        wallSeconds: 0,
        raceSeconds: 0,
        snapshot: current,
      });
  }
  report.complete =
    report.errors.length === 0 && report.lessons.every((lesson) => lesson.completed);
  await writeFile(resolve(out, 'report.json'), JSON.stringify(report, null, 2));
  console.log(
    JSON.stringify(
      report.lessons.map(({ id, completed, status, raceSeconds, wallSeconds, metrics }) => ({
        id,
        completed,
        status,
        raceSeconds,
        wallSeconds,
        metrics,
      })),
      null,
      2,
    ),
  );
  console.log(`Evidence: ${out}`);
  if (!report.complete) process.exitCode = 1;
}
