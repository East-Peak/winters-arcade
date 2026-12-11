import { MATCH_ACTION, MATCH_POPUP, DOUBLE_MATCH_POPUP } from './lib/matchChecks.mjs';
/* global Event, document, window, performance, MutationObserver, innerWidth, innerHeight, getComputedStyle, devicePixelRatio, matchMedia, setTimeout, URL, requestAnimationFrame */
// Mobile-emulation acceptance checks for Winters Arcade (Slice 1 spec, "4. Acceptance").
// usage: npm run check:mobile            (builds first; serves dist/ with `vite preview`)
//        node scripts/check-mobile.mjs [--only <profile substring>] [--no-playthrough] [--allow-fallback-fonts] [--pause-only] [--bubble-only] [--touch-only] (--only desktop runs just the keyboard run)
// Exact selection: --profile <name> | --shard i/n; --list-profiles lists runnable units.
// CHECK_PORT overrides the free preview port; CHECK_OUTPUT_DIR isolates screenshots.
// Exits non-zero if any check FAILs. Screenshots land in check-output/ (gitignored).
// The page is loaded with ?probe: window.__winters = { mode, time, s, d, busts, phase, action, course, moto, pickups, riders } is refreshed every frame.
import { devices } from 'playwright';
import { mobileUnitNames, parseSelection, selectProfiles } from './lib/fastGate.mjs';
import { mkdirSync, readFileSync } from 'node:fs';
import { CHECK_COURSE, forCourse } from './lib/checkCourse.mjs';
import { climbCardSeekAt, climbSampleFrom, courseFromProbe, firstKomAt } from './lib/course.mjs';
import { createLedger, withBrowserAndServer } from './lib/harness.mjs';
import { checkBanners, reportBannerLog, watchBanners } from './lib/bannerChecks.mjs';
import { checkPauseDesktop, checkPauseTouch } from './lib/pauseChecks.mjs';
import { reportReadouts, reportWords, sampleReadouts, sampleWords } from './lib/readouts.mjs';

const OUT = process.env.CHECK_OUTPUT_DIR || 'check-output';
const RUN_TIMEOUT_MS = 8 * 60_000;
const FPS_SAMPLE_MS = 5000;
// Where the game calls a rider over the yellow line (TUNING.centerline.overLineD).
const YELLOW_LINE_D = -0.3;
// The probe rider's lane: it steers back to LANE_CENTRE once it is, or is heading, below LANE_LOW or above 2.6. Early enough that
// the fast right-hander's drift (over a metre before a touch lands) never takes it across the line.
const LANE_LOW = 1.4;
const LANE_CENTRE = 1.9;
// Steering takes frames to land and the corner keeps pushing meanwhile, so the probe looks this far
// ahead (seconds of its own sideways speed) before it decides it is near the edge.
const LANE_LOOKAHEAD_S = 0.8;
const IG_UA_SUFFIX =
  ' Instagram 330.0.0.12.113 (iPhone14,5; iOS 16_6; en_US; en-US; scale=3.00; 1170x2532; 570000000)';

// Chromium cannot reproduce the notch itself, so safe-area insets are injected over CDP.
const NOTCH_PORTRAIT = { top: 47, bottom: 34, left: 0, right: 0 };
const NOTCH_LANDSCAPE = { top: 0, bottom: 21, left: 47, right: 47 };
const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

const PROFILES = [
  {
    name: 'iPhone 13',
    options: devices['iPhone 13'],
    insets: NOTCH_PORTRAIT,
    mustPlace: true,
    easeTest: true,
  },
  {
    name: 'iPhone 13 landscape',
    options: devices['iPhone 13 landscape'],
    insets: NOTCH_LANDSCAPE,
    landscape: true,
    easeTest: true,
  },
  { name: 'Pixel 7', options: devices['Pixel 7'], playOutPodium: true },
  { name: 'iPhone SE', options: devices['iPhone SE'] },
  {
    // The in-app browser has a top bar and a bottom toolbar: a shorter viewport, no safe-area inset left.
    name: 'Instagram in-app',
    options: {
      ...devices['iPhone 13'],
      userAgent: devices['iPhone 13'].userAgent + IG_UA_SUFFIX,
      viewport: { width: 390, height: 664 },
    },
  },
];

/**
 * Layout-only runs: the start of a race checked on the other layouts the phone code draws. The
 * 844x300 landscape is Safari's bars eating a phone's height; ?hand=left mirrors the controls;
 * ?steer=buttons is the two-arrow steering kept for comparison; ?laps=3 puts the lap counter on
 * the strip (its own thumb and bubble runs are skipped: laps change nothing there).
 */
const LAYOUTS = [
  {
    name: 'landscape 844x300',
    options: { ...devices['iPhone 13 landscape'], viewport: { width: 844, height: 300 } },
    insets: NOTCH_LANDSCAPE,
  },
  {
    name: 'mirrored portrait',
    options: devices['iPhone 13'],
    insets: NOTCH_PORTRAIT,
    query: '&hand=left',
    hand: 'left',
  },
  {
    name: 'mirrored landscape',
    options: devices['iPhone 13 landscape'],
    insets: NOTCH_LANDSCAPE,
    query: '&hand=left',
    hand: 'left',
  },
  {
    name: 'two arrows',
    options: devices['iPhone 13'],
    insets: NOTCH_PORTRAIT,
    query: '&steer=buttons',
    buttons: true,
  },
  // A race of three laps: the strip carries the lap counter beside the clock.
  {
    name: 'three laps portrait',
    options: devices['iPhone 13'],
    insets: NOTCH_PORTRAIT,
    query: '&laps=3',
    laps: 3,
  },
  {
    name: 'three laps landscape',
    options: devices['iPhone 13 landscape'],
    insets: NOTCH_LANDSCAPE,
    query: '&laps=3',
    laps: 3,
  },
];

const args = process.argv.slice(2);
const selection = parseSelection(args);
const only = selection.only ?? '';
const playthrough = !args.includes('--no-playthrough');
const allowFallbackFonts = args.includes('--allow-fallback-fonts');
/** Only the pause checks (fast): the played race on each profile is skipped. */
const pauseOnly = args.includes('--pause-only');
/** Only the ref-bubble checks (fast): one short race per phone that crosses the line on purpose. */
const bubbleOnly = args.includes('--bubble-only');
/** Only the thumb checks of their own (fast): the regions by coordinates and the touch lifecycle. */
const touchOnly = args.includes('--touch-only');
// Keep legacy substring selection and default execution order intact. Exact selection/sharding
// owns each full profile, supplementary layout, and desktop run exactly once.
const titleProfiles = playthrough
  ? PROFILES
  : [...PROFILES, { ...LAYOUTS[0], name: 'iPhone 13 short landscape' }];
const names = mobileUnitNames(
  titleProfiles.map((p) => p.name),
  LAYOUTS.filter((p) => !p.laps || CHECK_COURSE === 'winters').map((p) => p.name),
  { playthrough, pauseOnly, bubbleOnly, touchOnly },
);
if (selection.list) {
  console.log(names.join('\n'));
  process.exit(0);
}
const selected = new Set(selectProfiles(names, selection));
const selectedExactly = selection.profile !== undefined || selection.shard !== undefined;
mkdirSync(OUT, { recursive: true });
const ledger = createLedger();

/** The Register URL the app is supposed to link to, read from the source of truth. */
const EXPECTED_REGISTER = /register:\s*'([^']+)'/.exec(readFileSync('src/ui/copy.ts', 'utf8'))?.[1];
/**
 * The ref's longest line (a third close call in a minute), read from the source of truth; the
 * penalty words are "a second" at the tuned one-second penalty.
 */
const REF_LONGEST = /REF_YELL_REPEAT = `([^`]+)`/
  .exec(readFileSync('src/ui/copy.ts', 'utf8'))?.[1]
  ?.replace('${PENALTY.amount}', 'a second');

/** The disqualified results' headline and its line, read from the source of truth. */
const DQ_COPY = /DQ = \{\s*headline: '([^']+)',\s*body: '([^']+)'/.exec(
  readFileSync('src/ui/copy.ts', 'utf8'),
);

/** Runs in the page before any app code: records AudioContexts and frame times. */
function installProbes() {
  window.__audio = [];
  for (const key of ['AudioContext', 'webkitAudioContext']) {
    const Native = window[key];
    if (!Native) continue;
    window[key] = new Proxy(Native, {
      construct(target, argv, newTarget) {
        const ctx = Reflect.construct(target, argv, newTarget);
        window.__audio.push(ctx);
        return ctx;
      },
    });
  }
  window.__podiumAt = null;
  window.__clicks = [];
  document.addEventListener(
    'click',
    (e) =>
      window.__clicks.push({
        at: performance.now() - (window.__podiumAt ?? performance.now()),
        on: e.target?.className,
      }),
    true,
  );
  new MutationObserver(() => {
    if (window.__podiumAt === null && document.querySelector('.wp-root:not(.wp-none)')) {
      window.__podiumAt = performance.now();
    }
  }).observe(document, { childList: true, subtree: true });
  window.__frames = null;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) =>
    raf((t) => {
      window.__frames?.push(t);
      cb(t);
    });
}

const round = (n, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * After a control is released: the same 300 ms as ever, and then at least three frames drawn since
 * the release. A released control clears on the game's next frame, so on a machine that draws a
 * frame in under 100 ms this is the 300 ms alone; on a slow runner 300 ms can be less than one
 * frame, and the check would read the label before the game had a chance to change it. If the
 * frames never come, it returns after 5 s and the check that follows judges what is on screen.
 */
async function settleAfterRelease(page, sinceFrame) {
  await sleep(300);
  await page
    .waitForFunction((n) => (window.__wintersRendered ?? 0) >= n + 3, sinceFrame, {
      timeout: 5_000,
      polling: 30,
    })
    .catch(() => {});
}
const drawnFrames = (page) => page.evaluate(() => window.__wintersRendered ?? 0);
const hasInsets = (i) => Object.values(i).some((v) => v > 0);

async function insetsOf(page) {
  return page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.cssText =
      'position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    document.body.append(probe);
    const s = getComputedStyle(probe);
    const v = {
      top: parseFloat(s.paddingTop),
      right: parseFloat(s.paddingRight),
      bottom: parseFloat(s.paddingBottom),
      left: parseFloat(s.paddingLeft),
    };
    probe.remove();
    return v;
  });
}

const winters = (page) => page.evaluate(() => window.__winters ?? null);

async function scrollMetrics(page) {
  return page.evaluate(() => ({
    sh: document.documentElement.scrollHeight,
    ih: innerHeight,
    sw: document.documentElement.scrollWidth,
    iw: innerWidth,
  }));
}

/**
 * Runs in the page (self-contained: it is also sent as source by `bubbleSnapshot`). Rendered elements
 * matched by `selectors` (and, with `descend`, everything inside them) that poke outside the viewport
 * shrunk by `insets`, plus (with `descend`) elements whose text spills out of their own box.
 */
function insideInPage({ selectors, insets, descend }) {
  const vw = innerWidth;
  const vh = innerHeight;
  const describe = (e) =>
    e.tagName.toLowerCase() +
    (typeof e.className === 'string' && e.className.trim()
      ? '.' + e.className.trim().split(/\s+/).join('.')
      : '') +
    '[' +
    (e.textContent ?? '').trim().slice(0, 18) +
    ']';
  const nodes = [];
  for (const sel of selectors) {
    for (const root of document.querySelectorAll(sel)) {
      nodes.push(root, ...(descend ? root.querySelectorAll('*') : []));
    }
  }
  const rendered = [...new Set(nodes)].filter((e) => {
    // Only the tick strip intentionally clips horizontal content. Check its viewport, not offscreen ticks.
    if (e.closest('.race-ticks') && !e.matches('.race-ticks')) return false;
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden';
  });
  const bad = [];
  const spill = [];
  for (const e of rendered) {
    const b = e.getBoundingClientRect();
    const over = Math.max(
      insets.left - b.left,
      insets.top - b.top,
      b.right - (vw - insets.right),
      b.bottom - (vh - insets.bottom),
      0,
    );
    if (over > 0.5)
      bad.push({
        el: describe(e),
        over: Math.round(over * 10) / 10,
        box: [b.left, b.top, b.right, b.bottom].map(Math.round),
      });
    if (
      descend &&
      !e.matches('.race-ticks') &&
      e.clientWidth > 0 &&
      e.scrollWidth > e.clientWidth + 1
    ) {
      spill.push({ el: describe(e), scrollWidth: e.scrollWidth, clientWidth: e.clientWidth });
    }
  }
  bad.sort((a, b) => b.over - a.over);
  return { bad, spill, n: rendered.length };
}

/** See `insideInPage`. */
async function measureInside(page, selectors, insets, descend = false) {
  return page.evaluate(insideInPage, { selectors, insets, descend });
}

function reportInside(scope, name, m, insets, what) {
  const label = hasInsets(insets) ? 'inside safe area' : 'inside viewport';
  ledger.check(
    m.n > 0 && m.bad.length === 0,
    scope,
    `${name} ${label}`,
    m.n === 0
      ? `nothing rendered for ${what}`
      : m.bad.length
        ? `${m.bad.length}/${m.n} outside, worst ${JSON.stringify(m.bad[0])}`
        : `${m.n} elements inside${hasInsets(insets) ? ' ' + JSON.stringify(insets) : ''}`,
  );
}

/**
 * The disqualified results on cue: a run that places never shows them, so the results screen it did
 * reach is given the headline and line `resultsScreen` builds for a disqualified rider (an `h1.logo`
 * and a `.blurb` in place of the time) as the plain results (no podium behind them), measured, and put back.
 */
async function checkDisqualifiedResults(page, scope, fontNote) {
  if (!DQ_COPY) return ledger.fail(scope, 'results as disqualified', 'no DQ copy found in copy.ts');
  const swapped = await page.evaluate(([, headline, body]) => {
    const h1 = document.querySelector('.screen .card h1');
    const time = document.querySelector('.screen .card .result-time');
    if (!h1 || !time) return null;
    // A disqualified rider gets no ceremony, so the real screen is never the narrow card beside the podium.
    const screen = document.querySelector('.screen');
    const was = {
      h1: [h1.className, h1.innerHTML],
      time: [time.className, time.innerHTML],
      over: screen.classList.contains('over-podium'),
    };
    screen.classList.remove('over-podium');
    h1.className = 'logo';
    h1.textContent = headline;
    time.className = 'blurb';
    time.textContent = body;
    time.dataset.swapped = '1';
    return was;
  }, DQ_COPY);
  if (!swapped)
    return ledger.fail(scope, 'results as disqualified', 'no headline or time on the results');
  const m = await measureInside(page, ['.screen .card'], NO_INSETS, true);
  ledger.check(
    m.bad.length === 0,
    scope,
    `results as disqualified fit viewport${fontNote}`,
    m.bad.length
      ? `${m.bad.length}/${m.n} clipped, worst ${JSON.stringify(m.bad[0])}`
      : `${m.n} elements inside`,
  );
  ledger.check(
    m.spill.length === 0,
    scope,
    `results as disqualified no spilled text${fontNote}`,
    m.spill.length ? JSON.stringify(m.spill.slice(0, 2)) : 'every element holds its content',
  );
  await page.evaluate((was) => {
    const h1 = document.querySelector('.screen .card h1');
    const time = document.querySelector('.screen .card [data-swapped]');
    [h1.className, h1.innerHTML] = was.h1;
    [time.className, time.innerHTML] = was.time;
    delete time.dataset.swapped;
    document.querySelector('.screen').classList.toggle('over-podium', was.over);
  }, swapped);
}

/** The help owns one scrolling body; its header and native card always fit the safe viewport. */
async function checkHowTo(page, scope, insets, shot) {
  await page.locator('button.season-help').click();
  const dialog = page.locator('dialog.season-help-panel');
  await dialog.waitFor({ state: 'visible' });
  const fit = await dialog.evaluate((node) => {
    const box = node.getBoundingClientRect();
    const header = node.querySelector('.howto-header').getBoundingClientRect();
    const body = node.querySelector('.howto-body');
    return {
      left: box.left,
      top: box.top,
      right: box.right,
      bottom: box.bottom,
      width: innerWidth,
      height: innerHeight,
      headerBottom: header.bottom,
      headingFocused: document.activeElement === node.querySelector('h2'),
      bodyFits: body.scrollWidth <= body.clientWidth + 1,
      cardFits: node.scrollHeight <= node.clientHeight + 1,
    };
  });
  ledger.check(
    fit.left >= insets.left &&
      fit.right <= fit.width - insets.right &&
      fit.top >= insets.top &&
      fit.bottom <= fit.height - insets.bottom &&
      fit.headerBottom <= fit.bottom &&
      fit.bodyFits &&
      fit.cardFits,
    scope,
    'How to play fits with only its body scrolling',
    JSON.stringify(fit),
  );
  ledger.check(fit.headingFocused, scope, 'How to play heading receives focus');
  await shot('howto');
  const headerStays = await dialog.evaluate((node) => {
    const header = node.querySelector('.howto-header');
    const top = header.getBoundingClientRect().top;
    const body = node.querySelector('.howto-body');
    body.scrollTop = body.scrollHeight;
    return header.getBoundingClientRect().top === top;
  });
  ledger.check(headerStays, scope, 'How to play header stays visible while body scrolls');
  await page.locator('.howto-close').click();
  await dialog.waitFor({ state: 'hidden' });
  ledger.check(
    await page.locator('.season-help').evaluate((node) => document.activeElement === node),
    scope,
    'How to play restores trigger focus',
  );
  for (const path of ['Escape', 'backdrop']) {
    await page.locator('button.season-help').click();
    if (path === 'Escape') await page.keyboard.press('Escape');
    else {
      const box = await dialog.boundingBox();
      await page.mouse.click(box.x - 6, box.y + 20);
    }
    await dialog.waitFor({ state: 'hidden' });
    ledger.check(
      await page.locator('.season-help').evaluate((node) => document.activeElement === node),
      scope,
      `How to play closes via ${path} and restores focus`,
    );
  }
}

/** A full-screen menu (title or results): card contents fit the viewport and the safe area, nothing spills, nothing scrolls. */
async function checkScreenFit(page, scope, screenName, insets, fontNote) {
  const sel = ['.screen .card', '.screen .season-card', '.mute'];
  const plain = await measureInside(page, sel, NO_INSETS, true);
  ledger.check(
    plain.n > 0 && plain.bad.length === 0,
    scope,
    `${screenName} fits viewport${fontNote}`,
    plain.bad.length
      ? `${plain.bad.length}/${plain.n} clipped, worst ${JSON.stringify(plain.bad[0])}`
      : `${plain.n} elements inside`,
  );
  if (hasInsets(insets))
    reportInside(
      scope,
      `${screenName}${fontNote}`,
      await measureInside(page, sel, insets, true),
      insets,
      sel.join(','),
    );
  ledger.check(
    plain.spill.length === 0,
    scope,
    `${screenName} no spilled text${fontNote}`,
    plain.spill.length
      ? JSON.stringify(plain.spill.slice(0, 2))
      : 'every element holds its content',
  );
  const sc = await page.evaluate(() => {
    const s = document.querySelector('.screen');
    return s && { sh: s.scrollHeight, ch: s.clientHeight };
  });
  ledger.check(
    !!sc && sc.sh <= sc.ch + 1,
    scope,
    `${screenName} .screen needs no scrolling`,
    sc ? `scrollHeight ${sc.sh} vs clientHeight ${sc.ch}` : 'no .screen',
  );
}

async function checkRegister(page, scope, screenName) {
  const link = await page.evaluate(() => {
    const a = document.querySelector('a.btn.link');
    if (!a) return null;
    const r = a.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return {
      href: a.href,
      w: r.width,
      h: r.height,
      visible: r.width > 0 && r.height > 0 && getComputedStyle(a).visibility !== 'hidden',
      inView: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
      hitOk: !!hit && (hit === a || a.contains(hit)),
    };
  });
  const hrefOk = !!link && !!EXPECTED_REGISTER && link.href === new URL(EXPECTED_REGISTER).href;
  ledger.check(
    !!link && link.visible && link.h >= 44 && link.inView && link.hitOk && hrefOk,
    scope,
    `${screenName} register link`,
    link
      ? `h=${round(link.h)}px (>=44), in view=${link.inView}, hit-test ok=${link.hitOk}, href ${hrefOk ? 'matches copy.ts' : `MISMATCH ${link.href} vs ${EXPECTED_REGISTER}`}`
      : 'no http(s) target=_blank anchor',
  );
}

async function checkNoOverflow(page, scope, where) {
  const m = await scrollMetrics(page);
  ledger.check(
    m.sh <= m.ih && m.sw <= m.iw,
    scope,
    `no page overflow (${where})`,
    `scrollH ${m.sh}/${m.ih}, scrollW ${m.sw}/${m.iw}`,
  );
}

const touchPoint = (x, y) => [{ x, y, id: 1 }];

/** A one-finger drag by CDP touch events, then: nothing scrolled, zoomed or panned. */
async function drag(page, cdp, scope, label, [x0, y0], [x1, y1], extra) {
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: touchPoint(x0, y0),
  });
  for (let i = 1; i <= 8; i++) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: touchPoint(x0 + ((x1 - x0) * i) / 8, y0 + ((y1 - y0) * i) / 8),
    });
    await sleep(30);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(150);
  const s = await page.evaluate(() => ({
    scale: window.visualViewport.scale,
    offsetTop: window.visualViewport.offsetTop,
    scrollY: window.scrollY,
    screenTop: document.querySelector('.screen')?.scrollTop ?? null,
  }));
  const ok =
    s.scale === 1 &&
    s.offsetTop === 0 &&
    s.scrollY === 0 &&
    (extra !== 'screen' || s.screenTop === 0);
  ledger.check(
    ok,
    scope,
    `drag on ${label} does not scroll`,
    `scrollY=${s.scrollY}, visualViewport scale=${s.scale} offsetTop=${s.offsetTop}${extra === 'screen' ? `, .screen scrollTop=${s.screenTop}` : ''}`,
  );
}

async function hold(cdp, x, y, ms) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touchPoint(x, y) });
  await sleep(ms);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** The thumb regions, by name (src/input/touchLayout.ts): their rectangles are what answers a touch. */
const CONTROLS = {
  steer: '.wa-steer',
  push: '.wa-push',
  ease: '.wa-ease',
  boost: '.wa-action',
};
/** Every region's box, and its centre (CDP coordinates). */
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
          w: b.width,
          h: b.height,
          x: b.left + b.width / 2,
          y: b.top + b.height / 2,
        };
    }
    return out;
  }, CONTROLS);

/**
 * Several fingers by CDP, each by id: a touchStart or touchMove carries every finger still down,
 * a touchEnd the one that lifts (Chromium releases exactly those).
 */
function createTouches(cdp) {
  const down = new Map();
  const all = () => [...down.entries()].map(([id, [x, y]]) => ({ x, y, id }));
  return {
    async down(id, x, y) {
      down.set(id, [x, y]);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: all() });
    },
    async move(id, x, y) {
      down.set(id, [x, y]);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: all() });
    },
    async up(id) {
      const p = down.get(id);
      if (!p) return;
      down.delete(id);
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        touchPoints: [{ x: p[0], y: p[1], id }],
      });
    },
    async upAll() {
      for (const id of [...down.keys()]) await this.up(id);
    },
  };
}

/** Steer by dragging: down at the region's centre, drag `dir` x 44 px (full lock), hold `ms` (or until `until()`), lift. */
async function steerHold(cdp, steer, dir, ms, until = null) {
  const t = createTouches(cdp);
  await t.down(91, steer.x, steer.y);
  for (let i = 1; i <= 4; i++) await t.move(91, steer.x + (dir * 44 * i) / 4, steer.y);
  if (until) {
    // Hold up to `ms`, and let go as soon as `until()` says the steering has done its job.
    for (const end = Date.now() + ms; Date.now() < end && !(await until());) await sleep(30);
  } else await sleep(ms);
  await t.up(91);
}

/**
 * Steer back to `target` with the thumb kept down: its drag follows the error each time `read()` says
 * where the rider is (the drag is the steering: dead centre 6 px, full lock 40 px), so it eases off as it
 * arrives instead of swinging past. Lets go within `tolerance` m of the target, when `read()` gives null
 * (not racing), or after `ms`.
 */
async function steerToLane(cdp, steer, read, target, ms, tolerance = 0.2) {
  const DEAD = 6;
  const FULL = 40;
  // Sideways speed per metre off the lane is GAIN x 5.4 m/s. Frames and touch events lag by a third of a
  // second or more on the software renderer, so the loop only stays calm below about 3 per second.
  const GAIN = 0.35; // full lock at 2.9 m off
  const t = createTouches(cdp);
  await t.down(91, steer.x, steer.y);
  for (const end = Date.now() + ms; Date.now() < end;) {
    const d = await read();
    if (d === null || Math.abs(target - d) <= tolerance) break;
    const u = Math.max(-1, Math.min(1, (target - d) * GAIN));
    await t.move(
      91,
      steer.x + Math.sign(u) * (DEAD + 2 + Math.abs(u) * (FULL - DEAD - 2)),
      steer.y,
    );
    await sleep(20);
  }
  await t.up(91);
}

/** What the controls are doing right now, as drawn: which regions are held, and the effort classes. */
const controlState = (page) =>
  page.evaluate(() => {
    const c = document.querySelector('.wa-controls');
    const held = [...document.querySelectorAll('.wa-region.wa-down')].map((e) =>
      ['steer', 'push', 'ease', 'action'].find((k) => e.classList.contains(`wa-${k}`)),
    );
    return {
      held,
      pushing: !!c?.classList.contains('wa-pushing'),
      easing: !!c?.classList.contains('wa-easing'),
      probePush: window.__winters?.riders?.[0]?.pushing === true,
      probeEase: window.__winters?.riders?.[0]?.easing === true,
      d: window.__winters?.d,
    };
  });

/**
 * One job per thumb, as the shared layout draws it: a steering region on the steering side,
 * full lock reachable from every start (40 px in from the screen edge); the effort column on the
 * other side with BOOST above PUSH, EASE below PUSH (portrait) or beside it (landscape), 12 px
 * dead gaps between them. Every region a real target, inside the safe area, clear of the others;
 * the drawn rings fit inside their regions and keep off the rider.
 */
async function checkControls(page, scope, insets, hand = 'right') {
  const r = await page.evaluate((controls) => {
    const box = (e) => {
      const b = e?.getBoundingClientRect();
      return b && b.width > 0
        ? { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }
        : null;
    };
    const boxes = {};
    for (const [name, sel] of Object.entries(controls))
      boxes[name] = box(document.querySelector(sel));
    return {
      vw: innerWidth,
      vh: innerHeight,
      boxes,
      rings: {
        push: box(document.querySelector('.wa-push .wa-ring')),
        boost: box(document.querySelector('.wa-action .wa-ring')),
        ease: box(document.querySelector('.wa-ease .wa-pill')),
      },
      text: document.querySelector('.wa-action')?.textContent.trim(),
      overlay: box(document.querySelector('.wa-controls')),
      fonts: [...document.querySelectorAll('.wa-ring, .wa-pill, .wa-steer-hint')]
        .filter((e) => e.getBoundingClientRect().width > 0)
        .map((e) => parseFloat(getComputedStyle(e).fontSize)),
    };
  }, CONTROLS);
  const { vw, vh, boxes } = r;
  const missing = Object.keys(CONTROLS).filter((k) => !boxes[k]);
  if (missing.length) return ledger.fail(scope, 'thumb regions present', `missing ${missing}`);
  const S = boxes.steer;
  const P = boxes.push;
  const E = boxes.ease;
  const B = boxes.boost;
  ledger.check(
    Object.values(boxes).every((b) => b.w >= 44 && b.h >= 44),
    scope,
    'region sizes',
    Object.entries(boxes)
      .map(([k, b]) => `${k} ${round(b.w)}x${round(b.h)}`)
      .join(', ') + ' (each >= 44 px)',
  );
  const landscape = vw > vh;
  const left = hand === 'right';
  const steerSide = left ? S.r <= vw * 0.5 : S.l >= vw * 0.5;
  const effortSide = [P, E, B].every((b) => (left ? b.l >= vw * 0.5 : b.r <= vw * 0.5));
  const column = Math.abs(B.l - P.l) < 0.5 && Math.abs(B.r - P.r) < 0.5 && B.b <= P.t - 11.5;
  const easeOk = landscape
    ? Math.abs(E.b - P.b) < 0.5 && (left ? E.r <= P.l - 11.5 : E.l >= P.r + 11.5)
    : Math.abs(E.l - P.l) < 0.5 && E.t >= P.b + 11.5;
  const reach = S.l - 40 >= -0.5 && S.r + 40 <= vw + 0.5;
  ledger.check(
    steerSide && effortSide && column && easeOk && reach && S.b >= vh * 0.8,
    scope,
    'one job per thumb (layout)',
    `steer ${[S.l, S.t, S.r, S.b].map(Math.round)} (side=${steerSide}, full lock reachable=${reach}); PUSH ${[P.l, P.t, P.r, P.b].map(Math.round)}, BOOST over it with a 12 px gap=${column}, EASE ${[E.l, E.t, E.r, E.b].map(Math.round)} (${landscape ? 'beside' : 'below'} PUSH=${easeOk}); effort side=${effortSide}`,
  );
  const names = Object.keys(boxes);
  const clashes = [];
  for (let i = 0; i < names.length; i++)
    for (let j = i + 1; j < names.length; j++)
      if (overlapArea(boxes[names[i]], boxes[names[j]]) > 0)
        clashes.push(`${names[i]}/${names[j]}`);
  ledger.check(
    clashes.length === 0,
    scope,
    'regions clear of each other',
    clashes.join(', ') || 'no overlaps',
  );
  const within = (a, b) =>
    !!a && a.l >= b.l - 0.5 && a.r <= b.r + 0.5 && a.t >= b.t - 0.5 && a.b <= b.b + 0.5;
  const rings = [
    ['PUSH', r.rings.push, P, 8],
    ['BOOST', r.rings.boost, B, 8],
    ['EASE', r.rings.ease, E, 2],
  ];
  const ringBad = rings.filter(
    ([, ring, R, pad]) => !within(ring, { l: R.l + pad, t: R.t + pad, r: R.r - pad, b: R.b - pad }),
  );
  ledger.check(
    ringBad.length === 0,
    scope,
    'drawn rings inside their regions',
    ringBad.map(([n]) => n).join(', ') ||
      rings.map(([n, ring]) => `${n} ${round(ring?.w ?? 0)}x${round(ring?.h ?? 0)}`).join(', '),
  );
  ledger.check(
    /^(BURN A MATCH|ARGUE|—)$/i.test(r.text ?? ''),
    scope,
    'action label',
    JSON.stringify(r.text),
  );
  ledger.check(
    r.fonts.length >= 3 && r.fonts.every((f) => f >= 11),
    scope,
    'control labels readable',
    `${r.fonts.map((f) => round(f)).join(', ')} px (>= 11)`,
  );
  const rider = { l: vw * 0.35, r: vw * 0.65, t: vh * 0.55, b: vh * 0.95 };
  for (const [name, ring] of rings) {
    const ov = ring ? overlapArea(ring, rider) / (ring.w * ring.h) : 1;
    ledger.check(
      ov <= 0.1,
      scope,
      `${name} ring vs rider area`,
      `${round(ov * 100)}% overlap with centre-bottom rect`,
    );
  }
  const safe = hasInsets(insets) ? insets : NO_INSETS;
  const overs = Object.entries(boxes).map(([k, b]) => [
    k,
    Math.max(safe.left - b.l, safe.top - b.t, b.r - (vw - safe.right), b.b - (vh - safe.bottom)),
  ]);
  const worst = overs.reduce((a, b) => (b[1] > a[1] ? b : a));
  ledger.check(
    worst[1] <= 0.5,
    scope,
    `regions inside ${hasInsets(insets) ? 'safe area' : 'viewport'}`,
    `worst ${worst[0]} ${round(worst[1])}px overshoot`,
  );
  ledger.check(
    !!r.overlay && r.overlay.w >= vw - 1 && r.overlay.h >= vh - 1,
    scope,
    'one overlay takes every touch',
    r.overlay
      ? `${round(r.overlay.w)}x${round(r.overlay.h)} of ${vw}x${vh}`
      : 'missing .wa-controls',
  );
}

/** Runs in the page (self-contained): every piece of HUD and the four controls, as boxes. */
function layoutInPage(controls) {
  const shown = (e) => {
    const b = e.getBoundingClientRect();
    return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== 'hidden';
  };
  const box = (e) => {
    const b = e.getBoundingClientRect();
    return { l: b.left, t: b.top, r: b.right, b: b.bottom };
  };
  const pieces = [];
  for (const sel of [
    '.hud-you',
    '.wr-road',
    '.wr-radar',
    '.wr-map',
    '.wr-card.wr-show',
    '.wr-tactic',
    '.pause-btn',
    '.mute',
    '.bubble',
    '.popup',
    '.wa-hint',
  ])
    for (const e of document.querySelectorAll(sel))
      if (shown(e)) pieces.push({ name: sel, ...box(e) });
  const ctl = Object.entries(controls).flatMap(([name, sel]) => {
    const e = document.querySelector(sel);
    return e && shown(e) ? [{ name, ...box(e) }] : [];
  });
  const pad = document.querySelector('.hud-pad');
  const boost = document.querySelector('.wa-action');
  return {
    pieces,
    ctl,
    pad: pad && shown(pad) ? box(pad) : null,
    boost: boost && shown(boost) ? box(boost) : null,
  };
}

/**
 * Nothing on the screen sits on a control: the HUD blocks, the climb card, the ref's bubble, the
 * start instruction and every banner keep off the four thumb regions. The pips are the exception
 * by design: they are drawn inside the action region, and must sit inside it.
 */
async function checkClearOfControls(page, scope, where) {
  reportControlLayout(scope, where, await page.evaluate(layoutInPage, CONTROLS));
}

/**
 * The ref's bubble held up for one look: what it measures, then what it measures carrying the ref's
 * longest line, all inside ONE call in the page. The bubble is up for the 1.5 s of a bust hold, in
 * race time; a look spread over several round trips to a slow, software-drawn page can find it gone
 * between the first and the last. `up` is false when it was not rendered at the moment of looking.
 */
function bubbleSnapshot(page, insets, longest) {
  return page.evaluate(`((args) => {
    const inside = ${insideInPage};
    const layout = ${layoutInPage};
    const look = () => ({
      inside: inside({ selectors: ['.bubble'], insets: args.insets, descend: true }),
      layout: layout(args.controls),
    });
    const first = look();
    if (first.inside.n === 0) return { up: false };
    const line = document.querySelector('.bubble > span');
    let longFont = null;
    let long = null;
    if (line && args.longest) {
      line.textContent = args.longest;
      longFont = parseFloat(getComputedStyle(line).fontSize);
      long = look();
    }
    return { up: true, first, longFont, long };
  })(${JSON.stringify({ insets, longest, controls: CONTROLS })})`);
}

function reportControlLayout(scope, where, r) {
  const clashes = [];
  for (const p of r.pieces)
    for (const c of r.ctl)
      if (overlapArea(p, c) > 0) clashes.push(`${p.name}/${c.name} ${round(overlapArea(p, c))}px2`);
  ledger.check(
    r.ctl.length === 4 && clashes.length === 0,
    scope,
    `nothing overlaps the controls (${where})`,
    clashes.join('; ') ||
      `${r.pieces.length} pieces (${[...new Set(r.pieces.map((p) => p.name))].join(', ')}) clear of ${r.ctl.length} controls`,
  );
  const inside =
    !!r.pad &&
    !!r.boost &&
    r.pad.l >= r.boost.l &&
    r.pad.r <= r.boost.r &&
    r.pad.t >= r.boost.t &&
    r.pad.b <= r.boost.b;
  ledger.check(
    inside,
    scope,
    `boost pips inside the action region (${where})`,
    r.pad && r.boost
      ? `pips ${[r.pad.l, r.pad.t, r.pad.r, r.pad.b].map(Math.round)} in BOOST ${[r.boost.l, r.boost.t, r.boost.r, r.boost.b].map(Math.round)}`
      : 'pips or BOOST not shown',
  );
}

function overlapArea(a, b) {
  const w = Math.min(a.r, b.r) - Math.max(a.l, b.l);
  const h = Math.min(a.b, b.b) - Math.max(a.t, b.t);
  return w > 0 && h > 0 ? w * h : 0;
}

async function checkHud(page, scope, insets) {
  const r = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const box = (e) => {
      const b = e.getBoundingClientRect();
      return { l: b.left, t: b.top, r: b.right, b: b.bottom };
    };
    const shown = (e) => !!e && e.getBoundingClientRect().width > 0;
    const fs = (e) => parseFloat(getComputedStyle(e).fontSize);
    // The pieces of the top of the screen: none may overlap another.
    const blocks = {
      you: q('.hud-you'),
      strip: q('.wr-road'),
      ladder: q('.wr-radar'),
      pause: q('.pause-btn'),
      sound: q('.mute'),
      map: q('.wr-map'),
      pips: q('.hud-pad'),
    };
    if (!blocks.you || !blocks.strip) return null;
    return {
      boxes: Object.fromEntries(
        Object.entries(blocks)
          .filter(([, e]) => shown(e))
          .map(([k, e]) => [k, box(e)]),
      ),
      fonts: {
        place: fs(q('.hud-place b')),
        placeOf: fs(q('.hud-place span')),
        tag: fs(q('.hud-tag')),
        clock: fs(q('.wr-clock')),
        legsLabel: fs(q('.hud-legs-label span')),
      },
      barH: q('.hud-bar').getBoundingClientRect().height,
      vw: innerWidth,
      vh: innerHeight,
    };
  });
  if (!r) return ledger.fail(scope, 'HUD present', 'missing .hud-you/.wr-road');
  reportInside(
    scope,
    'HUD top bar',
    await measureInside(page, ['.hud-you', '.wr-road', '.pause-btn'], insets),
    insets,
    'HUD',
  );
  // Read at a glance: no minimap (the strip carries where you are), no sound toggle while racing
  // (the pause menu has it), and the top bar is one slim band.
  const top = Math.max(...['you', 'strip', 'pause'].map((k) => r.boxes[k]?.b ?? 0));
  // Slim: a portrait bar within 27% of the height; a landscape row within 20%, or 64 px on the
  // shortest phones (one row cannot be thinner than its text).
  const topLimit = r.vh > r.vw ? r.vh * 0.27 : Math.max(r.vh * 0.2, 64);
  ledger.check(
    !r.boxes.sound && !r.boxes.map && top <= topLimit,
    scope,
    'phone HUD pieces',
    `sound toggle shown=${!!r.boxes.sound}, minimap shown=${!!r.boxes.map}, top bar ends ${round(top)}px of ${r.vh} (limit ${round(topLimit)} px)`,
  );
  const small = Object.entries(r.fonts).filter(([, v]) => v < 11);
  ledger.check(
    small.length === 0 && r.barH >= 12,
    scope,
    'HUD readable size',
    `fonts ${JSON.stringify(Object.fromEntries(Object.entries(r.fonts).map(([k, v]) => [k, round(v)])))} (>=11), bar ${round(r.barH)}px`,
  );
  const names = Object.keys(r.boxes);
  const clashes = [];
  for (let i = 0; i < names.length; i++)
    for (let j = i + 1; j < names.length; j++) {
      const area = overlapArea(r.boxes[names[i]], r.boxes[names[j]]);
      if (area > 0) clashes.push(`${names[i]}/${names[j]} ${round(area)}px2`);
    }
  ledger.check(
    clashes.length === 0,
    scope,
    'HUD blocks do not overlap',
    clashes.join('; ') || `no overlaps among ${names.join(', ')}`,
  );
}

async function sampleFps(page, scope) {
  await page.evaluate(() => (window.__frames = []));
  await page.waitForTimeout(FPS_SAMPLE_MS);
  const frames = await page.evaluate(() => {
    const f = window.__frames;
    window.__frames = null;
    return f;
  });
  const deltas = frames
    .slice(1)
    .map((t, i) => t - frames[i])
    .sort((a, b) => a - b);
  const median = deltas[Math.floor(deltas.length / 2)] ?? Infinity;
  const fps = 1000 / median;
  const text = `median ${round(fps)} fps over ${frames.length} frames (SwiftShader software GL; not a phone GPU)`;
  if (fps < 30) ledger.warn(scope, 'frame rate', text);
  else ledger.pass(scope, 'frame rate', text);
}

const audioStates = (page) => page.evaluate(() => (window.__audio ?? []).map((c) => c.state));

/** Bungee must really be loaded before layout is measured, or the fit checks measure the fallback face. */
async function fontsReady(page, scope) {
  const bungee = await page.evaluate(async () => {
    const isLoaded = () =>
      [...document.fonts].some((f) => /bungee/i.test(f.family) && f.status === 'loaded');
    const deadline = performance.now() + 10_000;
    while (!isLoaded() && performance.now() < deadline) {
      await Promise.race([
        document.fonts.load('32px Bungee').catch(() => []),
        new Promise((r) => setTimeout(r, 250)),
      ]);
    }
    await document.fonts.ready;
    return { loaded: isLoaded(), check: document.fonts.check('32px Bungee') };
  });
  if (bungee.loaded) {
    ledger.pass(scope, 'Bungee font loaded', `document.fonts.check=${bungee.check}`);
    return '';
  }
  const msg = `Bungee NOT loaded (document.fonts.check=${bungee.check}); fit measured with FALLBACK fonts`;
  if (allowFallbackFonts)
    ledger.warn(scope, 'Bungee font loaded', `${msg} (--allow-fallback-fonts)`);
  else
    ledger.fail(scope, 'Bungee font loaded', `${msg}; pass --allow-fallback-fonts to run offline`);
  return ' [fallback fonts]';
}

/**
 * The podium cutscene after the finish. `playOut` steps through it with NEXT / CONTINUE; otherwise SKIP is tapped from the receipt.
 * `overAt` is when the probe first said the race was over.
 */
async function runPodium({ page, scope, insets, vp, playOut, overAt, shot, results }) {
  const sinceAppear = () => page.evaluate(() => performance.now() - window.__podiumAt);
  const appearedAt = Date.now() - (await sinceAppear());
  ledger.check(
    overAt === null || appearedAt - overAt <= 3000,
    scope,
    'podium appears within 3 s of the finish',
    overAt === null
      ? 'race end not observed'
      : `${appearedAt - overAt} ms after the probe went to "over"`,
  );
  // Input grace: a tap 200 ms in must not skip it (keyboard/tap skipping arms at 600 ms).
  const e0 = await sinceAppear();
  if (e0 <= 450) {
    await sleep(Math.max(0, 200 - e0));
    const tapAt = await sinceAppear();
    const target = await page.evaluate(
      ([x, y]) => {
        const e = document.elementFromPoint(x, y);
        return e
          ? `${e.tagName.toLowerCase()}.${String(e.className).trim().split(/\s+/).join('.')}`
          : 'nothing';
      },
      [vp.w / 2, vp.h * 0.12],
    );
    // A real touch tap can take ~0.5 s to reach a busy software-GL page, so the click itself is dispatched in-page.
    await page.evaluate(
      ([x, y]) => document.elementFromPoint(x, y)?.click(),
      [vp.w / 2, vp.h * 0.12],
    );
    await sleep(400);
    const clicks = await page.evaluate(() => window.__clicks.slice(-2));
    const still = await page.evaluate(
      () => !!document.querySelector('.wp-root') && !document.querySelector('.board'),
    );
    // Software rendering can delay a tap's click past the 600 ms grace; judge by when the click really landed.
    const landed = clicks
      .map((c) => c.at)
      .filter((t) => t > 0)
      .pop();
    const late = landed !== undefined && landed >= 600;
    const detail = `tapped ${target} at ${round(tapAt, 0)} ms; click landed ${landed === undefined ? 'never' : `${round(landed, 0)} ms`} after mount; podium still up 400 ms later=${still}`;
    if (late && !still)
      ledger.info(
        scope,
        'podium ignores an early tap',
        `not testable, the click was delivered after the 600 ms grace (renderer latency): ${detail}`,
      );
    else ledger.check(still, scope, 'podium ignores an early tap (<=200 ms)', detail);
  } else {
    ledger.info(
      scope,
      'podium ignores an early tap',
      `not testable: poll latency ${round(e0, 0)} ms`,
    );
  }
  if (!(await page.evaluate(() => !!document.querySelector('.wp-root')))) {
    return ledger.info(
      scope,
      'podium beats',
      'skipped: the podium was already gone (see the early-tap line above)',
    );
  }
  for (const beat of ['1', '2', '3']) {
    await page
      .waitForFunction((b) => document.querySelector('.wp-root')?.dataset.beat === b, beat, {
        timeout: 5000,
        polling: 30,
      })
      .catch(() => undefined);
    await sleep(beat === '1' ? 150 : 900);
    const d = await sampleWords(page, insets);
    reportWords(ledger, scope, beat, d, insets);
    await shot(`podium-${beat}`);
    if (beat === '1') {
      const k = d.skip;
      ledger.check(
        !!k && k.h >= 44 && k.over <= 0.5 && k.hit,
        scope,
        'podium SKIP button',
        k
          ? `${round(k.w)}x${round(k.h)}px (h>=44), overshoot ${round(k.over)}px, hit-test ok=${k.hit}`
          : 'no .wp-skip',
      );
      ledger.check(
        !d.muteVisible,
        scope,
        'sound toggle hidden during podium',
        `.mute visible=${d.muteVisible}`,
      );
    }
    if (beat === '2') ledger.info(scope, 'prize caption', JSON.stringify(d.prize));
    if (beat === '2' || beat === '3') {
      // The prize and the receipt are the joke: each waits to be read, then NEXT moves on.
      await sleep(2500);
      const state = await page.evaluate(() => ({
        beat: document.querySelector('.wp-root')?.dataset.beat ?? null,
        board: !!document.querySelector('.board'),
        label: document.querySelector('.wp-next')?.textContent.trim() ?? null,
      }));
      ledger.check(
        state.beat === beat && !state.board,
        scope,
        `podium beat ${beat} waits for the player`,
        `3.4 s on: beat ${JSON.stringify(state.beat)}, results shown=${state.board}`,
      );
      ledger.check(
        beat === '3' ? /CONTINUE/.test(state.label ?? '') : /NEXT/.test(state.label ?? ''),
        scope,
        `podium beat ${beat} button label`,
        JSON.stringify(state.label),
      );
    }
    if (beat === '2') {
      const nb = await page.locator('.wp-next').boundingBox();
      ledger.check(
        !!nb && nb.width >= 44 && nb.height >= 44,
        scope,
        'podium NEXT button',
        nb ? `${round(nb.width, 0)}x${round(nb.height, 0)} px` : 'no .wp-next',
      );
      if (nb) await page.touchscreen.tap(nb.x + nb.width / 2, nb.y + nb.height / 2);
    }
  }
  const t0 = Date.now();
  if (playOut) {
    const nb = await page.locator('.wp-next').boundingBox();
    const tapped = Date.now();
    if (nb) await page.touchscreen.tap(nb.x + nb.width / 2, nb.y + nb.height / 2);
    const ok = await results.waitFor({ state: 'visible', timeout: 1000 }).then(
      () => true,
      () => false,
    );
    ledger.check(
      !!nb && ok,
      scope,
      'CONTINUE on the receipt opens the results',
      ok ? `results shown ${Date.now() - tapped} ms after the tap` : 'no results within 1 s',
    );
  } else {
    const sb = await page.locator('.wp-skip').boundingBox();
    if (!sb)
      return ledger.fail(
        scope,
        'SKIP ends the podium',
        'podium already gone before SKIP could be tapped',
      );
    const tapped = Date.now();
    await page.touchscreen.tap(sb.x + sb.width / 2, sb.y + sb.height / 2);
    const ok = await results.waitFor({ state: 'visible', timeout: 1000 }).then(
      () => true,
      () => false,
    );
    ledger.check(
      ok,
      scope,
      'SKIP ends the podium',
      ok
        ? `results shown ${Date.now() - tapped} ms after the tap (limit 1000)`
        : 'no results within 1 s of tapping SKIP',
    );
  }
  void t0;
}

/** The pips that are on screen: the you panel's row on a desktop, the plate by the button on a phone. */
const readPips = (page) =>
  page.evaluate(() => {
    const row = [...document.querySelectorAll('.hud-pips')].find(
      (e) => e.getBoundingClientRect().width > 0,
    );
    return [...(row?.querySelectorAll('u') ?? [])].map((e) => e.className.trim());
  });
const countPips = (pips) => ({
  lit: pips.filter((c) => c === 'lit').length,
  hand: pips.filter((c) => c === '').length,
});
/** Race metres a push must add (8 s: ~8 m in the sim, so 4 is 0.5 m/s) and an ease must lose (3 s: ~16 m) against the same race with no input. */
const PUSH_MIN_METRES = 4;
const EASE_MIN_METRES = 6;
const legsPercent = (page) =>
  page.evaluate(() => parseFloat(document.querySelector('.hud-bar i')?.style.width ?? 'NaN'));
const legsLabel = (page) =>
  page.evaluate(() => document.querySelector('.hud-legs-state')?.textContent.trim() ?? '');
const hasClass = (page, cls) =>
  page.evaluate((c) => !!document.querySelector(`.wa-controls.${c}`), cls);

/**
 * Run the probe's race with nobody at the controls, then again with a push (or an ease) held for a
 * stretch, and compare the metres covered at the same race time. The sim is deterministic, so the
 * two runs are identical until the input starts and the difference is the input and nothing else:
 * no terrain, no wheel, no early-race acceleration to mistake for a push (comparing windows within
 * one race did, which is how the old check passed on noise). `kind` is 'push' or 'ease'.
 * Returns { gain } in metres, with `where` the race time it started, `crowded` when the road ahead
 * never cleared for the whole stretch (a wheel in the lane would cap the push).
 */
async function effortAB(browser, url, profile, insets, plan) {
  const open = async () => {
    const context = await browser.newContext(
      profile.options ?? { viewport: { width: 1440, height: 810 } },
    );
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    if (insets) await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets });
    // The same wind both times (?seed): the two runs must be the same race but for the input.
    await page.goto(`${url}${forCourse('?probe&play&silent&seed=1')}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__winters?.mode === 'racing', null, {
      timeout: 30_000,
    });
    return { context, page, cdp };
  };
  const sample = (page) =>
    page.evaluate(() => {
      const w = window.__winters;
      const me = w?.riders?.[0];
      if (!me) return null;
      const gaps = w.riders
        .slice(1)
        .filter((o) => o.s > me.s && Math.abs(o.d - me.d) < 1.2)
        .map((o) => o.s - me.s);
      return { time: w.time, s: me.s, v: me.v, gap: gaps.length ? Math.min(...gaps) : Infinity };
    });
  const FROM = 14; // race seconds: past the start's shuffling
  // The tuned bunch (85% draft, strong catch-up help) stays packed well past the climb's start: a
  // push there is held up by wheels and a rider closing on a wheel loses catch-up help, so it
  // can measure ~0 m or even negative. Look as far as the descent for a stretch of open road.
  const TO = 62;
  const LONGEST = Math.max(...plan.map((p) => p.seconds));

  // The reference: nothing pressed, a trace of the whole stretch.
  const ref = await open();
  const trace = [];
  while (trace.length === 0 || trace.at(-1).time < TO) {
    const w = await sample(ref.page);
    if (w && (trace.length === 0 || w.time > trace.at(-1).time)) trace.push(w);
    await sleep(30);
  }
  await ref.context.close();
  const at = (t) => {
    const i = trace.findIndex((w) => w.time >= t);
    if (i <= 0) return trace[Math.max(0, i)];
    const [a, b] = [trace[i - 1], trace[i]];
    const f = (t - a.time) / Math.max(1e-9, b.time - a.time);
    return { time: t, s: a.s + (b.s - a.s) * f, v: a.v + (b.v - a.v) * f };
  };
  // A start whose whole stretch has open road ahead: the widest clear gap wins.
  let start = FROM;
  let best = -1;
  for (const w of trace) {
    if (w.time < FROM || w.time + LONGEST > TO) continue;
    const room = Math.min(
      ...trace.filter((x) => x.time >= w.time && x.time <= w.time + LONGEST).map((x) => x.gap),
    );
    if (room > best + 0.5) {
      best = room;
      start = w.time;
    }
  }

  const out = {};
  for (const { kind, seconds, press, release } of plan) {
    const run = await open();
    let flagSeen = false;
    for (;;) {
      const w = await sample(run.page);
      if (w && w.time >= start) break;
      await sleep(20);
    }
    await press(run);
    const end = start + seconds;
    let last = null;
    while (!last || last.time < end) {
      last = await sample(run.page);
      if (
        last &&
        (await run.page.evaluate(
          (k) => window.__winters?.riders?.[0]?.[k] === true,
          kind === 'push' ? 'pushing' : 'easing',
        ))
      )
        flagSeen = true;
    }
    await release(run);
    await run.context.close();
    const reference = at(last.time);
    out[kind] = {
      gain: last.s - reference.s,
      seconds: last.time - start,
      start,
      room: best,
      flagSeen,
    };
  }
  return out;
}

async function measureEffort(page, scope, { pushDown, easeDown, release, touch, ab }) {
  const how = touch ? 'PUSH / EASE buttons' : 'W / S keys';
  const probeFlag = async (flag) => (await winters(page))?.riders?.[0]?.[flag] === true;
  const abDetail = (r) =>
    `${round(Math.abs(r.gain), 1)} m ${r.gain >= 0 ? 'further on' : 'behind'} the same race with no input after ${round(r.seconds, 1)} s (from race second ${round(r.start, 1)}; nearest wheel ahead in the lane stayed >= ${round(r.room, 0)} m)`;

  // ---- push ----
  // Held first for the readouts: Legs, label, class, and the probe's own flag.
  const legsA = await legsPercent(page);
  await pushDown();
  await sleep(700);
  const pushLabel = await legsLabel(page);
  const pushClass = await hasClass(page, 'wa-pushing');
  const pushFlag = await probeFlag('pushing');
  await sleep(1300);
  const legsB = await legsPercent(page);
  await release();
  const releasedAtFrame = await drawnFrames(page);
  // A push is worth ~0.8 m/s on average over 8 s in the sim (1.4 m/s by the end): ~6 m. A push that
  // does nothing is worth 0 m exactly, and a rider held by a wheel little more.
  ledger.check(
    ab.push.gain >= PUSH_MIN_METRES && ab.push.flagSeen,
    scope,
    `push covers more ground (${how})`,
    `${abDetail(ab.push)} (need >= ${PUSH_MIN_METRES} m, probe pushing seen=${ab.push.flagSeen})`,
  );
  ledger.check(
    legsB < legsA,
    scope,
    `push drains Legs (${how})`,
    `Legs bar ${legsA}% -> ${legsB}%`,
  );
  ledger.check(
    /PUSHING/.test(pushLabel) && (!touch || pushClass) && pushFlag,
    scope,
    `push shows while held (${how})`,
    `Legs label ${JSON.stringify(pushLabel)}${touch ? `, .wa-controls.wa-pushing=${pushClass}` : ''}, probe pushing=${pushFlag}`,
  );
  await settleAfterRelease(page, releasedAtFrame);
  const afterPush = await legsLabel(page);
  ledger.check(
    !/PUSHING/.test(afterPush) &&
      !(await hasClass(page, 'wa-pushing')) &&
      !(await probeFlag('pushing')),
    scope,
    `push clears on release (${how})`,
    `Legs label ${JSON.stringify(afterPush)}`,
  );

  // ---- ease ----
  await sleep(500);
  const legsC = await legsPercent(page);
  await easeDown();
  await sleep(700);
  const easeLabel = await legsLabel(page);
  const easeClass = await hasClass(page, 'wa-easing');
  const easeFlag = await probeFlag('easing');
  await sleep(1300);
  const legsD = await legsPercent(page);
  await release();
  const easeReleasedAtFrame = await drawnFrames(page);
  ledger.check(
    ab.ease.gain <= -EASE_MIN_METRES && ab.ease.flagSeen,
    scope,
    `ease off slows the rider (${how})`,
    `${abDetail(ab.ease)} (need <= -${EASE_MIN_METRES} m, probe easing seen=${ab.ease.flagSeen})`,
  );
  ledger.check(
    legsD > legsC,
    scope,
    `ease refills Legs (${how})`,
    `Legs bar ${legsC}% -> ${legsD}%`,
  );
  ledger.check(
    /EASING/.test(easeLabel) && (!touch || easeClass) && easeFlag,
    scope,
    `ease off shows while held (${how})`,
    `Legs label ${JSON.stringify(easeLabel)}${touch ? `, .wa-controls.wa-easing=${easeClass}` : ''}, probe easing=${easeFlag}`,
  );
  await settleAfterRelease(page, easeReleasedAtFrame);
  const afterEase = await legsLabel(page);
  ledger.check(
    !/EASING/.test(afterEase) &&
      !(await hasClass(page, 'wa-easing')) &&
      !(await probeFlag('easing')),
    scope,
    `ease off clears on release (${how})`,
    `Legs label ${JSON.stringify(afterEase)}`,
  );
  // Within 3 s of releasing, the radar should show the cost: dropped off the back, or a gap to the riders ahead.
  const t0 = Date.now();
  let seen = null;
  let last = null;
  while (Date.now() - t0 < 3000 && !seen) {
    const r = await page.evaluate(() => {
      // A label up the road: its gap starts with a plus.
      const chip = [...document.querySelectorAll('.wr-label')].find(
        (e) => e.getBoundingClientRect().width > 0 && /\+\d/.test(e.textContent ?? ''),
      );
      const state = document.querySelector('.hud-tag')?.textContent.trim() ?? '';
      return { state, chip: chip ? chip.textContent.trim().replace(/\s+/g, ' ') : null };
    });
    last = r;
    if (r.state === 'OFF THE BACK') seen = 'state "OFF THE BACK"';
    else if (r.chip)
      seen = `ahead label ${JSON.stringify(r.chip)} (state ${JSON.stringify(r.state)})`;
    else await sleep(100);
  }
  // A 1.5 s ease only costs a couple of metres: often not enough to leave the bunch (groups
  // split at a one-second gap), so the radar correctly still reads "IN THE BUNCH". Report it.
  ledger.info(
    scope,
    `radar after easing (${how})`,
    seen
      ? `${seen} after ${Date.now() - t0} ms`
      : `still in the bunch within 3 s (state ${JSON.stringify(last?.state)}, label ${JSON.stringify(last?.chip)})`,
  );
}

/**
 * Push never steers and steer never pushes: the bug a real phone found, when the push band sat on
 * top of each steering zone. Each finger here lands in one region, holds, then slides across the
 * other thumb's regions; what it does must not change. Read from the drawn state, the probe's
 * push/ease flags, the Legs word and the rider's lateral position.
 */
async function checkOneJobPerThumb(page, scope, cdp, ctl) {
  const t = createTouches(cdp);
  const state = async () => ({
    ...(await controlState(page)),
    label: await legsLabel(page),
  });
  /** Land at `from`, hold, slide through `path` (points), hold; every sample on the way. */
  const ride = async (from, path) => {
    const samples = [];
    await t.down(1, from.x, from.y);
    for (let i = 0; i < 3; i++) {
      await sleep(150);
      samples.push(await state());
    }
    let at = from;
    for (const to of path) {
      for (let i = 1; i <= 4; i++) {
        await t.move(1, at.x + ((to.x - at.x) * i) / 4, at.y + ((to.y - at.y) * i) / 4);
        await sleep(40);
      }
      samples.push(await state());
      at = to;
    }
    await sleep(150);
    samples.push(await state());
    await t.up(1);
    await sleep(250);
    return samples;
  };
  /**
   * Back to the right of the lane between rides, so no ride ends in a bust. A ride holds a thumb off the
   * steering for a second or two, and a right-hand bend (around s 440 and s 545 on winters) carries an
   * unsteered rider to the left by 2 m or more: from the middle of the lane (1.5 to 2.1) that was over the
   * yellow line, from 2.4 to 3.0 it is not.
   */
  const recentre = async () => {
    for (const end = Date.now() + 4000; Date.now() < end;) {
      const { d } = await state();
      if (d > 3.0) await steerHold(cdp, ctl.steer, -1, 120);
      else if (d < 2.4) await steerHold(cdp, ctl.steer, 1, 120);
      else break;
      await sleep(80);
    }
  };
  await recentre();
  // A thumb on PUSH that wanders across the steering region: pushing all the way, never steering.
  const push = await ride(ctl.push, [
    ctl.boost,
    { x: ctl.steer.x + 44, y: ctl.steer.y },
    { x: ctl.steer.x - 44, y: ctl.steer.y },
  ]);
  const drift = Math.abs(push.at(-1).d - push[0].d);
  ledger.check(
    push.every((x) => x.pushing && !x.held.includes('steer')) &&
      push.slice(2).every((x) => x.probePush) &&
      drift < 0.3,
    scope,
    'push never steers',
    `${push.length} samples: pushing=${push.map((x) => +x.pushing).join('')}, steering held=${push.map((x) => +x.held.includes('steer')).join('')}, probe pushing=${push.map((x) => +x.probePush).join('')}, lateral drift ${round(drift, 2)} m (< 0.3)`,
  );
  // A steering thumb that drags one way, then wanders onto EASE, PUSH and BOOST: steering all
  // the way, never effort.
  for (const dir of [-1, 1]) {
    // A gentle drag (12 px: a fifth of full lock, about 1 m/s) and, going left, from well over to the right:
    // the ride lasts a couple of seconds, and full lock would carry the rider over the yellow line.
    if (dir < 0) {
      await steerToLane(cdp, ctl.steer, async () => (await state()).d ?? null, 3.4, 3000, 0.25);
    }
    const steer = await ride(ctl.steer, [
      { x: ctl.steer.x + dir * 12, y: ctl.steer.y },
      ctl.ease,
      ctl.push,
      ctl.boost,
    ]);
    const effort = steer.filter(
      (x) => x.pushing || x.easing || x.probePush || x.probeEase || /PUSHING|EASING/.test(x.label),
    );
    const moved = steer.at(-1).d - steer[0].d;
    ledger.check(
      effort.length === 0 && steer.every((x) => x.held.join() === 'steer'),
      scope,
      `steer never pushes (dragged ${dir < 0 ? 'left' : 'right'} first)`,
      `${steer.length} samples: held=${steer.map((x) => x.held.join('+') || '-').join(' ')}, any push/ease seen=${effort.length > 0}${effort[0] ? ` (${JSON.stringify(effort[0])})` : ''}, lateral ${round(moved, 2)} m`,
    );
    await recentre();
  }
}

/**
 * One boost, then a second within a second: pop-up, pip lit, in-hand count down, stack read-out.
 * Returns the time of the first press so the caller can check the boost burns out.
 */
async function boostSequence(page, scope, press, nap = sleep) {
  const before = countPips(await readPips(page));
  // A warning or a bigger BIG already up can hold the boost banner for up to a banner's time:
  // press with the screen clear of BIGs, so the 1 s bound is about the director, not the race.
  await page
    .waitForFunction(() => document.querySelectorAll('.popup.big').length === 0, null, {
      timeout: 4000,
    })
    .catch(() => undefined);
  const t0 = Date.now();
  await press();
  const popup = await page
    // Lit on a launch pad, the pop-up adds what the pad gave (copy.ts boostPopup).
    .locator('.popup', { hasText: MATCH_POPUP })
    .first()
    .waitFor({ state: 'visible', timeout: 1000 })
    .then(
      () => true,
      () => false,
    );
  await nap(150);
  const one = countPips(await readPips(page));
  ledger.check(
    popup,
    scope,
    'boost popup within 1 s (pressed with no BIG up)',
    popup ? 'popup "Burning a match" shown' : 'no popup',
  );
  ledger.check(
    one.lit === before.lit + 1 && one.hand === before.hand - 1,
    scope,
    'boost lights a pip and spends one in hand',
    `lit ${before.lit} -> ${one.lit}, in hand ${before.hand} -> ${one.hand}`,
  );
  await nap(250);
  // The press answers the player's own button, but behind a warning or a bigger BIG it waits out
  // one banner (calloutPolicy.ts): as before the first press, let any other BIG clear first so the
  // 1 s bound below is about the director, not about which warning the race happened to raise.
  await page
    .waitForFunction(
      (own) =>
        [...document.querySelectorAll('.popup.big')].every((p) =>
          new RegExp(own).test(p.textContent.trim()),
        ),
      MATCH_POPUP.source,
      { timeout: 4000 },
    )
    .catch(() => undefined);
  // Count what the second press puts on the screen by watching the pop-up layer, not by polling
  // for a visible element: a banner lives 1.1 s and a desktop frame can take a large part of
  // that, so a poll can step over a banner that was up (check:screen runs the desktop page alone
  // and cold). Every BIG or toast the layer gets from now on is logged with its time.
  await page.evaluate(() => {
    window.__popupWatch?.disconnect();
    const seen = (window.__popupSeen = []);
    const t0 = performance.now();
    window.__popupWatch = new MutationObserver((records) => {
      for (const record of records)
        for (const node of record.addedNodes)
          if (node.nodeType === 1 && node.classList.contains('popup'))
            seen.push({ text: node.textContent.trim(), at: Math.round(performance.now() - t0) });
    });
    window.__popupWatch.observe(document.querySelector('.popups'), { childList: true });
  });
  await press();
  // The press answers within one banner of a bigger BIG (calloutPolicy.ts: banner + 100 ms).
  const dbl = await page
    .waitForFunction(
      (source) => window.__popupSeen.some((p) => new RegExp(source).test(p.text)),
      DOUBLE_MATCH_POPUP.source,
      { timeout: 2500, polling: 50 },
    )
    .then(
      () => true,
      () => false,
    );
  const seen = await page.evaluate(() => window.__popupSeen);
  await nap(150);
  const stack = await page.evaluate(
    () => document.querySelector('.hud-stack')?.textContent.trim() ?? '',
  );
  ledger.check(
    dbl && stack === '×2',
    scope,
    'second press stacks a double boost',
    `popup "Burning two matches" shown=${dbl}, .hud-stack=${JSON.stringify(stack)}${dbl ? '' : `, pop-ups since the press ${JSON.stringify(seen)}`}`,
  );
  return t0;
}

/** After a boost: no pip stays lit. `from` is when the first press happened. */
async function boostBurnsOut(page, scope, from) {
  const wait = from + 4500 - Date.now();
  if (wait > 0) await sleep(wait);
  const deadline = Date.now() + 10_000;
  let lit = countPips(await readPips(page)).lit;
  while (lit > 0 && Date.now() < deadline) {
    await sleep(200);
    lit = countPips(await readPips(page)).lit;
  }
  ledger.check(
    lit === 0,
    scope,
    'boost burns out',
    lit === 0
      ? `no pip lit ${Math.round((Date.now() - from) / 100) / 10} s after the first press`
      : `${lit} pip(s) still lit after ${Math.round((Date.now() - from) / 1000)} s`,
  );
}

/** Desktop context: keyboard push/ease, Space boost, and that W / ArrowUp / Enter do NOT boost. */
async function runDesktop(browser, url) {
  const scope = 'desktop (keyboard)';
  // Before the page under test exists: two more races are about to run, and this one must not.
  const key = (k) => ({
    press: ({ page }) => page.keyboard.down(k),
    release: ({ page }) => page.keyboard.up(k),
  });
  const ab = await effortAB(browser, url, {}, null, [
    { kind: 'push', seconds: 8, ...key('w') },
    { kind: 'ease', seconds: 3, ...key('s') },
  ]);
  const context = await browser.newContext({ viewport: { width: 1440, height: 810 } });
  const page = await context.newPage();
  try {
    await page.goto(`${url}${forCourse('?probe&play')}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__winters?.mode === 'racing', null, {
      timeout: 30_000,
    });
    ledger.check(
      (await winters(page))?.courseId === CHECK_COURSE,
      scope,
      'ordinary race selected deliberately',
      `requested ${CHECK_COURSE} through ?probe&play&course, independent of menu order`,
    );
    await sleep(2500);
    const start = countPips(await readPips(page));
    ledger.check(
      (await readPips(page)).length === 5 && start.hand === 3 && start.lit === 0,
      scope,
      'five pips, three in hand at the start',
      `pips ${JSON.stringify(await readPips(page))}`,
    );
    await measureEffort(page, scope, {
      pushDown: () => page.keyboard.down('w'),
      easeDown: () => page.keyboard.down('s'),
      release: async () => {
        await page.keyboard.up('w');
        await page.keyboard.up('s');
      },
      touch: false,
      ab,
    });
    // The button has been the boost since the first metre; wait for the label to say so.
    await page.waitForFunction(
      (label) => document.querySelector('.hud-hint > span')?.textContent?.toUpperCase() === label,
      MATCH_ACTION,
      { timeout: 10_000, polling: 200 },
    );
    const pipsBefore = JSON.stringify(await readPips(page));
    for (const key of ['w', 'ArrowUp', 'Enter']) {
      await page.keyboard.down(key);
      await sleep(150);
      await page.keyboard.up(key);
    }
    await sleep(500);
    const boostPopup = await page.locator('.popup', { hasText: MATCH_POPUP }).count();
    const pipsAfter = JSON.stringify(await readPips(page));
    ledger.check(
      boostPopup === 0 && pipsBefore === pipsAfter,
      scope,
      'W / ArrowUp / Enter do not boost',
      `boost pop-ups=${boostPopup}, pips ${pipsBefore} -> ${pipsAfter}`,
    );
    const t0 = await boostSequence(page, scope, () => page.keyboard.press('Space'));
    await boostBurnsOut(page, scope, t0);
  } catch (e) {
    ledger.fail(scope, 'check run aborted', String(e?.message ?? e).split('\n')[0]);
  } finally {
    await context.close().catch(() => undefined);
  }
}

/**
 * The ref's bubble on cue: the played race only meets it if it busts, so a short race of its own
 * steers left over the yellow line until the ref pulls alongside. Measured as it comes,
 * then carrying the ref's longest line: inside the safe area, readable, clear of every control.
 */
async function checkBubble(browser, url, profile) {
  const scope = profile.name;
  const context = await browser.newContext(profile.options);
  const page = await context.newPage();
  try {
    const cdp = await context.newCDPSession(page);
    if (profile.insets)
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: profile.insets });
    await page.goto(`${url}${forCourse(`?probe&play&silent&seed=1&s=500${profile.query ?? ''}`)}`, {
      waitUntil: 'load',
    });
    await page.waitForFunction(() => window.__winters?.mode === 'racing', null, {
      timeout: 30_000,
    });
    await sleep(1000);
    const insets = await insetsOf(page);
    const ctl = await controlBoxes(page);
    // Drag to full left lock and hold it there.
    const t = createTouches(cdp);
    await t.down(1, ctl.steer.x, ctl.steer.y);
    for (let i = 1; i <= 4; i++) await t.move(1, ctl.steer.x - 11 * i, ctl.steer.y);
    const shown = await page
      .locator('.bubble')
      .waitFor({ state: 'visible', timeout: 12_000 })
      .then(
        () => true,
        () => false,
      );
    await t.upAll();
    if (!shown) return ledger.fail(scope, 'ref bubble on cue', 'no bubble within 12 s of crossing');
    await sleep(500);
    reportInside(
      scope,
      'ref bubble (on cue)',
      await measureInside(page, ['.bubble'], insets, true),
      insets,
      '.bubble',
    );
    await checkClearOfControls(page, scope, 'ref bubble on cue');
    const long = await page.evaluate((text) => {
      const line = document.querySelector('.bubble > span');
      if (!line || !text) return null;
      line.textContent = text;
      return parseFloat(getComputedStyle(line).fontSize);
    }, REF_LONGEST);
    await sleep(100);
    ledger.check(
      !!REF_LONGEST && long !== null && long >= 11,
      scope,
      'ref bubble longest line readable (on cue)',
      `${JSON.stringify(REF_LONGEST)} at ${long} px (>= 11)`,
    );
    reportInside(
      scope,
      'ref bubble, longest line (on cue)',
      await measureInside(page, ['.bubble'], insets, true),
      insets,
      '.bubble',
    );
    await checkClearOfControls(page, scope, 'ref bubble on cue, longest line');
  } catch (e) {
    ledger.fail(scope, 'ref bubble checks aborted', String(e?.message ?? e).split('\n')[0]);
  } finally {
    await context.close();
  }
}

/** A fresh race of its own for a touch check: the profile's viewport, safe areas and query. */
async function openRace(browser, url, profile, at = 0) {
  const context = await browser.newContext(profile.options);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  if (profile.insets)
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: profile.insets });
  const go = async () => {
    await page.goto(
      `${url}${forCourse(`?probe&play&silent&seed=1&s=${at}${profile.query ?? ''}`)}`,
      { waitUntil: 'load' },
    );
    await page.waitForFunction(() => window.__winters?.mode === 'racing', null, {
      timeout: 30_000,
    });
    await sleep(800);
  };
  await go();
  return { context, page, cdp, go };
}

const setHiddenPage = (page, hidden) =>
  page.evaluate((hide) => {
    const define = (key, value) =>
      Object.defineProperty(document, key, { configurable: true, get: () => value });
    define('visibilityState', hide ? 'hidden' : 'visible');
    define('hidden', hide);
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);

/**
 * The regions answer real touches by coordinates: 3 px inside each edge of each region does that
 * region's job, 3 px outside does nothing at all (the gaps, the edge strip and the rest are dead).
 * Each tap is a real CDP contact; nothing is aimed at an element.
 */
async function checkRegionsByTouch(browser, url, profile) {
  const scope = profile.name;
  const { context, page, cdp, go } = await openRace(browser, url, profile);
  try {
    const t = createTouches(cdp);
    let ctl = await controlBoxes(page);
    for (const k of ['steer', 'push', 'ease', 'boost']) {
      const misses = [];
      for (const edge of ['left', 'right', 'top', 'bottom']) {
        for (const side of ['inside', 'outside']) {
          const R = ctl[k];
          const d = side === 'inside' ? 3 : -3;
          const [x, y] = {
            left: [R.l + d, R.y],
            right: [R.r - d, R.y],
            top: [R.x, R.t + d],
            bottom: [R.x, R.b - d],
          }[edge];
          // The action only answers while enabled: a fresh race has boosts in hand.
          if (k === 'boost' && side === 'inside') {
            const label = await page.evaluate(
              () => document.querySelector('.wa-action')?.textContent,
            );
            if (label !== MATCH_ACTION) {
              await go();
              ctl = await controlBoxes(page);
            }
          }
          await t.down(1, x, y);
          await sleep(120);
          const st = await controlState(page);
          await t.up(1);
          await sleep(150);
          const want = k === 'boost' ? 'action' : k;
          const ok =
            side === 'inside'
              ? st.held.join() === want
              : st.held.length === 0 && !st.pushing && !st.easing;
          if (!ok)
            misses.push(
              `${edge} ${side} (${round(x)},${round(y)}): held=${st.held.join('+') || '-'}`,
            );
        }
      }
      ledger.check(
        misses.length === 0,
        scope,
        `touch by coordinates: ${k}, both sides of every edge`,
        misses.join('; ') || '4 edges x inside/outside, 3 px either side',
      );
    }
  } catch (e) {
    ledger.fail(scope, 'region touch checks aborted', String(e?.message ?? e).split('\n')[0]);
  } finally {
    await context.close();
  }
}

/**
 * Two thumbs through a race's worth of trouble: steering held while the right thumb goes PUSH,
 * release, BOOST, EASE; turning the phone with both thumbs down; the address bar changing the
 * height; going to the background and back; a long hold, quick taps and vertical drags.
 */
async function checkTouchLifecycle(browser, url, profile) {
  const scope = profile.name;
  const { context, page, cdp } = await openRace(browser, url, profile);
  const vp = profile.options.viewport;
  try {
    const t = createTouches(cdp);
    let ctl = await controlBoxes(page);
    const lit = async () => countPips(await readPips(page));

    // ---- Steering held while the right thumb cycles ----
    await t.down(1, ctl.steer.x, ctl.steer.y);
    await t.move(1, ctl.steer.x + 8, ctl.steer.y);
    const steps = [];
    await t.down(2, ctl.push.x, ctl.push.y);
    await sleep(250);
    steps.push(['PUSH', await controlState(page)]);
    await t.up(2);
    await sleep(250);
    steps.push(['release', await controlState(page)]);
    const before = await lit();
    await t.down(2, ctl.boost.x, ctl.boost.y);
    await sleep(120);
    await t.up(2);
    await sleep(250);
    const after = await lit();
    steps.push(['BOOST', await controlState(page)]);
    await t.down(2, ctl.ease.x, ctl.ease.y);
    await sleep(250);
    steps.push(['EASE', await controlState(page)]);
    await t.upAll();
    await sleep(250);
    const want = {
      PUSH: (s) => s.held.join() === 'steer,push' && s.pushing && !s.easing,
      release: (s) => s.held.join() === 'steer' && !s.pushing && !s.easing,
      BOOST: (s) => s.held.join() === 'steer' && !s.pushing,
      EASE: (s) => s.held.join() === 'steer,ease' && s.easing && !s.pushing,
    };
    const bad = steps.filter(([k, s]) => !want[k](s)).map(([k, s]) => `${k}: ${JSON.stringify(s)}`);
    ledger.check(
      bad.length === 0 && after.lit === before.lit + 1,
      scope,
      'steer held through PUSH, release, BOOST, EASE',
      bad.join('; ') ||
        `${steps.map(([k, s]) => `${k}: ${s.held.join('+')}`).join(', ')}; BOOST lit ${before.lit} -> ${after.lit}`,
    );

    // ---- Turning the phone with both thumbs down ----
    await t.down(1, ctl.steer.x, ctl.steer.y);
    await t.move(1, ctl.steer.x + 20, ctl.steer.y);
    await t.down(2, ctl.push.x, ctl.push.y);
    await sleep(200);
    await page.setViewportSize({ width: vp.height, height: vp.width });
    await sleep(500);
    const turned = await controlState(page);
    await t.move(1, ctl.steer.x + 40, ctl.steer.y);
    await t.move(2, ctl.push.x, ctl.push.y + 5);
    await sleep(250);
    const turnedMoved = await controlState(page);
    await t.upAll();
    await page.setViewportSize(vp);
    await sleep(500);
    ctl = await controlBoxes(page);
    const clean = (s) => s.held.length === 0 && !s.pushing && !s.easing && !s.probePush;
    ledger.check(
      clean(turned) && clean(turnedMoved),
      scope,
      'turning the phone lets go of both thumbs',
      `after the turn ${JSON.stringify(turned)}; the same fingers moving ${JSON.stringify(turnedMoved)}`,
    );

    // ---- The address bar changes the height (no turn) ----
    await t.down(1, ctl.steer.x, ctl.steer.y);
    await t.move(1, ctl.steer.x + 44, ctl.steer.y);
    await t.down(2, ctl.push.x, ctl.push.y);
    await sleep(200);
    const shorter = { width: vp.width, height: vp.height - 70 };
    await page.setViewportSize(shorter);
    await sleep(400);
    const kept = await controlState(page);
    const moved = await controlBoxes(page);
    await t.upAll();
    await page.setViewportSize(vp);
    await sleep(400);
    ctl = await controlBoxes(page);
    ledger.check(
      kept.held.join() === 'steer,push' && kept.pushing && Math.abs(moved.push.t - ctl.push.t) > 30,
      scope,
      'a height change keeps both thumbs and moves the regions',
      `held ${kept.held.join('+')}, pushing=${kept.pushing}; PUSH top ${round(ctl.push.t)} -> ${round(moved.push.t)} px at ${shorter.height} px tall`,
    );

    // ---- To the background and back, thumbs still down ----
    await t.down(1, ctl.steer.x, ctl.steer.y);
    await t.move(1, ctl.steer.x + 44, ctl.steer.y);
    await t.down(2, ctl.push.x, ctl.push.y);
    await sleep(200);
    await setHiddenPage(page, true);
    await sleep(300);
    await setHiddenPage(page, false);
    await sleep(1200);
    const menu = await page.locator('.screen.pause button', { hasText: 'Resume' }).boundingBox();
    // Resume by the pause key: the two old fingers are still down on the controls.
    if (menu) {
      await page.keyboard.press('Escape');
      await sleep(600);
    }
    await t.move(1, ctl.steer.x - 44, ctl.steer.y);
    await t.move(2, ctl.push.x + 4, ctl.push.y);
    await sleep(300);
    const resumed = await controlState(page);
    const running = await page.evaluate(() => window.__winters?.paused === false);
    await t.upAll();
    ledger.check(
      !!menu && running && clean(resumed),
      scope,
      'background and back: old fingers never come back',
      `pause menu ${menu ? 'shown' : 'NOT shown'}, running again=${running}, then ${JSON.stringify(resumed)}`,
    );

    // ---- A long hold, quick taps, vertical drags: no scroll, selection or doubled action ----
    await sleep(300);
    await t.down(1, ctl.push.x, ctl.push.y);
    await sleep(2500);
    const longHold = await controlState(page);
    await t.up(1);
    const taps0 = await lit();
    const taps = Math.min(2, taps0.hand);
    for (let i = 0; i < taps; i++) {
      await t.down(1, ctl.boost.x, ctl.boost.y);
      await sleep(70);
      await t.up(1);
      await sleep(180);
    }
    const taps1 = await lit();
    const d0 = (await winters(page))?.d;
    await t.down(1, ctl.steer.x, ctl.steer.y);
    for (const dy of [-60, 60, -30, 0]) {
      await t.move(1, ctl.steer.x, ctl.steer.y + dy);
      await sleep(80);
    }
    await sleep(300);
    const vertical = await controlState(page);
    await t.up(1);
    const d1 = (await winters(page))?.d;
    await t.down(1, ctl.push.x, ctl.push.y);
    await t.move(1, ctl.push.x, ctl.push.y - 120);
    await sleep(150);
    const pushDrag = await controlState(page);
    await t.up(1);
    await sleep(150);
    const page0 = await page.evaluate(() => ({
      scrollY: window.scrollY,
      scale: window.visualViewport.scale,
      selected: String(window.getSelection?.() ?? ''),
    }));
    ledger.check(
      longHold.pushing &&
        taps1.lit - taps0.lit === taps &&
        Math.abs((d1 ?? 0) - (d0 ?? 0)) < 0.25 &&
        vertical.held.join() === 'steer' &&
        pushDrag.pushing &&
        page0.scrollY === 0 &&
        page0.scale === 1 &&
        page0.selected === '',
      scope,
      'long hold, quick taps, vertical drags: one action each, no scroll',
      `2.5 s hold pushing=${longHold.pushing}; ${taps} taps lit ${taps0.lit} -> ${taps1.lit}; vertical steer drag moved ${round(Math.abs((d1 ?? 0) - (d0 ?? 0)), 2)} m (< 0.25); PUSH dragged up still pushing=${pushDrag.pushing}; scrollY ${page0.scrollY}, scale ${page0.scale}, selection ${JSON.stringify(page0.selected)}`,
    );
  } catch (e) {
    ledger.fail(scope, 'touch lifecycle checks aborted', String(e?.message ?? e).split('\n')[0]);
  } finally {
    await context.close();
  }
}

/**
 * The other layouts (short landscape, mirrored, two arrows): the start screen's layout guarantees,
 * the regions by coordinates, steering by the probe, and the ref's bubble.
 */
async function runLayout(browser, url, layout) {
  const scope = layout.name;
  const { context, page, cdp } = await openRace(browser, url, layout);
  try {
    const insets = await insetsOf(page);
    await checkNoOverflow(page, scope, 'play');
    await checkControls(page, scope, insets, layout.hand ?? 'right');
    await checkClearOfControls(page, scope, 'start');
    await checkHud(page, scope, insets);
    const w = await winters(page);
    if (layout.laps) {
      // The counter is on the strip's head, whole, with room between it and its neighbours.
      const lap = await page.evaluate(() => {
        const box = (e) => e?.getBoundingClientRect();
        const [chip, clock, dist, head] = [
          '.wr-lap',
          '.wr-clock',
          '.wr-dist',
          '.wr-strip-head',
        ].map((sel) => document.querySelector(sel));
        return {
          text: chip?.textContent ?? null,
          font: chip ? parseFloat(getComputedStyle(chip).fontSize) : 0,
          afterClock: chip && clock ? box(chip).left - box(clock).right : -1,
          beforeDist: chip && dist ? box(dist).left - box(chip).right : -1,
          spill: head ? head.scrollWidth - head.clientWidth : 0,
        };
      });
      ledger.check(
        lap.text === `LAP 1/${layout.laps}` && w?.course?.laps === layout.laps,
        scope,
        'the strip counts the laps',
        `"${lap.text}", the race is ${w?.course?.laps} laps`,
      );
      ledger.check(
        lap.font >= 11 && lap.afterClock >= 4 && lap.beforeDist >= 4 && lap.spill <= 1,
        scope,
        'the lap counter fits the strip head',
        `${lap.font}px, ${round(lap.afterClock, 1)} px after the clock, ${round(lap.beforeDist, 1)} px before the distance, head spills ${lap.spill} px`,
      );
    }
    reportReadouts(ledger, scope, 'start', await sampleReadouts(page, insets), {
      s: w?.s ?? 0,
      probe: w,
      insets,
      touchLandscape: layout.options.viewport.width > layout.options.viewport.height,
    });
    const ctl = await controlBoxes(page);
    for (const dir of [1, -1]) {
      const d0 = (await winters(page))?.d;
      if (layout.buttons) {
        await hold(cdp, dir > 0 ? ctl.steer.r - 20 : ctl.steer.l + 20, ctl.steer.y, 600);
      } else {
        await steerHold(cdp, ctl.steer, dir, 600);
      }
      await sleep(150);
      const d1 = (await winters(page))?.d;
      ledger.check(
        d0 !== undefined && (d1 - d0) * dir >= 0.5,
        scope,
        `${layout.buttons ? 'the' : 'dragging'} ${dir > 0 ? 'right' : 'left'}${layout.buttons ? ' arrow' : ''} steers ${dir > 0 ? 'right' : 'left'}`,
        `d ${round(d0, 2)} -> ${round(d1, 2)} m`,
      );
    }
    await page.screenshot({
      path: `${OUT}/${scope.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-start.png`,
    });
  } catch (e) {
    ledger.fail(scope, 'layout checks aborted', String(e?.message ?? e).split('\n')[0]);
  } finally {
    await context.close();
  }
  if (layout.laps) return;
  await checkRegionsByTouch(browser, url, layout);
  await checkBubble(browser, url, layout);
}

async function runProfile(browser, url, profile) {
  const scope = profile.name;
  // Before the page under test exists: two more races are about to run, and this one must not.
  let ab = null;
  if (profile.easeTest && playthrough) {
    // The right thumb on PUSH, then on EASE: one finger, one control.
    const thumbOn =
      (sel) =>
      async ({ page, cdp }) => {
        const b = await page.locator(sel).boundingBox();
        return cdp.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ x: b.x + b.width / 2, y: b.y + b.height / 2, id: 1 }],
        });
      };
    const lift = async ({ cdp }) =>
      cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    ab = await effortAB(browser, url, profile, profile.insets, [
      { kind: 'push', seconds: 8, press: thumbOn('.wa-push'), release: lift },
      { kind: 'ease', seconds: 3, press: thumbOn('.wa-ease'), release: lift },
    ]);
  }
  const slug = scope.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const shot = (name) =>
    page.screenshot({ path: `${OUT}/${slug}-${name}.png` }).catch(() => undefined);
  const context = await browser.newContext(profile.options);
  const page = await context.newPage();
  const problems = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) => {
    // Google Fonts is an external request; an offline sandbox is handled by the Bungee check, not here.
    if (!/fonts\.(googleapis|gstatic)\.com/.test(r.url()))
      problems.push(`requestfailed: ${r.url()} (${r.failure()?.errorText})`);
  });
  await page.addInitScript(installProbes);
  await page.addInitScript(watchBanners);
  const cdp = await context.newCDPSession(page);
  let insets;
  try {
    if (profile.insets)
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: profile.insets });
  } catch (e) {
    ledger.fail(scope, 'safe-area emulation', `CDP override failed: ${e.message}`);
  }

  try {
    // ---- Title ----
    await page.goto(`${url}${forCourse('?probe')}`, { waitUntil: 'load' });
    await page.locator('[data-menu-id="single-race"]').waitFor({ state: 'visible' });
    insets = await insetsOf(page);
    await checkScreenFit(page, scope, 'main menu', insets, await fontsReady(page, scope));
    await shot('0-menu');
    const before = await audioStates(page);
    ledger.check(
      !before.includes('running'),
      scope,
      'no running AudioContext before tap',
      `${before.length} created before tap: [${before.join(', ')}] (a closed one is the synth library's import-time probe)`,
    );
    await checkHowTo(page, scope, insets, shot);
    await page.locator('[data-menu-id="single-race"]').click();
    await page.waitForTimeout(2000);
    const unlocked = await audioStates(page);
    ledger.check(
      unlocked.includes('running'),
      scope,
      'title gesture unlocks audio',
      unlocked.join(', '),
    );
    const titleMusic = await page.evaluate(() => window.__winters?.music);
    ledger.check(
      titleMusic?.state === 'playing' &&
        !titleMusic.off &&
        !titleMusic.silenced &&
        !titleMusic.muted,
      scope,
      'title music playing after gesture',
      JSON.stringify(titleMusic),
    );
    await page.locator('.title-music').click();
    // `__winters` is republished once per drawn frame: on a loaded machine one frame outlasts a fixed
    // 100 ms wait, and the read below would be the stale snapshot from before the tap.
    await page
      .waitForFunction(() => window.__winters?.music?.off === true, null, { timeout: 3_000 })
      .catch(() => {});
    const musicOff = await page.evaluate(() => window.__winters?.music);
    ledger.check(
      musicOff?.off === true &&
        musicOff.state === 'stopped' &&
        (await page.locator('.title-music').getAttribute('aria-pressed')) === 'false',
      scope,
      'title music toggle silences music',
      JSON.stringify(musicOff),
    );
    await page.locator('.title-music').click();
    await page.keyboard.press('Escape');
    ledger.check(
      await page.locator('.menu-visible').isVisible(),
      scope,
      'picker Escape returns to menu',
      'capture listener lets title navigation through',
    );
    await page.locator('[data-menu-id="single-race"]').click();

    const start = page.locator('button.race-play');
    await start.waitFor({ state: 'visible', timeout: 30_000 });
    const fontNote = await fontsReady(page, scope);
    await page.waitForTimeout(500);
    insets = await insetsOf(page);
    if (profile.insets) {
      ledger.check(
        hasInsets(insets),
        scope,
        'safe-area insets emulated',
        `declared ${JSON.stringify(profile.insets)}, measured env() ${JSON.stringify(insets)}`,
      );
    }
    const vp = await page.evaluate(() => ({
      w: innerWidth,
      h: innerHeight,
      dpr: devicePixelRatio,
      touch: matchMedia('(pointer: coarse)').matches,
    }));
    ledger.info(scope, 'viewport', `${vp.w}x${vp.h} @${vp.dpr}x, coarse pointer=${vp.touch}`);
    await checkNoOverflow(page, scope, 'title');
    await checkScreenFit(page, scope, 'title', insets, fontNote);
    await checkRegister(page, scope, 'title');
    await drag(
      page,
      cdp,
      scope,
      'title .screen',
      [vp.w / 2, vp.h * 0.25],
      [vp.w / 2, vp.h * 0.75],
      'screen',
    );
    await shot('1-title');
    await checkHowTo(page, scope, insets, shot);
    if (!playthrough) {
      // Cycle every calendar entry with the visible arrows; check each playable event.
      const eventCount = await page.locator('.race-tick').count();
      const playableCount = await page.locator('.race-tick.playable').count();
      let checked = 0;
      for (let i = 0; i < eventCount; i++) {
        if (await page.locator('button.race-play').isVisible()) {
          const name = await page.locator('.race-name').innerText();
          await checkScreenFit(page, scope, `title: ${name}`, insets, fontNote);
          const covered = await page.evaluate(() => {
            const footer = document.querySelector('.season-footer').getBoundingClientRect();
            return [...document.querySelectorAll('.race-options button, .race-play')].some(
              (option) => {
                const b = option.getBoundingClientRect();
                return (
                  b.width > 0 &&
                  b.height > 0 &&
                  Math.min(footer.right, b.right) - Math.max(footer.left, b.left) > 0.5 &&
                  Math.min(footer.bottom, b.bottom) - Math.max(footer.top, b.top) > 0.5
                );
              },
            );
          });
          ledger.check(!covered, scope, `title: ${name} options clear of footer`);
          await shot(`1-title-event-${i + 1}`);
          checked++;
        }
        await page.keyboard.press('ArrowRight');
      }
      ledger.check(
        checked === playableCount && checked > 0,
        scope,
        'every playable event checked',
        `${checked}/${playableCount}`,
      );
      return;
    }

    // ---- Play ----
    const box = await start.boundingBox();
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await page.locator('.hud-you').waitFor({ state: 'visible', timeout: 10_000 });
    await page.waitForTimeout(2000);
    // Read on every frame in the page itself, so the seconds the loop spends steering or sampling are covered.
    await page.evaluate(() => {
      window.__lowest = { d: Infinity, s: 0 };
      const tick = () => {
        const w = window.__winters;
        if (w?.mode === 'racing' && w.d < window.__lowest.d) window.__lowest = { d: w.d, s: w.s };
        requestAnimationFrame(tick);
      };
      tick();
    });
    // The thumbs press the controls' centres: the left thumb an arrow, the right PUSH or EASE.
    const ctl = await controlBoxes(page);
    // Keep the rider in the lane: from whichever side is near the edge, steer until the rider is back
    // in the middle of the lane (at most 1.5 s). A fixed 200 ms nudge is a fixed amount of steering
    // only while frames come quickly; the touch events wait for frames, so on the high picture's
    // software-drawn 15 to 30 fps the same nudge came late and short, and the rider crossed the line.
    let lastLane = null;
    const steerStep = async (w) => {
      if (w?.mode !== 'racing') return;
      const last = lastLane;
      lastLane = { d: w.d, time: w.time };
      const gap = last ? w.time - last.time : 0;
      const speed = gap > 0 && gap < 0.5 ? (w.d - last.d) / gap : 0;
      const ahead = w.d + LANE_LOOKAHEAD_S * speed;
      if (w.d >= LANE_LOW && ahead >= LANE_LOW && w.d <= 2.6 && ahead <= 2.6) return;
      await steerToLane(
        cdp,
        ctl.steer,
        async () => {
          const now = await winters(page);
          return now?.mode === 'racing' ? now.d : null;
        },
        LANE_CENTRE,
        1500,
      );
      lastLane = null; // the sideways speed it had before this correction says nothing now
    };
    // A wait that keeps steering: nobody is at the controls otherwise, and the road does not wait.
    const steeredNap = async (ms) => {
      for (const end = Date.now() + ms; Date.now() < end;) {
        await steerStep(await winters(page));
        await sleep(50);
      }
    };
    // Page work that needs no touch (readouts, screenshots) runs while the loop above steers.
    const steeredWhile = async (work) => {
      let done = false;
      const running = work().finally(() => (done = true));
      while (!done) {
        await steerStep(await winters(page));
        await sleep(50);
      }
      return running;
    };
    const after = await audioStates(page);
    ledger.check(
      after.includes('running'),
      scope,
      'race audio running 2 s after PLAY',
      after.length
        ? `${after.length} context(s): [${after.join(', ')}] (autoplay policy: user-gesture-required)`
        : 'NO AudioContext was created',
    );
    // The race is already running, so the rider keeps its lane through everything that only looks.
    await steeredWhile(async () => {
      await shot('2-play');
      await checkNoOverflow(page, scope, 'play');
      await checkControls(page, scope, insets);
      await checkClearOfControls(page, scope, 'start');
      await checkHud(page, scope, insets);
    });
    const started = await winters(page);
    reportReadouts(ledger, scope, 'start', await steeredWhile(() => sampleReadouts(page, insets)), {
      s: started?.s ?? 0,
      probe: started,
      insets,
      touchLandscape: !!profile.landscape,
    });
    await steeredWhile(() => sampleFps(page, scope));

    // Drags that must not scroll, zoom or pan the page: over the canvas, across the arrows, and
    // up off PUSH.
    await drag(page, cdp, scope, 'canvas', [vp.w / 2, vp.h * 0.1], [vp.w / 2, vp.h * 0.4]);
    await drag(
      page,
      cdp,
      scope,
      'steering region',
      [ctl.steer.x, ctl.steer.y],
      [ctl.steer.x + 60, ctl.steer.y - 40],
    );
    await drag(page, cdp, scope, 'PUSH', [ctl.push.x, ctl.push.y], [ctl.push.x, ctl.push.y - 120]);
    const down = (points) =>
      cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: points.map(([x, y], i) => ({ x, y, id: i + 1 })),
      });
    const up = () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    if (profile.easeTest) {
      await measureEffort(page, scope, {
        pushDown: () => down([[ctl.push.x, ctl.push.y]]),
        easeDown: () => down([[ctl.ease.x, ctl.ease.y]]),
        release: up,
        touch: true,
        ab,
      });
    }
    await steerStep(await winters(page));
    await checkOneJobPerThumb(page, scope, cdp, ctl);
    await steerStep(await winters(page));
    {
      const pips = await readPips(page);
      const c = countPips(pips);
      ledger.check(
        pips.length === 5,
        scope,
        'boost pips: five slots',
        `pips ${JSON.stringify(pips)}; in hand ${c.hand}, lit ${c.lit}`,
      );
    }

    // Steering end to end: a drag held at full lock must move the rider laterally.
    const lateral = async (dir) => {
      const d0 = (await winters(page))?.d;
      // Let go once it has moved 0.8 m (the check wants 0.5): a held full lock goes 3 m or more, over the line.
      await steerHold(cdp, ctl.steer, dir, 600, async () => {
        const now = (await winters(page))?.d;
        return now === undefined || d0 === undefined || Math.abs(now - d0) >= 0.8;
      });
      await sleep(150);
      const d1 = (await winters(page))?.d;
      return { d0, d1 };
    };
    const right = await lateral(1);
    ledger.check(
      right.d0 !== undefined && right.d1 - right.d0 >= 0.5,
      scope,
      'dragging right moves the rider right',
      `d ${round(right.d0, 2)} -> ${round(right.d1, 2)} m (need +0.5)`,
    );
    const left = await lateral(-1);
    ledger.check(
      left.d0 !== undefined && left.d0 - left.d1 >= 0.5,
      scope,
      'dragging left moves the rider left',
      `d ${round(left.d0, 2)} -> ${round(left.d1, 2)} m (need -0.5)`,
    );
    await steerStep(await winters(page));
    {
      const t = createTouches(cdp);
      await t.down(1, ctl.steer.x, ctl.steer.y);
      await sleep(150);
      const whileHeld = await controlState(page);
      await t.up(1);
      await sleep(100);
      const after = await controlState(page);
      ledger.check(
        whileHeld.held.join() === 'steer' && after.held.length === 0,
        scope,
        'steering region shows while held',
        `while held=${whileHeld.held.join('+') || '-'}, after release=${after.held.join('+') || '-'}`,
      );
    }

    // ---- Race: keep the rider in the lane, tap BOOST twice, wait for the end screen ----
    {
      const at = await winters(page);
      ledger.info(
        scope,
        'race loop starts',
        `t=${round(at?.time ?? 0, 1)} s, s=${round(at?.s ?? 0)}, d=${round(at?.d ?? 0, 2)}, busts so far ${at?.busts}`,
      );
    }
    const deadline = Date.now() + RUN_TIMEOUT_MS;
    const results = page.getByRole('button', { name: /race again/i });
    let attackTapped = false;
    let boostFrom = null;
    let burnChecked = false;
    let bubbleChecked = false;
    let maxBusts = 0;
    // The lowest lateral position the probe reached while racing: a legal rider never crosses the yellow line.
    let overAt = null;
    let podiumDone = false;
    const sampled = { climb: false, descent: false };
    let komAt = null;
    let climbFrom = null;
    let published = null;
    let courseFailed = false;
    const fills = {};
    const sampleNow = async (label) => {
      const d = await sampleReadouts(page, insets);
      const probe = await winters(page);
      reportReadouts(ledger, scope, label, d, {
        s: probe?.s ?? 0,
        probe,
        insets,
        touchLandscape: !!profile.landscape,
      });
      if (label === 'climb' || label === 'descent') fills[label] = d.fill;
    };
    while (Date.now() < deadline && !(await results.isVisible())) {
      const w = await winters(page);
      if (w?.mode === 'over' && overAt === null) overAt = Date.now();
      if (!podiumDone && (await page.evaluate(() => window.__podiumAt)) !== null) {
        podiumDone = true;
        await runPodium({
          page,
          scope,
          insets,
          vp,
          playOut: !!profile.playOutPodium,
          overAt,
          shot,
          results,
        });
        continue;
      }
      if (w?.mode === 'racing') {
        if (komAt === null && !courseFailed) {
          try {
            const course = courseFromProbe(w);
            published = course;
            komAt = firstKomAt(course);
            climbFrom = climbSampleFrom(course);
          } catch (error) {
            courseFailed = true;
            ledger.fail(scope, 'course published for the checks', error.message);
          }
        }
        if (komAt === null) {
          // No KOM to sample around: the failure above is the result.
        } else if (!sampled.climb && w.s >= climbFrom && w.s < komAt - 100) {
          sampled.climb = true;
          // Steered while it is read: the sample takes seconds and the road does not wait.
          await steeredWhile(() => sampleNow('climb'));
        } else if (!sampled.descent && w.s >= komAt + 200) {
          sampled.descent = true;
          await steeredWhile(() => sampleNow('descent'));
        }
      }
      if (w) {
        if (w.busts > maxBusts)
          ledger.info(scope, 'bust', `s=${round(w.s)} d=${round(w.d, 2)} t=${round(w.time, 1)} s`);
        maxBusts = Math.max(maxBusts, w.busts);
        await steerStep(w);
      }
      if (!bubbleChecked && (await page.locator('.bubble').isVisible())) {
        const look = await bubbleSnapshot(page, insets, REF_LONGEST);
        // Gone again before the look (a bust is held for 1.5 s of race time): wait for the next one.
        if (look.up) {
          bubbleChecked = true;
          reportInside(scope, 'ref bubble', look.first.inside, insets, '.bubble');
          reportControlLayout(scope, 'ref bubble up', look.first.layout);
          // The same bubble carrying the ref's longest line: still inside, readable, off the controls.
          ledger.check(
            !!REF_LONGEST && look.longFont !== null && look.longFont >= 11,
            scope,
            'ref bubble longest line readable',
            `${JSON.stringify(REF_LONGEST)} at ${look.longFont} px (>= 11)`,
          );
          if (look.long) {
            reportInside(scope, 'ref bubble, longest line', look.long.inside, insets, '.bubble');
            reportControlLayout(scope, 'ref bubble, longest line', look.long.layout);
          } else
            ledger.fail(scope, 'ref bubble, longest line', 'no .bubble > span or no longest line');
        }
      }
      const label = await page.evaluate(() =>
        document.querySelector('.wa-action')?.textContent.trim(),
      );
      // Press BOOST only once settled mid-lane, so the seconds that follow start from a safe place.
      if (
        !attackTapped &&
        label === MATCH_ACTION &&
        w?.mode === 'racing' &&
        w.d > 1.3 &&
        w.d < 2.3
      ) {
        attackTapped = true;
        const ab = await page.locator('.wa-action').boundingBox();
        const tapButton = () => hold(cdp, ab.x + ab.width / 2, ab.y + ab.height / 2, 60);
        boostFrom = await boostSequence(page, scope, tapButton, steeredNap);
        await steeredWhile(async () => {
          await sleep(400);
          await sampleNow('boost popup');
          await checkClearOfControls(page, scope, 'boost popup');
          reportInside(
            scope,
            'popups',
            await measureInside(page, ['.popup'], insets),
            insets,
            '.popup',
          );
          await shot('3-boost');
        });
      }
      // The boost must burn out: no pip lit from 4.5 s after the first press (checked without pausing the steering).
      if (boostFrom !== null && !burnChecked && Date.now() > boostFrom + 4500) {
        const lit = countPips(await readPips(page)).lit;
        const elapsed = Date.now() - boostFrom;
        if (lit === 0 || elapsed > 15_000) {
          burnChecked = true;
          ledger.check(
            lit === 0,
            scope,
            'boost burns out',
            lit === 0
              ? `no pip lit ${round(elapsed / 1000)} s after the first press`
              : `${lit} pip(s) still lit ${round(elapsed / 1000)} s after the first press`,
          );
        }
      }
      await sleep(50);
    }
    if (!attackTapped) {
      ledger.fail(
        scope,
        'boost popup within 1 s (pressed with no BIG up)',
        'button never offered BURN A MATCH before the run ended',
      );
    }
    if (fills.climb !== undefined && fills.descent !== undefined) {
      ledger.check(
        fills.descent > fills.climb,
        scope,
        'road progress fill grows',
        `.wr-progress-fill ${round(fills.climb)}px on the climb -> ${round(fills.descent)}px on the descent`,
      );
    }
    for (const [k, done] of Object.entries(sampled)) {
      if (!done)
        ledger.fail(scope, `readouts sampled [${k}]`, 'the moment never occurred during the run');
    }
    if (!bubbleChecked)
      ledger.info(scope, 'ref bubble', 'never shown (no bust), so its placement was not measured');

    // ---- Results ----
    const finished = await results.waitFor({ state: 'visible', timeout: 5000 }).then(
      () => true,
      () => false,
    );
    if (!finished) {
      ledger.fail(scope, 'run finishes', `no "Race again" within ${RUN_TIMEOUT_MS / 60000} min`);
      await shot('x-timeout');
      return;
    }
    await reportBannerLog({ page, scope, ledger });
    await fontsReady(page, scope).catch(() => undefined);
    await page.waitForTimeout(600);
    await shot('4-results');
    const place = await page.evaluate(() =>
      document.querySelector('.screen .card h1')?.textContent.trim(),
    );
    const dq = /disqualified/i.test(place ?? '');
    const placed = /^\d{1,2}(ST|ND|RD|TH)$/i.test(place ?? '');
    if (dq) ledger.info(scope, 'podium', 'none expected: the rider was disqualified');
    else
      ledger.check(
        podiumDone,
        scope,
        'podium shown after a finish',
        podiumDone ? 'seen' : 'no .wp-root appeared before the results',
      );
    ledger.info(
      scope,
      'end screen',
      `${dq ? 'Disqualified' : placed ? `place ${place}` : `unrecognised ${JSON.stringify(place)}`}, busts seen=${maxBusts}`,
    );
    ledger.check(
      placed || (dq && !profile.mustPlace),
      scope,
      'results show a place',
      `${JSON.stringify(place)}${profile.mustPlace ? ' (steered by probe: a placing is required here)' : ''}`,
    );
    if (profile.mustPlace) {
      ledger.check(maxBusts === 0, scope, 'probe-steered run has no busts', `busts=${maxBusts}`);
      // The premise of the check above, measured directly: the probe rode a legal line all the way.
      const lowest = await page.evaluate(() => window.__lowest);
      ledger.check(
        lowest.d > YELLOW_LINE_D,
        scope,
        'probe never crosses the yellow line',
        `lowest d ${round(lowest.d, 2)} m (at s ${round(lowest.s)}) over the run, read every frame (must stay above ${YELLOW_LINE_D})`,
      );
    }
    await checkNoOverflow(page, scope, 'results');
    await checkScreenFit(page, scope, 'results', insets, fontNote);
    // A disqualified run has just been measured as it is; any other is measured as one too.
    if (!dq) await checkDisqualifiedResults(page, scope, fontNote);
    await checkRegister(page, scope, 'results');
    await drag(
      page,
      cdp,
      scope,
      'results .screen',
      [vp.w / 2, vp.h * 0.25],
      [vp.w / 2, vp.h * 0.75],
      'screen',
    );
    const copyBtn = await page.getByRole('button', { name: /copy link/i }).boundingBox();
    ledger.info(
      scope,
      'Copy link button',
      copyBtn ? `${round(copyBtn.width)}x${round(copyBtn.height)}px` : 'missing',
    );

    // Both results actions must remain reachable, even where Replay and Change race share a row.
    for (const name of ['Race again', 'Change race']) {
      const target = await page.getByRole('button', { name, exact: true }).boundingBox();
      ledger.check(
        !!target && target.height >= 44 && target.width >= 44,
        scope,
        `results ${name} is a 44 px target`,
        target ? `${round(target.width)}x${round(target.height)}px` : 'missing',
      );
    }

    // ---- Return to a race (Change race belongs to results, never the six-item pause menu) ----
    if (profile.playOutPodium) {
      const ridden = courseFromProbe(await winters(page));
      await page.getByRole('button', { name: 'Change race', exact: true }).click();
      await page.locator('button.race-play').waitFor({ state: 'visible' });
      ledger.check(
        !(await page
          .locator('.season-screen')
          .evaluate((node) => node.classList.contains('menu-visible'))),
        scope,
        'results Change race opens picker',
        'picker shown without landing menu',
      );
      ledger.check(
        await page.locator('button.race-play').evaluate((node) => node === document.activeElement),
        scope,
        'Change race focuses PLAY',
        'keyboard entry is ready',
      );
      await page.locator('button.race-play').click();
      await page.waitForFunction(() => window.__winters?.mode === 'racing');
      const returned = courseFromProbe(await winters(page));
      ledger.check(
        JSON.stringify(returned) === JSON.stringify(ridden),
        scope,
        'Change race preserves the course',
        `laps ${ridden.laps} -> ${returned.laps}, lap length ${ridden.lapLength} -> ${returned.lapLength}`,
      );
    } else {
      const rb = await results.boundingBox();
      await page.touchscreen.tap(rb.x + rb.width / 2, rb.y + rb.height / 2);
    }
    await page.waitForTimeout(300);
    const w1 = await winters(page);
    await sleep(500);
    const w2 = await winters(page);
    const zoneOk = await page.evaluate(() => {
      // The steering region is drawn and the overlay that answers touches is on top of it.
      const z = document.querySelector('.wa-steer');
      const r = z?.getBoundingClientRect();
      return (
        !!r &&
        r.width > 0 &&
        r.height > 0 &&
        !!document
          .elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
          ?.closest('.wa-controls')
      );
    });
    ledger.check(
      !!w1 &&
        !!w2 &&
        w1.mode === 'racing' &&
        w2.mode === 'racing' &&
        w2.time > w1.time &&
        w2.time < 3 &&
        w2.s > w1.s &&
        zoneOk,
      scope,
      'restart works',
      w1 && w2
        ? `mode ${w1.mode}/${w2.mode}, time ${round(w1.time, 2)} -> ${round(w2.time, 2)} s (<3), s ${round(w1.s)} -> ${round(w2.s)} m, steering region usable=${zoneOk}`
        : 'no probe state',
    );
    await page.waitForTimeout(1700);
    const again = await audioStates(page);
    ledger.check(
      again.includes('running'),
      scope,
      'audio running 2 s after returning to racing',
      `${again.length} context(s): [${again.join(', ')}]`,
    );
    await shot('5-restarted');

    // The climb card, measured where nothing else is going on. It shows for 3 s as the rider
    // passes the end of the feed zone (~15 s in), exactly when the thumb tests above are
    // still running, so sampling it from the main run is a race against its expiry. A fresh
    // race 12 m short of that point (?s= is a probe aid) shows it on cue, thumbs lifted.
    const problemsBefore = problems.length;
    // Leaving a running race aborts its audio blob fetch: that is the navigation, not a fault. Only
    // an aborted blob fetch logged before the new page committed is forgiven; anything the new
    // page itself fails to load still counts.
    let committedAt = Infinity;
    const onNavigated = (frame) => {
      if (frame === page.mainFrame() && committedAt === Infinity) committedAt = problems.length;
    };
    page.on('framenavigated', onNavigated);
    // Where the card shows is the course's own: its first feed zone's end, not a slice distance.
    if (!published) throw new Error('no course was published to seek by');
    await page.goto(`${url}${forCourse(`?probe&play&s=${climbCardSeekAt(published)}`)}`, {
      waitUntil: 'load',
    });
    page.off('framenavigated', onNavigated);
    const leftover = (m) => /^requestfailed: blob:.* \(net::ERR_ABORTED\)$/.test(m);
    problems.splice(
      problemsBefore,
      problems.length,
      ...problems
        .slice(problemsBefore)
        .filter((m, i) => !(problemsBefore + i < committedAt && leftover(m))),
    );
    const cardShown = await page
      .locator('.wr-card.wr-show')
      .waitFor({ state: 'visible', timeout: 15_000 })
      .then(
        () => true,
        () => false,
      );
    if (cardShown) {
      await sleep(600); // the card slides in: let it settle
      await sampleNow('climb card');
      await checkClearOfControls(page, scope, 'climb card');
    } else {
      ledger.fail(scope, 'readouts sampled [card]', 'the climb card never appeared');
    }
  } catch (e) {
    ledger.fail(scope, 'check run aborted', String(e?.message ?? e).split('\n')[0]);
    await shot('x-error');
  } finally {
    if (playthrough) {
      ledger.check(
        problems.length === 0,
        scope,
        'no console/page errors',
        problems.length ? problems.slice(0, 3).join(' | ') : '0 errors',
      );
    }
    await context.close().catch(() => undefined);
  }
}

await withBrowserAndServer(
  async ({ browser, url }) => {
    // Safari's bars can leave only 300 px of height. Check its title as well as its race HUD.
    const profiles = titleProfiles.filter((p) => selected.has(p.name));
    for (const profile of profiles) {
      console.log(`\n== ${profile.name} ==`);
      if (bubbleOnly) {
        await checkBubble(browser, url, profile);
        continue;
      }
      if (touchOnly) {
        await checkRegionsByTouch(browser, url, profile);
        await checkTouchLifecycle(browser, url, profile);
        continue;
      }
      if (!pauseOnly) await runProfile(browser, url, profile);
      if (playthrough || pauseOnly) await checkPauseTouch({ browser, url, profile, ledger });
      if (playthrough && !pauseOnly) {
        await checkBubble(browser, url, profile);
        await checkRegionsByTouch(browser, url, profile);
        await checkTouchLifecycle(browser, url, profile);
      }
      if (playthrough || pauseOnly) await checkBanners({ browser, url, profile, ledger });
    }
    for (const layout of LAYOUTS.filter((l) => selected.has(l.name))) {
      if (!playthrough || pauseOnly || bubbleOnly || touchOnly) break;
      // Only the full lap is a circuit: the slice is ridden once, whatever is asked.
      if (layout.laps && CHECK_COURSE !== 'winters') continue;
      console.log(`\n== ${layout.name} ==`);
      await runLayout(browser, url, layout);
    }
    if (
      !bubbleOnly &&
      !touchOnly &&
      (selectedExactly ? selected.has('desktop') : !only || only.toLowerCase() === 'desktop') &&
      (playthrough || pauseOnly)
    ) {
      console.log('\n== desktop ==');
      if (!pauseOnly) await runDesktop(browser, url);
      await checkPauseDesktop({ browser, url, ledger });
      const desktop = {
        name: 'desktop (banners)',
        options: { viewport: { width: 1440, height: 810 } },
      };
      await checkBanners({ browser, url, profile: desktop, ledger });
    }
  },
  { chromiumArgs: ['--autoplay-policy=user-gesture-required'] },
);

const [pass, fail, warn] = ['PASS', 'FAIL', 'WARN'].map((s) => ledger.count(s));
console.log(`\n${pass} pass, ${fail} fail, ${warn} warn. Screenshots in ${OUT}/`);
console.log(
  'NOTE: "audio running" proves the tap-gesture path under Chromium autoplay policy only. It does NOT cover real WKWebView / Instagram in-app audio: verify that on a device by hand.',
);
process.exit(fail > 0 ? 1 : 0);
