/* global document, window, performance, KeyboardEvent, Element, getComputedStyle, innerWidth, innerHeight, setTimeout, MutationObserver */
// Callout-director checks for check:mobile, on the built page in a real browser (?probe).
//
// Each profile gets its own frozen race (?freeze: nothing the rules do can add a banner), and
// the check hands the director pop-ups through the probe hook `window.__wintersPresent`, two in
// one instant as a race can. What it measures is the DOM: every `.popup` is logged when it goes
// up and when it comes down, with its layout box once it has settled. The same log is read at
// the end of the long played race (`watchBanners` / `readBannerLog` are shared), so "never two
// BIGs at once" is held across a whole race too.
import { readFileSync } from 'node:fs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const round = (n, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

/** A BIG stays up under this long, ms (the backlog's rule: under 1.2 s). */
export const BIG_MAX_MS = 1200;

/** The rider's kit jerseys as the game has them, read from the one palette. */
const JERSEYS = [
  ...readFileSync('src/render/palette.ts', 'utf8').matchAll(/jersey:\s*0x([0-9a-f]{6})/gi),
].map((m) => m[1].toLowerCase());
const asRgb = (hex) => `rgb(${[0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;

/** Runs in the page before any app code (addInitScript): logs every pop-up up, settled and down. */
export function watchBanners() {
  window.__banners = [];
  const live = new Map();
  const boxOf = (e) => {
    // Layout box: the BIG's tilt is decoration and would add a few px to its bounding box.
    const r = e.getBoundingClientRect();
    const cx = (r.left + r.right) / 2;
    const cy = (r.top + r.bottom) / 2;
    return {
      l: cx - e.offsetWidth / 2,
      r: cx + e.offsetWidth / 2,
      t: cy - e.offsetHeight / 2,
      b: cy + e.offsetHeight / 2,
    };
  };
  const take = (node) => {
    if (!(node instanceof Element)) return [];
    return [...(node.matches('.popup') ? [node] : []), ...node.querySelectorAll('.popup')];
  };
  new MutationObserver((records) => {
    const now = performance.now();
    for (const rec of records) {
      for (const node of rec.addedNodes)
        for (const e of take(node)) {
          const entry = {
            text: e.textContent,
            size: e.classList.contains('toast') ? 'toast' : 'big',
            kit: e.style.getPropertyValue('--kit'),
            addAt: now,
            removeAt: null,
            box: null,
            colour: null,
            vp: { w: innerWidth, h: innerHeight },
          };
          window.__banners.push(entry);
          live.set(e, entry);
          // Once it has popped in: where it sits, and the colour it wears.
          setTimeout(() => {
            if (!e.isConnected) return;
            entry.box = boxOf(e);
            entry.colour = getComputedStyle(e).borderLeftColor;
          }, 450);
        }
      for (const node of rec.removedNodes)
        for (const e of take(node)) {
          const entry = live.get(e);
          if (entry && entry.removeAt === null) entry.removeAt = now;
        }
    }
  }).observe(document, { childList: true, subtree: true });
}

export const readBannerLog = (page) => page.evaluate(() => window.__banners ?? []);

/** The most BIGs up at once in a log (an unfinished one counts as still up). */
export function mostBigsAtOnce(log) {
  const edges = log
    .filter((b) => b.size === 'big')
    .flatMap((b) => [
      [b.addAt, 1],
      [b.removeAt ?? Infinity, -1],
    ])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let up = 0;
  let most = 0;
  for (const [, d] of edges) most = Math.max(most, (up += d));
  return most;
}

/** Longest a finished BIG was up, ms. */
export const longestBig = (log) =>
  Math.max(
    0,
    ...log.filter((b) => b.size === 'big' && b.removeAt !== null).map((b) => b.removeAt - b.addAt),
  );

/** The boxes a toast must keep off: the road centre, then everything the player steers or reads by. */
function keepOffBoxes() {
  const box = (e) => {
    const b = e.getBoundingClientRect();
    return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height };
  };
  const sels = [
    '.hud-place',
    '.hud-clock',
    '.hud-legs',
    '.hud-boosts',
    '.mute',
    '.pause-btn',
    '.wr-road',
    '.wr-map',
    '.wr-radar',
    '.wa-action',
    '.wa-chevron',
    '.wa-push-hint',
  ];
  const parts = sels.flatMap((sel) =>
    [...document.querySelectorAll(sel)]
      .map((e) => ({ name: sel, ...box(e) }))
      .filter((o) => o.w > 0 && o.h > 0),
  );
  // The road's centre: the middle 40% of the width, from 35% of the height down.
  parts.push({
    name: 'road centre',
    l: innerWidth * 0.3,
    r: innerWidth * 0.7,
    t: innerHeight * 0.35,
    b: innerHeight,
  });
  return parts;
}

const overlaps = (a, b) =>
  Math.min(a.r, b.r) - Math.max(a.l, b.l) > 2 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 2;

const POPUP = {
  grab: { key: 'grab', source: 'race', rider: 0, text: 'Bottle! Legs up · +1 boost' },
  kom: { key: 'kom', source: 'race', rider: 0, text: 'KOM! +1 boost', tone: 'good' },
  sittingIn: { key: 'sittingIn', source: 'race', rider: 0, text: 'Sitting in · legs coming back' },
  closeCall: {
    key: 'closeCall',
    source: 'race',
    rider: 0,
    text: 'Over the yellow line · close call',
    tone: 'warn',
  },
  windUp: {
    key: 'windUp',
    source: 'race',
    rider: 3,
    text: 'Rider Three is winding it up!',
    tone: 'cool',
  },
  komNews: { key: 'kom', source: 'race', rider: 2, text: 'KOM: Rider Two', tone: 'cool' },
};

/** Hand the page's director these, all in one instant. */
const present = (page, ...popups) =>
  page.evaluate((list) => list.forEach((p) => window.__wintersPresent(p)), popups);

/** Wait until no pop-up is up, so the next case starts on a clear screen. */
const clear = (page, timeout = 4000) =>
  page
    .waitForFunction(() => document.querySelectorAll('.popup').length === 0, null, { timeout })
    .then(
      () => true,
      () => false,
    );

/**
 * The director in the real page. `profile` is a check-mobile PROFILE (or `{ name, options, desktop }`);
 * on a landscape phone the HUD fills the top third, so a BIG there is held to "clear of the road and
 * the controls" and its place is reported rather than held to the third.
 */
export async function checkBanners({ browser, url, profile, ledger }) {
  const scope = profile.name;
  const context = await browser.newContext(profile.options);
  await context.addInitScript(watchBanners);
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  try {
    if (profile.insets) {
      const cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: profile.insets });
    }
    await page.goto(`${url}?probe&play&freeze&silent`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__winters?.mode === 'racing', null, {
      timeout: 30_000,
    });
    await page.waitForFunction(() => typeof window.__wintersPresent === 'function');
    await sleep(500);

    // ---- A trivial BIG, then a warning 300 ms behind it: the warning is up as the first comes down ----
    await present(page, POPUP.sittingIn);
    await sleep(300);
    const warnedAt = Date.now();
    await present(page, POPUP.closeCall);
    const warned = await page
      .locator('.popup.big', { hasText: /close call/i })
      .first()
      .waitFor({ state: 'visible', timeout: 2500 })
      .then(
        () => true,
        () => false,
      );
    const waited = Date.now() - warnedAt;
    ledger.check(
      warned && waited < 2000,
      scope,
      'banner: a warning is not starved behind a trivial BIG',
      warned ? `close call up ${waited} ms after it arrived, behind "Sitting in"` : 'never shown',
    );
    await clear(page);

    // ---- Two BIG-worthy events together: exactly one first ----
    const mark = (await readBannerLog(page)).length;
    await present(page, POPUP.grab, POPUP.kom);
    await sleep(3500);
    const log = (await readBannerLog(page)).slice(mark).filter((b) => b.size === 'big');
    ledger.check(
      log.length >= 1,
      scope,
      'banner: two together show at least one BIG',
      `${log.length} BIG(s): ${JSON.stringify(log.map((b) => b.text))}`,
    );
    ledger.check(
      mostBigsAtOnce(log) <= 1 && log[0]?.text === 'KOM! +1 boost',
      scope,
      'banner: two together show exactly one BIG first',
      `most at once ${mostBigsAtOnce(log)}, first "${log[0]?.text}"`,
    );
    await clear(page);

    // ---- Where a BIG sits and how long it stays: every BIG this page has shown, the tallest included ----
    const bigs = (await readBannerLog(page)).filter((b) => b.size === 'big' && b.box);
    const parts = await page.evaluate(keepOffBoxes);
    for (const b of bigs) {
      const third = b.vp.h / 3;
      const landscape = profile.landscape === true;
      ledger.check(
        landscape ? b.box.t <= third : b.box.b <= third + 1,
        scope,
        'banner: a BIG is in the top third',
        `"${b.text}" ${
          landscape
            ? `landscape: the HUD fills the top third; starts at y ${round(b.box.t)} (third ends ${round(third)}), ends ${round(b.box.b)}`
            : `y ${round(b.box.t)}-${round(b.box.b)} of third ${round(third)}`
        }`,
      );
      const hit = parts.filter((p) => overlaps(b.box, p)).map((p) => p.name);
      ledger.check(
        hit.length === 0,
        scope,
        'banner: a BIG keeps clear of the road, the readouts and the controls',
        `"${b.text}" ${hit.length ? `over ${hit.join(', ')}` : 'clear'}`,
      );
    }
    if (bigs.length === 0) ledger.fail(scope, 'banner: a BIG is in the top third', 'none measured');
    const finished = (await readBannerLog(page)).filter(
      (b) => b.size === 'big' && b.removeAt !== null,
    );
    ledger.check(
      finished.length > 0 && longestBig(finished) < BIG_MAX_MS,
      scope,
      'banner: a BIG is up under 1.2 s',
      `longest of ${finished.length}: ${round(longestBig(finished))} ms`,
    );

    // ---- Toasts: the rider's kit, off the road centre and the controls ----
    const markToast = (await readBannerLog(page)).length;
    await present(page, POPUP.windUp, POPUP.komNews);
    await sleep(2800);
    const toasts = (await readBannerLog(page)).slice(markToast).filter((b) => b.size === 'toast');
    const overlapping = toasts.some((a, i) => toasts.some((b, j) => i < j && a.removeAt > b.addAt));
    ledger.check(
      toasts.length === 2 && !overlapping,
      scope,
      'banner: other riders show as toasts, one at a time',
      `${toasts.length} toast(s): ${JSON.stringify(toasts.map((t) => t.text))}`,
    );
    const wind = toasts.find((t) => /winding/.test(t.text));
    ledger.check(
      !!wind && wind.colour === asRgb(JERSEYS[3] ?? ''),
      scope,
      "banner: a toast wears its rider's kit",
      `rider 3 jersey #${JERSEYS[3]}, toast flag ${wind?.colour}`,
    );
    const covered = toasts.flatMap((t) =>
      t.box
        ? parts
            .filter((p) => overlaps(t.box, p))
            .map(
              (p) =>
                `${p.name} (toast x ${round(t.box.l)}-${round(t.box.r)} y ${round(t.box.t)}-${round(t.box.b)}, it x ${round(p.l)}-${round(p.r)} y ${round(p.t)}-${round(p.b)})`,
            )
        : ['unmeasured'],
    );
    ledger.check(
      covered.length === 0,
      scope,
      'banner: toasts keep off the road centre and the controls',
      covered.length ? `over ${[...new Set(covered)].join(', ')}` : 'clear',
    );
    await clear(page);

    // ---- A pause holds a banner where it is ----
    await present(page, POPUP.closeCall);
    await page.locator('.popup.big').first().waitFor({ state: 'visible', timeout: 2000 });
    await sleep(300);
    await page.evaluate(() =>
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
    );
    await sleep(2500);
    const heldUp = await page.locator('.popup.big', { hasText: /close call/i }).count();
    await page.evaluate(() =>
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
    );
    const resumedAt = Date.now();
    const gone = await clear(page, 2500);
    const left = Date.now() - resumedAt;
    ledger.check(
      heldUp === 1 && gone && left >= 500 && left < 1100,
      scope,
      'banner: a pause holds it, then it finishes its time',
      `up after 2.5 s paused: ${heldUp === 1}; down ${left} ms after resume (it had about 800 ms of its 1100 left; 500 to 1100 is held where it stopped)`,
    );

    ledger.check(
      problems.length === 0,
      scope,
      'banner: no page errors',
      problems.join(' | ') || 'none',
    );
  } catch (e) {
    ledger.fail(scope, 'banner checks aborted', String(e?.message ?? e).split('\n')[0]);
  } finally {
    await context.close().catch(() => undefined);
  }
}

/** The whole played race: never two BIGs at once, none up for 1.2 s. Read after the race has run. */
export async function reportBannerLog({ page, scope, ledger }) {
  const log = await readBannerLog(page);
  const bigs = log.filter((b) => b.size === 'big');
  ledger.check(
    mostBigsAtOnce(log) <= 1,
    scope,
    'banner: never two BIGs at once in the played race',
    `${bigs.length} BIG(s), ${log.length - bigs.length} toast(s) over the race; most BIGs at once ${mostBigsAtOnce(log)}`,
  );
  ledger.check(
    longestBig(log) < BIG_MAX_MS,
    scope,
    'banner: no BIG up for 1.2 s in the played race',
    `longest ${round(longestBig(log))} ms`,
  );
}
