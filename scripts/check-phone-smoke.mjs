/* global document, window, innerWidth, innerHeight, getComputedStyle, setTimeout, clearTimeout */
// Phone smoke check: the release gate for phone changes. Two phones (a small portrait one, a
// landscape one), a few minutes, and no step that depends on how fast the machine draws frames.
// usage: npm run check:phone     (builds first)      node scripts/check-phone-smoke.mjs [--only <exact profile name>]
//
// Every wait is on a condition read from the page (?probe state: distance moved, a flag, race
// time) with a generous deadline; no assertion depends on a fixed sleep. Steering holds end on the
// distance moved, not on time. The seed is pinned in the URL. Nothing here finishes a race.
// The full real-time run stays as `npm run check:mobile` (after a release, as a watch).
import { devices } from 'playwright';
import { forCourse } from './lib/checkCourse.mjs';
import { createLedger, withBrowserAndServer } from './lib/harness.mjs';

const SEED = 1;
/** Per wait. Generous on purpose: a shared runner draws about 10 frames a second. */
const WAIT_MS = 90_000;
/** The whole run; past it the check fails rather than hangs. */
const DEADLINE_MS = 12 * 60_000;
/** Lateral distance (m) a steering hold must cover before it lets go. */
const STEER_M = 0.8;
const MIN_TARGET = 44;

// Chromium cannot reproduce the notch itself, so safe-area insets are injected over CDP.
const NOTCH_LANDSCAPE = { top: 0, bottom: 21, left: 47, right: 47 };
const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

const PROFILES = [
  { name: 'iPhone SE', options: devices['iPhone SE'], insets: NO_INSETS },
  {
    name: 'iPhone 13 landscape',
    options: devices['iPhone 13 landscape'],
    insets: NOTCH_LANDSCAPE,
  },
];

const CONTROLS = { steer: '.wa-steer', push: '.wa-push', ease: '.wa-ease', boost: '.wa-action' };

const argv = process.argv.slice(2);
const only = argv.includes('--only') ? argv[argv.indexOf('--only') + 1] : null;
const ledger = createLedger();
const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

/** Wait for `fn(window.__winters, arg)` to be truthy; returns its value, or null at the deadline. */
async function until(page, fn, arg = null, timeout = WAIT_MS) {
  try {
    const handle = await page.waitForFunction(
      ({ src, arg: a }) => {
        const w = window.__winters;
        return w ? (new Function('w', 'a', `return (${src})(w, a)`)(w, a) ?? false) : false;
      },
      { src: fn.toString(), arg },
      { timeout, polling: 100 },
    );
    return await handle.jsonValue();
  } catch {
    return null;
  }
}

const probe = (page) => page.evaluate(() => window.__winters ?? null);

async function tap(page, selector) {
  const b = await page.locator(selector).first().boundingBox();
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
}

async function insetsOf(page) {
  return page.evaluate(() => {
    const el = document.createElement('div');
    el.style.cssText =
      'position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    document.body.append(el);
    const s = getComputedStyle(el);
    const v = {
      top: parseFloat(s.paddingTop),
      right: parseFloat(s.paddingRight),
      bottom: parseFloat(s.paddingBottom),
      left: parseFloat(s.paddingLeft),
    };
    el.remove();
    return v;
  });
}

async function checkNoOverflow(page, scope, where) {
  const m = await page.evaluate(() => ({
    sh: document.documentElement.scrollHeight,
    ih: innerHeight,
    sw: document.documentElement.scrollWidth,
    iw: innerWidth,
  }));
  ledger.check(
    m.sh <= m.ih && m.sw <= m.iw,
    scope,
    `no page overflow (${where})`,
    `scrollH ${m.sh}/${m.ih}, scrollW ${m.sw}/${m.iw}`,
  );
}

/** One finger by CDP: down on a point, optionally dragged `dx` px sideways (full lock is 44 px). */
function finger(cdp) {
  const send = (type, x, y) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }],
    });
  return {
    async down(x, y, dx = 0) {
      await send('touchStart', x, y);
      if (dx) for (let i = 1; i <= 4; i++) await send('touchMove', x + (dx * i) / 4, y);
    },
    up: () => send('touchEnd', 0, 0),
  };
}

const controlBoxes = (page) =>
  page.evaluate((controls) => {
    const out = {};
    for (const [name, sel] of Object.entries(controls)) {
      const b = document.querySelector(sel)?.getBoundingClientRect();
      if (b && b.width > 0)
        out[name] = {
          l: b.left,
          t: b.top,
          r: b.right,
          b: b.bottom,
          x: b.left + b.width / 2,
          y: b.top + b.height / 2,
        };
    }
    return out;
  }, CONTROLS);

/** Runs in the page (sent as source): the bubble against the safe area and the four thumb regions. */
function bubbleLayout({ insets, controls }) {
  const bubble = document.querySelector('.bubble');
  if (!bubble) return null;
  const box = (e) => {
    const b = e.getBoundingClientRect();
    return { l: b.left, t: b.top, r: b.right, b: b.bottom };
  };
  const shown = (e) => {
    const b = e.getBoundingClientRect();
    return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== 'hidden';
  };
  if (!shown(bubble)) return null;
  const bb = box(bubble);
  const outside = [bubble, ...bubble.querySelectorAll('*')]
    .filter(shown)
    .map((e) => ({ e, b: box(e) }))
    .filter(
      ({ b }) =>
        b.l < insets.left - 0.5 ||
        b.t < insets.top - 0.5 ||
        b.r > innerWidth - insets.right + 0.5 ||
        b.b > innerHeight - insets.bottom + 0.5,
    )
    .map(({ e }) => e.tagName.toLowerCase() + '.' + String(e.className));
  const clashes = [];
  for (const [name, sel] of Object.entries(controls)) {
    const el = document.querySelector(sel);
    if (!el || !shown(el)) continue;
    const c = box(el);
    const w = Math.min(bb.r, c.r) - Math.max(bb.l, c.l);
    const h = Math.min(bb.b, c.b) - Math.max(bb.t, c.t);
    if (w > 0 && h > 0) clashes.push(`${name} ${Math.round(w * h)}px2`);
  }
  return { outside, clashes, box: bb };
}

/** Every control: a real target, inside the safe area, clear of the other controls. */
async function checkControlsFit(page, scope, insets, ctl) {
  const vp = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
  const names = Object.keys(ctl);
  const bad = [];
  for (const k of names) {
    const b = ctl[k];
    if (b.r - b.l < MIN_TARGET || b.b - b.t < MIN_TARGET) bad.push(`${k} small`);
    if (
      b.l < insets.left - 0.5 ||
      b.t < insets.top - 0.5 ||
      b.r > vp.w - insets.right + 0.5 ||
      b.b > vp.h - insets.bottom + 0.5
    )
      bad.push(`${k} outside safe area`);
    for (const j of names) {
      if (j <= k) continue;
      const o = ctl[j];
      const across = Math.min(b.r, o.r) - Math.max(b.l, o.l);
      const down = Math.min(b.b, o.b) - Math.max(b.t, o.t);
      if (across > 0.5 && down > 0.5) bad.push(`${k}/${j} overlap`);
    }
  }
  ledger.check(
    names.length === 4 && bad.length === 0,
    scope,
    'four thumb regions fit and keep apart',
    bad.join('; ') || `${names.join(', ')} each >= ${MIN_TARGET} px, inside, apart`,
  );
}

/** Hold a steering drag until the rider has moved STEER_M laterally in `dir` (+1 right), or the deadline. */
async function steer(page, cdp, ctl, dir, scope) {
  const from = (await probe(page)).d;
  const t = finger(cdp);
  await t.down(ctl.steer.x, ctl.steer.y, dir * 44);
  const got = await until(page, (w, a) => (w.d - a.from) * a.dir >= a.m && { d: w.d }, {
    from,
    dir,
    m: STEER_M,
  });
  await t.up();
  const name = dir > 0 ? 'right' : 'left';
  ledger.check(
    got !== null,
    scope,
    `steering ${name} moves the rider ${name}`,
    got
      ? `d ${round(from)} -> ${round(got.d)} m`
      : `no ${STEER_M} m of movement before the deadline`,
  );
}

async function runProfile(browser, url, profile) {
  const scope = profile.name;
  const context = await browser.newContext(profile.options);
  const page = await context.newPage();
  const problems = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) => {
    // Google Fonts is an external request; an offline runner is not a game fault.
    if (!/fonts\.(googleapis|gstatic)\.com/.test(r.url()))
      problems.push(`requestfailed: ${r.url()} (${r.failure()?.errorText})`);
  });
  try {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: profile.insets });

    // ---- Title, Start, race HUD ----
    await page.goto(`${url}${forCourse(`?probe&silent&seed=${SEED}`)}`, { waitUntil: 'load' });
    await page
      .locator('[data-menu-id="single-race"]')
      .waitFor({ state: 'visible', timeout: WAIT_MS });
    await tap(page, '[data-menu-id="single-race"]');
    const start = page.locator('button.race-play');
    await start.waitFor({ state: 'visible', timeout: WAIT_MS });
    ledger.check(
      (await page.locator('#view').isVisible()) && (await start.isVisible()),
      scope,
      'title renders with a Start button',
      'canvas and Start visible',
    );
    await checkNoOverflow(page, scope, 'title');
    const insets = await insetsOf(page);
    await tap(page, 'button.race-play');
    const hud = await page
      .locator('.hud-you')
      .waitFor({ state: 'visible', timeout: WAIT_MS })
      .then(
        () => true,
        () => false,
      );
    ledger.check(
      hud,
      scope,
      'tapping Start shows the race HUD',
      hud ? '.hud-you visible' : 'no HUD',
    );
    const racing = await until(page, (w) => w.mode === 'racing' && w.time > 1);
    ledger.check(
      !!racing,
      scope,
      'race is running',
      racing ? 'racing, race time past 1 s' : 'never raced',
    );
    if (!racing) return;
    await checkNoOverflow(page, scope, 'racing');

    const ctl = await controlBoxes(page);
    await checkControlsFit(page, scope, insets, ctl);
    if (Object.keys(ctl).length < 4) return;

    // ---- Steer right, then left, by touch ----
    await steer(page, cdp, ctl, 1, scope);
    await steer(page, cdp, ctl, -1, scope);

    // ---- Push by touch ----
    const t = finger(cdp);
    await t.down(ctl.push.x, ctl.push.y);
    const pushed = await until(page, (w) => w.riders[0].pushing === true);
    await t.up();
    ledger.check(
      !!pushed,
      scope,
      'holding PUSH registers',
      pushed ? 'riders[0].pushing' : 'never pushed',
    );

    // ---- Boost by touch (retried: a banner can swallow a press) ----
    let boosted = null;
    for (let i = 0; i < 6 && !boosted; i++) {
      await tap(page, CONTROLS.boost);
      boosted = await until(
        page,
        (w) => w.riders[0].boosting === true || w.riders[0].stack > 0,
        null,
        15_000,
      );
    }
    ledger.check(
      !!boosted,
      scope,
      'tapping BOOST registers',
      boosted ? 'boosting' : 'no boost after 6 taps',
    );

    // ---- Pause, then resume ----
    await tap(page, '.pause-btn');
    const paused = await until(page, (w) => w.paused === true);
    ledger.check(
      !!paused,
      scope,
      'tapping pause pauses',
      paused ? 'screen paused' : 'never paused',
    );
    if (paused) {
      const before = (await probe(page)).time;
      // The menu ignores presses for a moment after it appears: tap Resume until it takes.
      let resumed = null;
      for (let i = 0; i < 20 && !resumed; i++) {
        await tap(page, '.screen.pause button:has-text("Resume")');
        resumed = await until(page, (w) => w.paused === false && w.screen === 'racing', null, 5000);
      }
      ledger.check(
        !!resumed,
        scope,
        'Resume leaves the pause menu',
        resumed ? 'racing again' : 'still paused',
      );
      const moving = await until(page, (w, a) => w.time > a + 0.2, before);
      ledger.check(
        !!moving,
        scope,
        'race time runs again after Resume',
        moving ? 'time advanced' : 'time stuck',
      );
    }
    await checkNoOverflow(page, scope, 'after pause');

    // ---- The ref bubble: a fresh race 500 m in, steering left until the line is crossed ----
    await page.goto(`${url}${forCourse(`?probe&play&silent&seed=${SEED}&s=500`)}`, {
      waitUntil: 'load',
    });
    const up = await until(page, (w) => w.mode === 'racing' && w.time > 1);
    if (!up) return ledger.fail(scope, 'bubble race started', 'no race before the deadline');
    // A race opened by URL starts before the screens load (they follow the first frame).
    const controlsAsked = Date.now();
    const controlsUp = await page
      .waitForFunction(
        (sel) => (document.querySelector(sel)?.getBoundingClientRect().width ?? 0) > 0,
        CONTROLS.steer,
        { timeout: 15_000, polling: 100 },
      )
      .catch(() => null);
    if (!controlsUp)
      return ledger.fail(scope, 'bubble race shows the controls', 'no steer region within 15 s');
    console.log(`      ${scope}: controls up ${Date.now() - controlsAsked} ms after race time 1 s`);
    const boxes = await controlBoxes(page);
    const g = finger(cdp);
    await g.down(boxes.steer.x, boxes.steer.y, -44);
    // Measured inside the page the moment it is first seen: the bubble lives in race time.
    const handle = await page
      .waitForFunction(
        `(${bubbleLayout})(${JSON.stringify({ insets, controls: CONTROLS })})`,
        null,
        { timeout: WAIT_MS, polling: 'raf' },
      )
      .catch(() => null);
    await g.up();
    const look = handle ? await handle.jsonValue() : null;
    ledger.check(
      !!look,
      scope,
      'ref bubble appears when the line is crossed',
      look ? 'shown' : 'never shown',
    );
    if (look) {
      ledger.check(
        look.outside.length === 0,
        scope,
        'ref bubble inside the safe area',
        look.outside.join('; ') ||
          `box ${[look.box.l, look.box.t, look.box.r, look.box.b].map(Math.round)}`,
      );
      ledger.check(
        look.clashes.length === 0,
        scope,
        'ref bubble keeps off the controls',
        look.clashes.join('; ') || 'overlaps none of the four',
      );
    }
    await checkNoOverflow(page, scope, 'ref bubble');
  } catch (e) {
    ledger.fail(scope, 'run aborted', String(e?.message ?? e).split('\n')[0]);
  } finally {
    ledger.check(
      problems.length === 0,
      scope,
      'no console or page errors',
      problems.slice(0, 3).join(' | ') || 'clean',
    );
    await context.close();
  }
}

const selected = PROFILES.filter((p) => only === null || p.name === only);
if (selected.length === 0) {
  ledger.fail('setup', 'profiles selected', `no profile named ${JSON.stringify(only)}`);
} else {
  const watchdog = setTimeout(() => {
    ledger.fail('setup', 'overall deadline', `not done in ${DEADLINE_MS / 60_000} min`);
    process.exit(1);
  }, DEADLINE_MS);
  await withBrowserAndServer(async ({ browser, url }) => {
    for (const profile of selected) await runProfile(browser, url, profile);
  });
  clearTimeout(watchdog);
}
console.log(`${ledger.count('PASS')} pass, ${ledger.count('FAIL')} fail`);
process.exit(ledger.count('FAIL') === 0 && ledger.count('PASS') > 0 ? 0 : 1);
