/* global document, window, performance, Event, innerWidth, innerHeight, setTimeout */
// Pause checks for check:mobile, run on a built page in a real browser (with ?probe). Each
// profile gets its own page, so the long played race in check-mobile.mjs is not disturbed.
//
// A hidden tab cannot be made in headless Chromium, so "hidden" is emulated the way the app
// reads it: document.visibilityState / document.hidden are overridden and `visibilitychange`
// is dispatched. A lost focus is a `blur` event on the window.
import { forCourse } from './checkCourse.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

/** The pause menu ignores presses for ~0.7 s after it appears (same gate as the other screens). */
const MENU_SETTLE_MS = 1000;
const MIN_TARGET = 44;
/** A resumed race may advance by the wall time since the resume, plus this much for step granularity. */
const RESUME_SLACK_S = 0.1;

const probe = (page) => page.evaluate(() => window.__winters ?? null);
const menuShown = (page) => page.locator('.screen.pause').isVisible();

async function until(page, test, timeout = 4000) {
  for (const end = Date.now() + timeout; Date.now() < end;) {
    const w = await probe(page);
    if (w && test(w)) return w;
    await sleep(50);
  }
  return null;
}

/** Hidden page, or visible again. */
function setHidden(page, hidden) {
  return page.evaluate((hide) => {
    const define = (key, value) =>
      Object.defineProperty(document, key, { configurable: true, get: () => value });
    define('visibilityState', hide ? 'hidden' : 'visible');
    define('hidden', hide);
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}

const loseFocus = (page) => page.evaluate(() => window.dispatchEvent(new Event('blur')));

/** Race time over `ms` of wall time, from the probe. */
async function timeOver(page, ms) {
  const a = (await probe(page))?.time;
  await sleep(ms);
  const b = (await probe(page))?.time;
  return { a, b };
}

/** The pause button and the things it must not sit on, measured in the page. */
function measureButton() {
  const box = (e) => {
    const b = e.getBoundingClientRect();
    return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height };
  };
  const button = document.querySelector('.pause-btn');
  if (!button || button.hidden) return null;
  const mine = box(button);
  const others = [
    '.hud-you',
    '.hud-effort',
    '.hud-pad',
    '.wr-card',
    '.mute',
    '.wr-road',
    '.wr-map',
    '.wr-radar',
    '.wa-action',
    '.wa-steer',
    '.wa-push',
    '.wa-ease',
  ].flatMap((sel) =>
    [...document.querySelectorAll(sel)]
      .map((e) => ({ sel, ...box(e) }))
      .filter((o) => o.w > 0 && o.h > 0),
  );
  const clashes = others
    .filter((o) => Math.min(o.r, mine.r) - Math.max(o.l, mine.l) > 0.5)
    .filter((o) => Math.min(o.b, mine.b) - Math.max(o.t, mine.t) > 0.5)
    .map((o) => o.sel);
  // Four points well inside the button, and its centre: all must land on it.
  const points = [
    [0.5, 0.5],
    [0.2, 0.2],
    [0.8, 0.2],
    [0.2, 0.8],
    [0.8, 0.8],
  ].map(([fx, fy]) => [mine.l + mine.w * fx, mine.t + mine.h * fy]);
  const misses = points.filter(
    ([x, y]) => !document.elementFromPoint(x, y)?.closest('.pause-btn'),
  ).length;
  return { mine, clashes, misses, vw: innerWidth, vh: innerHeight };
}

async function menuButtons(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('.screen.pause button')].map((b) => {
      const r = b.getBoundingClientRect();
      return { text: b.textContent, l: r.left, t: r.top, r: r.right, b: r.bottom, h: r.height };
    }),
  );
}

/**
 * Every pause check that applies to a touch profile: the button, the menu, auto-pause,
 * resume, Sound, Restart, Quit. `profile` is a check-mobile PROFILE.
 */
export async function checkPauseTouch({ browser, url, profile, ledger }) {
  const scope = profile.name;
  const context = await browser.newContext(profile.options);
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (e) =>
    problems.push(e.message + ' @ ' + (e.stack || '').split('\n').slice(1, 5).join(' | ')),
  );
  const insets = profile.insets ?? { top: 0, right: 0, bottom: 0, left: 0 };
  try {
    if (profile.insets) {
      const cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: profile.insets });
    }
    await page.goto(`${url}${forCourse('?probe&play')}`, { waitUntil: 'load' });
    if (!(await until(page, (w) => w.mode === 'racing' && w.time > 1, 30_000)))
      return ledger.fail(scope, 'pause: race started', 'no race within 30 s');

    // ---- The button ----
    const m = await page.evaluate(measureButton);
    if (!m) return ledger.fail(scope, 'pause button shown while racing', 'no visible .pause-btn');
    ledger.check(
      m.mine.w >= MIN_TARGET && m.mine.h >= MIN_TARGET,
      scope,
      'pause button is a 44 px target',
      `${round(m.mine.w, 1)}x${round(m.mine.h, 1)} px`,
    );
    const inside =
      m.mine.l >= insets.left - 0.5 &&
      m.mine.t >= insets.top - 0.5 &&
      m.mine.r <= m.vw - insets.right + 0.5 &&
      m.mine.b <= m.vh - insets.bottom + 0.5;
    ledger.check(
      inside,
      scope,
      'pause button inside safe area',
      `box ${[m.mine.l, m.mine.t, m.mine.r, m.mine.b].map(Math.round)} in ${m.vw}x${m.vh}, insets ${JSON.stringify(insets)}`,
    );
    ledger.check(
      m.clashes.length === 0,
      scope,
      'pause button clear of the HUD and controls',
      m.clashes.join(', ') || 'overlaps nothing',
    );
    ledger.check(
      m.misses === 0,
      scope,
      'pause button hit test',
      m.misses === 0 ? 'five points all land on it' : `${m.misses}/5 points land on something else`,
    );

    // ---- Tap it ----
    const tapAt = async (selector) => {
      const b = await page.locator(selector).first().boundingBox();
      await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    };
    const tapMenu = async (label) => {
      const b = await page.locator('.screen.pause button', { hasText: label }).boundingBox();
      await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    };
    await tapAt('.pause-btn');
    const paused = await until(page, (w) => w.paused === true, 2000);
    ledger.check(
      !!paused && paused.mode === 'racing' && paused.screen === 'paused' && (await menuShown(page)),
      scope,
      'tapping the pause button pauses',
      paused
        ? `screen ${paused.screen}, mode ${paused.mode}, menu shown`
        : 'probe never said paused',
    );
    const buttons = await menuButtons(page);
    ledger.check(
      buttons
        .map((b) => b.text)
        .join('|')
        .replace('Sound on', 'Sound')
        .replace(/Music[^|]*/, 'Music') === 'Resume|Restart|Sound|Music|Feedback|Quit to title',
      scope,
      'pause menu has exactly the six items',
      buttons.map((b) => b.text).join(' | '),
    );
    const small = buttons.filter((b) => b.h < MIN_TARGET);
    const outside = buttons.filter(
      (b) =>
        b.l < insets.left - 0.5 ||
        b.t < insets.top - 0.5 ||
        b.r > (profile.options.viewport?.width ?? 0) - insets.right + 0.5 ||
        b.b > (profile.options.viewport?.height ?? 0) - insets.bottom + 0.5,
    );
    ledger.check(
      small.length === 0 && outside.length === 0 && buttons.length === 6,
      scope,
      'pause menu fits and every item is 44 px tall',
      small.length || outside.length
        ? `small ${small.map((b) => b.text)}, outside ${outside.map((b) => b.text)}`
        : `${buttons.map((b) => round(b.h, 0)).join('/')} px tall, all inside`,
    );
    ledger.check(
      await page.evaluate(() => document.querySelector('.pause-btn')?.hidden === true),
      scope,
      'pause button steps aside for the menu',
      'hidden while the menu is up',
    );
    const frozen = await timeOver(page, 1500);
    ledger.check(
      frozen.a !== undefined && frozen.a === frozen.b,
      scope,
      'race time stands still while paused',
      `${round(frozen.a, 3)} -> ${round(frozen.b, 3)} s over 1.5 s`,
    );

    // ---- Manual pause survives a hidden tab coming back ----
    await setHidden(page, true);
    await sleep(300);
    await setHidden(page, false);
    await sleep(500);
    const kept = await probe(page);
    ledger.check(
      kept?.paused === true && (await menuShown(page)),
      scope,
      'manual pause survives visibility restore',
      `paused=${kept?.paused}, menu shown=${await menuShown(page)}`,
    );

    // ---- Resume, with no time jump ----
    await sleep(MENU_SETTLE_MS);
    const pausedAt = (await probe(page)).time;
    await page.evaluate(() => {
      document.addEventListener('click', () => (window.__resumeClickAt = performance.now()), {
        capture: true,
        once: true,
      });
    });
    await tapMenu('Resume');
    const resumed = await until(page, (w) => w.paused === false && w.screen === 'racing', 2000);
    await sleep(1200);
    const after = await page.evaluate(() => ({
      t: window.__winters.time,
      wall: (performance.now() - window.__resumeClickAt) / 1000,
    }));
    ledger.check(
      !!resumed && after.t > pausedAt,
      scope,
      'Resume continues the race',
      resumed
        ? `time ${round(pausedAt, 2)} -> ${round(after.t, 2)} s`
        : 'still paused after tapping Resume',
    );
    const advance = after.t - pausedAt;
    ledger.check(
      advance <= after.wall + RESUME_SLACK_S,
      scope,
      'resume with no time jump',
      `race advanced ${round(advance, 2)} s in ${round(after.wall, 2)} s of wall time after ~${round(frozen.b - pausedAt + 3, 1)} s paused (allowance ${RESUME_SLACK_S} s)`,
    );

    // ---- Auto-pause: hidden page, lost focus ----
    await setHidden(page, true);
    const auto = await until(page, (w) => w.paused === true, 2000);
    ledger.check(
      !!auto && (await menuShown(page)),
      scope,
      'auto-pause on a hidden page',
      auto ? 'paused, menu shown' : 'race kept running with the page hidden',
    );
    const t1 = auto?.time;
    await setHidden(page, false);
    await sleep(800);
    const still = await probe(page);
    ledger.check(
      still?.paused === true && still.time === t1 && (await menuShown(page)),
      scope,
      'auto-paused race stays paused when the page returns',
      `paused=${still?.paused}, time ${round(t1, 3)} -> ${round(still?.time, 3)} s, menu shown=${await menuShown(page)}`,
    );
    await sleep(MENU_SETTLE_MS);
    await tapMenu('Resume');
    await until(page, (w) => w.paused === false, 2000);
    await sleep(500);
    await loseFocus(page);
    const blurred = await until(page, (w) => w.paused === true, 2000);
    ledger.check(
      !!blurred,
      scope,
      'auto-pause when the window loses focus',
      blurred ? 'paused' : 'race kept running',
    );

    // ---- Sound, Restart, Quit, by touch ----
    await sleep(MENU_SETTLE_MS);
    await tapMenu('Sound');
    await sleep(200);
    const sound = await page.evaluate(() => ({
      item: document.querySelector('.screen.pause button[aria-pressed]')?.textContent,
      corner: document.querySelector('.mute')?.textContent,
    }));
    ledger.check(
      sound.item === 'Sound off' && sound.corner === 'Sound off',
      scope,
      'menu Sound toggles the sound',
      `menu "${sound.item}", corner "${sound.corner}"`,
    );
    await tapMenu('Sound');
    await sleep(200);
    ledger.check(
      (await page.locator('.screen.pause button', { hasText: 'Sound on' }).count()) === 1,
      scope,
      'menu Sound toggles back',
      'Sound on',
    );
    const before = (await probe(page)).time;
    await tapMenu('Restart');
    const restarted = await until(page, (w) => w.paused === false && w.time < before, 2000);
    await sleep(400);
    const run = await probe(page);
    ledger.check(
      !!restarted && run.screen === 'racing' && run.time < 3 && run.time > 0,
      scope,
      'menu Restart starts a new race',
      `time ${round(before, 1)} -> ${round(run?.time, 2)} s, screen ${run?.screen}`,
    );
    await tapAt('.pause-btn');
    await until(page, (w) => w.paused === true, 2000);
    await sleep(MENU_SETTLE_MS);
    await tapMenu('Quit to title');
    const title = await until(page, (w) => w.mode === 'title', 2000);
    await sleep(300);
    ledger.check(
      !!title && (await page.locator('.title-card').isVisible()) && !(await menuShown(page)),
      scope,
      'menu Quit returns to the title',
      title ? `mode ${title.mode}, title card shown` : 'never reached the title',
    );
    await sleep(MENU_SETTLE_MS);
    await page.locator('[data-menu-id="single-race"]').tap();
    const start = await page.locator('button.race-play').boundingBox();
    await page.touchscreen.tap(start.x + start.width / 2, start.y + start.height / 2);
    const again = await until(page, (w) => w.mode === 'racing' && w.screen === 'racing', 3000);
    ledger.check(
      !!again && again.time < 3,
      scope,
      'a race starts cleanly after Quit',
      again ? `time ${round(again.time, 2)} s` : 'did not start',
    );

    // ---- This race was started by a tap, so the sound is really up: it must stay held ----
    await sleep(2000);
    await tapAt('.pause-btn');
    await until(page, (w) => w.paused === true, 2000);
    const held = await probe(page);
    ledger.check(
      held?.audioPaused === true,
      scope,
      'pausing holds the music',
      `audioPaused=${held?.audioPaused}`,
    );
    await setHidden(page, true);
    await sleep(300);
    await setHidden(page, false);
    await sleep(500);
    const quiet = await probe(page);
    ledger.check(
      quiet?.paused === true && quiet.audioPaused === true,
      scope,
      'a paused race stays silent when the page returns',
      `paused=${quiet?.paused}, audioPaused=${quiet?.audioPaused}`,
    );
    // One sound toggle under the menu: the menu's own item. The corner toggle is hidden, and the
    // item still works on this tap-started race (its label and the corner's follow it).
    await sleep(MENU_SETTLE_MS);
    const corner = await page.evaluate(() => {
      const m = document.querySelector('.mute');
      const b = m?.getBoundingClientRect();
      return !!b && b.width > 0 && b.height > 0;
    });
    await tapMenu('Sound');
    await sleep(200);
    const follows = await page.evaluate(() => ({
      item: document.querySelector('.screen.pause button[aria-pressed]')?.textContent,
      corner: document.querySelector('.mute')?.textContent,
    }));
    ledger.check(
      !corner && follows.item === 'Sound off' && follows.corner === 'Sound off',
      scope,
      'one sound toggle under the menu',
      `corner toggle shown=${corner}; menu item says "${follows.item}", corner label "${follows.corner}"`,
    );
    await tapMenu('Sound');
    await sleep(200);
    // The click that brings the window back must not press a menu item.
    await sleep(MENU_SETTLE_MS);
    const timeBefore = (await probe(page)).time;
    await loseFocus(page);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await tapMenu('Restart');
    await sleep(500);
    const returned = await probe(page);
    ledger.check(
      returned.paused === true && returned.time >= timeBefore,
      scope,
      'the click that returns the window does not press a menu item',
      `paused=${returned.paused}, time ${round(timeBefore, 2)} -> ${round(returned.time, 2)} s (a restart would reset it)`,
    );
    await sleep(MENU_SETTLE_MS);
    await tapMenu('Resume');
    const going = await until(page, (w) => w.paused === false, 2000);
    await sleep(300);
    ledger.check(
      !!going && (await probe(page)).audioPaused === false,
      scope,
      'Resume lets the music go again',
      `audioPaused=${(await probe(page)).audioPaused}`,
    );
  } catch (e) {
    ledger.fail(scope, 'pause checks aborted', String(e?.message ?? e).split('\n')[0]);
  } finally {
    ledger.check(
      problems.length === 0,
      scope,
      'pause: no page errors',
      problems.length ? problems.slice(0, 2).join(' | ') : '0 errors',
    );
    await context.close().catch(() => undefined);
  }
}

/** The keyboard side of pause, on a desktop-sized page. */
export async function checkPauseDesktop({ browser, url, ledger }) {
  const scope = 'desktop (keyboard)';
  const context = await browser.newContext({ viewport: { width: 1440, height: 810 } });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (e) =>
    problems.push(e.message + ' @ ' + (e.stack || '').split('\n').slice(1, 5).join(' | ')),
  );
  try {
    await page.goto(`${url}${forCourse('?probe&play')}`, { waitUntil: 'load' });
    if (!(await until(page, (w) => w.mode === 'racing' && w.time > 1, 30_000)))
      return ledger.fail(scope, 'pause: race started', 'no race within 30 s');
    ledger.check(
      await page.evaluate(() => document.querySelector('.pause-btn')?.hidden !== false),
      scope,
      'no on-screen pause button on a desktop',
      'hidden',
    );
    const focused = () => page.evaluate(() => document.activeElement?.textContent);

    // Esc pauses, P resumes.
    await page.keyboard.press('Escape');
    const esc = await until(page, (w) => w.paused === true, 2000);
    ledger.check(
      !!esc && (await menuShown(page)),
      scope,
      'Esc pauses',
      esc ? 'paused, menu shown' : 'no pause',
    );
    const frozen = await timeOver(page, 1200);
    ledger.check(
      frozen.a === frozen.b,
      scope,
      'race time stands still while paused',
      `${round(frozen.a, 3)} -> ${round(frozen.b, 3)} s`,
    );
    await page.keyboard.press('p');
    const back = await until(page, (w) => w.paused === false, 2000);
    ledger.check(
      !!back && !(await menuShown(page)),
      scope,
      'P resumes',
      back ? 'racing' : 'still paused',
    );

    // Arrows move the cursor, Enter presses it.
    await page.keyboard.press('Escape');
    await until(page, (w) => w.paused === true, 2000);
    await sleep(MENU_SETTLE_MS);
    const start = await focused();
    await page.keyboard.press('ArrowDown');
    const second = await focused();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    const wrapped = await focused();
    ledger.check(
      start === 'Resume' && second === 'Restart' && wrapped === 'Quit to title',
      scope,
      'arrows move the menu cursor',
      `Resume -> ${second} -> (up, up) ${wrapped}`,
    );
    await page.keyboard.press('ArrowDown'); // Resume again
    await page.keyboard.press('ArrowDown'); // Restart
    const before = (await probe(page)).time;
    await page.keyboard.press('Enter');
    const restarted = await until(page, (w) => w.paused === false && w.time < before, 2000);
    ledger.check(
      !!restarted,
      scope,
      'Enter on Restart starts a new race (right after an arrow)',
      restarted ? `time ${round(before, 1)} -> ${round(restarted.time, 2)} s` : 'did not restart',
    );

    // Held keys are flushed on resume: ArrowRight held through the pause does not steer.
    await sleep(1000);
    // Held only briefly, so the rider is mid-lane (not against the edge) when the menu opens.
    await page.keyboard.down('ArrowRight');
    await sleep(150);
    await page.keyboard.press('Escape');
    await until(page, (w) => w.paused === true, 2000);
    await sleep(MENU_SETTLE_MS);
    await page.keyboard.press('p');
    // Measured from the first resumed frame, so steering that dies out within a few steps is seen.
    const w0 = (await until(page, (w) => w.paused === false, 2000)) ?? (await probe(page));
    await sleep(1000);
    const w1 = await probe(page);
    // Only meaningful if the race really ran in that window (a loaded machine can starve it).
    const ran = w1.time - w0.time;
    ledger.check(
      Math.abs(w1.d - w0.d) < 0.3 && ran >= 0.4,
      scope,
      'a key held through the pause is flushed on resume',
      `lateral ${round(w0.d, 2)} -> ${round(w1.d, 2)} m over ${round(ran, 2)} s of race with ArrowRight still down (steering would move it >0.3)`,
    );
    await page.keyboard.up('ArrowRight');
    await sleep(100);
    await page.keyboard.down('ArrowLeft');
    const e0 = (await probe(page)).d;
    const moved = await until(page, (w) => w.d - e0 < -0.3, 5000);
    await page.keyboard.up('ArrowLeft');
    ledger.check(
      !!moved,
      scope,
      'steering works again after the keys are let go',
      moved
        ? `${round(e0, 2)} -> ${round(moved.d, 2)} m`
        : `lateral stayed ${round(e0, 2)} m with ArrowLeft down`,
    );

    // Auto-pause by keyboard-less means, and the manual pause surviving the tab coming back.
    await sleep(500);
    await setHidden(page, true);
    const hidden = await until(page, (w) => w.paused === true, 2000);
    await setHidden(page, false);
    await sleep(600);
    ledger.check(
      !!hidden && (await probe(page)).paused === true && (await menuShown(page)),
      scope,
      'auto-pause on a hidden page, and it stays paused',
      hidden ? 'paused, still paused on return' : 'race kept running',
    );
    await sleep(MENU_SETTLE_MS);
    await page.keyboard.press('Escape');
    await until(page, (w) => w.paused === false, 2000);
    await page.keyboard.press('Escape');
    await until(page, (w) => w.paused === true, 2000);
    await setHidden(page, true);
    await sleep(200);
    await setHidden(page, false);
    await sleep(500);
    ledger.check(
      (await probe(page)).paused === true,
      scope,
      'manual pause survives visibility restore',
      'still paused',
    );

    // The menu keeps the keyboard when a click on the backdrop takes the focus away.
    await sleep(MENU_SETTLE_MS);
    await page.mouse.click(8, 8);
    await sleep(200);
    await page.keyboard.press('ArrowDown');
    const afterBackdrop = await focused();
    ledger.check(
      afterBackdrop === 'Resume' || afterBackdrop === 'Restart',
      scope,
      'arrows still move the cursor after a click on the backdrop',
      `focus on "${afterBackdrop}"`,
    );
    ledger.check(
      (await probe(page)).paused === true && (await menuShown(page)),
      scope,
      'a click on the backdrop does not unpause',
      'still paused',
    );
    // The menu's Sound item follows the M key.
    await page.keyboard.press('m');
    await sleep(200);
    const label = await page.evaluate(
      () => document.querySelector('.screen.pause button[aria-pressed]')?.textContent,
    );
    ledger.check(
      label === 'Sound off',
      scope,
      'menu Sound follows the M key',
      `menu says "${label}"`,
    );
    await page.keyboard.press('m');
    // The key that returns the window is not a menu choice: refocus, then Enter at once.
    await sleep(MENU_SETTLE_MS);
    const keyBefore = (await probe(page)).time;
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.keyboard.press('Enter');
    await sleep(400);
    ledger.check(
      (await probe(page)).paused === true && (await probe(page)).time >= keyBefore,
      scope,
      'the key that returns the window does not press a menu item',
      'still paused, time not reset',
    );

    // Quit to title from the keyboard.
    await sleep(MENU_SETTLE_MS);
    for (let i = 0; i < 4 && (await focused()) !== 'Quit to title'; i++)
      await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
    const title = await until(page, (w) => w.mode === 'title', 2000);
    ledger.check(
      !!title,
      scope,
      'Quit to title from the keyboard',
      title ? 'title' : 'never got there',
    );
  } catch (e) {
    ledger.fail(scope, 'pause checks aborted', String(e?.message ?? e).split('\n')[0]);
  } finally {
    ledger.check(
      problems.length === 0,
      scope,
      'pause: no page errors',
      problems.length ? problems.slice(0, 2).join(' | ') : '0 errors',
    );
    await context.close().catch(() => undefined);
  }
}
