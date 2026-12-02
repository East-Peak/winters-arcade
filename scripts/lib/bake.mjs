/* global window */
/**
 * Waits until the near models of the tiles close to the camera are baked (the scene bakes them in thin
 * slices after the first frame), so a frame measured or shot is the worst case, not the best. Fails loudly
 * if they never are.
 */
export async function waitForBake(page, what = 'a frame', timeout = 60_000) {
  try {
    await page.waitForFunction(() => window.__winters?.bakery?.pendingNear === 0, null, {
      timeout,
      polling: 30,
    });
  } catch {
    const state = await page.evaluate(() => window.__winters?.bakery);
    throw new Error(
      `the near models were not baked for ${what} within ${timeout} ms (bakery ${JSON.stringify(state)})`,
    );
  }
  // One more frame drawn with them, so the published frame is the baked one.
  const frames = await page.evaluate(() => window.__wintersRendered ?? 0);
  await page.waitForFunction((n) => (window.__wintersRendered ?? 0) > n + 1, frames, {
    timeout: 30_000,
    polling: 30,
  });
}
