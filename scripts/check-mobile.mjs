/* global document, window, performance, MutationObserver, innerWidth, innerHeight, getComputedStyle, devicePixelRatio, matchMedia, setTimeout, URL */
// Mobile-emulation acceptance checks for Winters Arcade (Slice 1 spec, "4. Acceptance").
// usage: npm run check:mobile            (builds first; serves dist/ with `vite preview`)
//        node scripts/check-mobile.mjs [--only <profile substring>] [--no-playthrough] [--allow-fallback-fonts] [--pause-only] [--bubble-only] (--only desktop runs just the keyboard run)
// Exits non-zero if any check FAILs. Screenshots land in check-output/ (gitignored).
// The page is loaded with ?probe: window.__winters = { mode, time, s, d, busts, phase, action, course, moto, pickups, riders } is refreshed every frame.
import { devices } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { forCourse } from './lib/checkCourse.mjs';
import { climbCardSeekAt, climbSampleFrom, courseFromProbe, firstKomAt } from './lib/course.mjs';
import { createLedger, withBrowserAndServer } from './lib/harness.mjs';
import { checkBanners, reportBannerLog, watchBanners } from './lib/bannerChecks.mjs';
import { checkPauseDesktop, checkPauseTouch } from './lib/pauseChecks.mjs';
import { reportReadouts, reportWords, sampleReadouts, sampleWords } from './lib/readouts.mjs';

const OUT = 'check-output';
const RUN_TIMEOUT_MS = 8 * 60_000;
const FPS_SAMPLE_MS = 5000;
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

const args = process.argv.slice(2);
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : '';
const playthrough = !args.includes('--no-playthrough');
const allowFallbackFonts = args.includes('--allow-fallback-fonts');
/** Only the pause checks (fast): the played race on each profile is skipped. */
const pauseOnly = args.includes('--pause-only');
/** Only the ref-bubble checks (fast): one short race per phone that crosses the line on purpose. */
const bubbleOnly = args.includes('--bubble-only');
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
 * Rendered elements matched by `selectors` (and, with `descend`, everything inside them) that poke outside
 * the viewport shrunk by `insets`, plus (with `descend`) elements whose text spills out of their own box.
 */
async function measureInside(page, selectors, insets, descend = false) {
  return page.evaluate(
    ({ selectors, insets, descend }) => {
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
        if (descend && e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1) {
          spill.push({ el: describe(e), scrollWidth: e.scrollWidth, clientWidth: e.clientWidth });
        }
      }
      bad.sort((a, b) => b.over - a.over);
      return { bad, spill, n: rendered.length };
    },
    { selectors, insets, descend },
  );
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

/** A full-screen menu (title or results): card contents fit the viewport and the safe area, nothing spills, nothing scrolls. */
async function checkScreenFit(page, scope, screenName, insets, fontNote) {
  const sel = ['.screen .card', '.mute'];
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
    const a = [...document.querySelectorAll('a')].find(
      (x) => /^https?:\/\//.test(x.getAttribute('href') ?? '') && x.target === '_blank',
    );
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

/** The thumb controls, by name: the left thumb's two arrows, the right thumb's PUSH, EASE and BOOST. */
const CONTROLS = {
  'left arrow': '.wa-key-left',
  'right arrow': '.wa-key-right',
  push: '.wa-push',
  ease: '.wa-ease',
  boost: '.wa-action',
};
/** Every control's box, and its centre as a thumb would press it (CDP coordinates). */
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
 * One job per thumb: the arrows side by side in the bottom left, PUSH in the bottom right with
 * BOOST straight above it and EASE beside or above it. Every control a real target (>= 44 px,
 * the arrows >= 64, BOOST >= 80), inside the safe area, hit-tested at five points, clear of
 * every other control. BOOST must be wholly on screen and pressable in landscape too.
 */
async function checkControls(page, scope, insets) {
  const r = await page.evaluate((controls) => {
    const box = (e) => {
      const b = e?.getBoundingClientRect();
      return b && b.width > 0
        ? { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }
        : null;
    };
    const boxes = {};
    const misses = {};
    for (const [name, sel] of Object.entries(controls)) {
      const b = box(document.querySelector(sel));
      boxes[name] = b;
      if (!b) continue;
      // The centre and four points 8 px in from the edges (a circle's corners are not its own).
      const pts = [
        [b.l + b.w / 2, b.t + b.h / 2],
        [b.l + b.w / 2, b.t + 8],
        [b.l + b.w / 2, b.b - 8],
        [b.l + 8, b.t + b.h / 2],
        [b.r - 8, b.t + b.h / 2],
      ];
      misses[name] = pts.filter(([x, y]) => {
        const hit = document.elementFromPoint(x, y);
        // The boost pips are painted on BOOST and let every touch through to it.
        return !hit?.closest(sel);
      }).length;
    }
    return {
      vw: innerWidth,
      vh: innerHeight,
      boxes,
      misses,
      steer: box(document.querySelector('.wa-steer')),
      text: document.querySelector('.wa-action')?.textContent.trim(),
    };
  }, CONTROLS);
  const { vw, vh, boxes } = r;
  const missing = Object.keys(CONTROLS).filter((k) => !boxes[k]);
  if (missing.length) return ledger.fail(scope, 'thumb controls present', `missing ${missing}`);
  const min = { 'left arrow': 64, 'right arrow': 64, push: 80, ease: 44, boost: 80 };
  const sizes = Object.entries(boxes).map(([k, b]) => `${k} ${round(b.w)}x${round(b.h)}`);
  ledger.check(
    Object.entries(boxes).every(([k, b]) => b.w >= min[k] && b.h >= min[k]),
    scope,
    'control sizes',
    `${sizes.join(', ')} (arrows >= 64, PUSH and BOOST >= 80, EASE >= 44)`,
  );
  for (const [name, n] of Object.entries(r.misses))
    ledger.check(
      n === 0,
      scope,
      `hit-test ${name}`,
      n === 0 ? 'five points all resolve to the control' : `${n}/5 points land on something else`,
    );
  const L = boxes['left arrow'];
  const R = boxes['right arrow'];
  const P = boxes.push;
  const E = boxes.ease;
  const B = boxes.boost;
  const sideBySide = Math.abs(L.t - R.t) < 1 && L.r < R.l && R.l - L.r <= 24;
  // The arrows hug the left edge and end before anything of the right thumb's begins (on a 320 px
  // phone two 72 px arrows pass the midline; they still stop short of EASE and PUSH).
  const leftThumb = L.l <= vw * 0.1 && R.r < Math.min(P.l, E.l) - 16 && L.b >= vh * 0.75;
  const rightThumb =
    [P, E, B].every((b) => b.l >= vw * 0.5) &&
    P.b >= vh * 0.75 &&
    B.b <= P.t &&
    Math.abs(B.l + B.w / 2 - (P.l + P.w / 2)) < 1;
  ledger.check(
    sideBySide && leftThumb && rightThumb,
    scope,
    'one job per thumb (layout)',
    `arrows ${round(L.l)}-${round(R.r)} x, top ${round(L.t)} (side by side=${sideBySide}, left thumb=${leftThumb}); PUSH ${round(P.l)},${round(P.t)}, BOOST over it ${round(B.l)},${round(B.t)}, EASE ${round(E.l)},${round(E.t)} (right thumb=${rightThumb})`,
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
    'controls clear of each other',
    clashes.join(', ') || 'no overlaps',
  );
  const edge = Math.min(B.l, B.t, vw - B.r, vh - B.b);
  const rider = { l: vw * 0.35, r: vw * 0.65, t: vh * 0.55, b: vh * 0.95 };
  ledger.check(edge >= 8, scope, 'BOOST edge margin', `${round(edge)}px to nearest edge`);
  ledger.check(
    /^(BOOST|ARGUE|—)$/i.test(r.text ?? ''),
    scope,
    'action label',
    JSON.stringify(r.text),
  );
  for (const [name, b] of [
    ['BOOST', B],
    ['PUSH', P],
    ['EASE', E],
  ]) {
    const ov = overlapArea(b, rider) / (b.w * b.h);
    ledger.check(
      ov <= 0.1,
      scope,
      `${name} vs rider area`,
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
    `controls inside ${hasInsets(insets) ? 'safe area' : 'viewport'}`,
    `worst ${worst[0]} ${round(worst[1])}px overshoot`,
  );
  ledger.check(
    !!r.steer && r.steer.l <= L.l && r.steer.r >= R.r && r.steer.t <= L.t && r.steer.b >= L.b,
    scope,
    'steering pad holds both arrows',
    r.steer
      ? `pad ${[r.steer.l, r.steer.t, r.steer.r, r.steer.b].map(Math.round)}`
      : 'missing .wa-steer',
  );
}

/**
 * Nothing on the screen sits on a control: the HUD blocks, the climb card, the ref's bubble and
 * every settled banner keep off the arrows, PUSH, EASE and BOOST. The pips are the exception by
 * design: they are drawn on BOOST, and must sit inside it.
 */
async function checkClearOfControls(page, scope, where) {
  const r = await page.evaluate((controls) => {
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
  }, CONTROLS);
  const clashes = [];
  for (const p of r.pieces)
    for (const c of r.ctl)
      if (overlapArea(p, c) > 0) clashes.push(`${p.name}/${c.name} ${round(overlapArea(p, c))}px2`);
  ledger.check(
    r.ctl.length === 5 && clashes.length === 0,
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
    `boost pips drawn on BOOST (${where})`,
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
  ledger.check(
    !r.boxes.sound && !r.boxes.map && top <= r.vh * (r.vh > r.vw ? 0.27 : 0.2),
    scope,
    'phone HUD pieces',
    `sound toggle shown=${!!r.boxes.sound}, minimap shown=${!!r.boxes.map}, top bar ends ${round(top)}px of ${r.vh} (limit ${r.vh > r.vw ? 27 : 20}%)`,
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
  await sleep(300);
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
  await sleep(300);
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
 * top of each steering zone. Each finger here lands on one control, holds, then slides across the
 * other thumb's controls; what it does must not change. Read from the controls' own state, the
 * probe's push/ease flags and the rider's lateral position.
 */
async function checkOneJobPerThumb(page, scope, cdp, ctl) {
  const touch = (type, x, y) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }],
    });
  const state = () =>
    page.evaluate(() => {
      const c = document.querySelector('.wa-controls');
      const me = window.__winters?.riders?.[0];
      return {
        d: window.__winters?.d,
        keys: document.querySelectorAll('.wa-key.wa-down').length,
        pushing: !!c?.classList.contains('wa-pushing'),
        easing: !!c?.classList.contains('wa-easing'),
        probePush: me?.pushing === true,
        probeEase: me?.easing === true,
        label: document.querySelector('.hud-legs-state')?.textContent.trim() ?? '',
      };
    });
  /** Land on `from`, hold, slide over `over` (each control's centre), hold; every sample on the way. */
  const ride = async (from, over) => {
    const samples = [];
    await touch('touchStart', from.x, from.y);
    for (let i = 0; i < 4; i++) {
      await sleep(150);
      samples.push(await state());
    }
    for (const to of over) {
      for (let i = 1; i <= 4; i++) {
        await touch(
          'touchMove',
          from.x + ((to.x - from.x) * i) / 4,
          from.y + ((to.y - from.y) * i) / 4,
        );
        await sleep(40);
      }
      samples.push(await state());
      from = to;
    }
    await sleep(150);
    samples.push(await state());
    await touch('touchEnd');
    await sleep(250);
    return samples;
  };

  /** Back to the middle of the lane between rides, so no ride ends in a bust. */
  const recentre = async () => {
    for (const end = Date.now() + 4000; Date.now() < end;) {
      const { d } = await state();
      if (d > 2.1) await hold(cdp, ctl['left arrow'].x, ctl['left arrow'].y, 120);
      else if (d < 1.5) await hold(cdp, ctl['right arrow'].x, ctl['right arrow'].y, 120);
      else break;
      await sleep(80);
    }
  };
  await recentre();
  // A thumb on PUSH that wanders across the arrows: pushing all the way, no arrow lit, no drift.
  const push = await ride(ctl.push, [ctl.boost, ctl['right arrow'], ctl['left arrow']]);
  const drift = Math.abs(push.at(-1).d - push[0].d);
  ledger.check(
    push.every((x) => x.pushing && x.keys === 0) &&
      push.slice(2).every((x) => x.probePush) &&
      drift < 0.3,
    scope,
    'push never steers',
    `${push.length} samples: pushing=${push.map((x) => +x.pushing).join('')}, arrows lit=${push.map((x) => x.keys).join('')}, probe pushing=${push.map((x) => +x.probePush).join('')}, lateral drift ${round(drift, 2)} m (< 0.3)`,
  );
  // A thumb on an arrow that wanders onto PUSH, EASE and BOOST: steering all the way, never effort.
  for (const side of ['left', 'right']) {
    const from = ctl[`${side} arrow`];
    const steer = await ride(from, [ctl.ease, ctl.push, ctl.boost]);
    const effort = steer.filter(
      (x) => x.pushing || x.easing || x.probePush || x.probeEase || /PUSHING|EASING/.test(x.label),
    );
    const moved = steer.at(-1).d - steer[0].d;
    ledger.check(
      effort.length === 0 && steer.every((x) => x.keys === 1),
      scope,
      `steer never pushes (${side} arrow)`,
      `${steer.length} samples: arrows lit=${steer.map((x) => x.keys).join('')}, any push/ease seen=${effort.length > 0}${effort[0] ? ` (${JSON.stringify(effort[0])})` : ''}, lateral ${round(moved, 2)} m`,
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
    .locator('.popup', { hasText: /^(Double |Triple )?boost!( Zone bonus: lasts \S+)?$/i })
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
    popup ? 'popup "Boost!" shown' : 'no popup',
  );
  ledger.check(
    one.lit === before.lit + 1 && one.hand === before.hand - 1,
    scope,
    'boost lights a pip and spends one in hand',
    `lit ${before.lit} -> ${one.lit}, in hand ${before.hand} -> ${one.hand}`,
  );
  await nap(250);
  await press();
  const dbl = await page
    .locator('.popup', { hasText: /double boost/i })
    .first()
    .waitFor({ state: 'visible', timeout: 1000 })
    .then(
      () => true,
      () => false,
    );
  await nap(150);
  const stack = await page.evaluate(
    () => document.querySelector('.hud-stack')?.textContent.trim() ?? '',
  );
  ledger.check(
    dbl && stack === '×2',
    scope,
    'second press stacks a double boost',
    `popup "Double boost!" shown=${dbl}, .hud-stack=${JSON.stringify(stack)}`,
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
      () => /BOOST/.test(document.querySelector('.hud-hint')?.textContent ?? ''),
      null,
      { timeout: 180_000, polling: 200 },
    );
    const pipsBefore = JSON.stringify(await readPips(page));
    for (const key of ['w', 'ArrowUp', 'Enter']) {
      await page.keyboard.down(key);
      await sleep(150);
      await page.keyboard.up(key);
    }
    await sleep(500);
    const boostPopup = await page.locator('.popup', { hasText: /boost/i }).count();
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
 * holds the left arrow over the yellow line until the ref pulls alongside. Measured as it comes,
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
    await page.goto(`${url}${forCourse('?probe&play&silent&seed=1&s=500')}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__winters?.mode === 'racing', null, {
      timeout: 30_000,
    });
    await sleep(1000);
    const insets = await insetsOf(page);
    const ctl = await controlBoxes(page);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: ctl['left arrow'].x, y: ctl['left arrow'].y, id: 1 }],
    });
    const shown = await page
      .locator('.bubble')
      .waitFor({ state: 'visible', timeout: 12_000 })
      .then(
        () => true,
        () => false,
      );
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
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
    const start = page.locator('button.choice.selected');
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
    const before = await audioStates(page);
    ledger.check(
      !before.includes('running'),
      scope,
      'no running AudioContext before tap',
      `${before.length} created before tap: [${before.join(', ')}] (a closed one is the synth library's import-time probe)`,
    );
    await shot('1-title');
    if (!playthrough) return;

    // ---- Play ----
    const box = await start.boundingBox();
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await page.locator('.hud-you').waitFor({ state: 'visible', timeout: 10_000 });
    await page.waitForTimeout(2000);
    const after = await audioStates(page);
    ledger.check(
      after.includes('running'),
      scope,
      'audio running 2 s after first tap',
      after.length
        ? `${after.length} context(s): [${after.join(', ')}] (autoplay policy: user-gesture-required)`
        : 'NO AudioContext was created',
    );
    await shot('2-play');
    await checkNoOverflow(page, scope, 'play');
    await checkControls(page, scope, insets);
    await checkClearOfControls(page, scope, 'start');
    await checkHud(page, scope, insets);
    const started = await winters(page);
    reportReadouts(ledger, scope, 'start', await sampleReadouts(page, insets), {
      s: started?.s ?? 0,
      probe: started,
      insets,
      touchLandscape: !!profile.landscape,
    });
    await sampleFps(page, scope);

    // The thumbs press the controls' centres: the left thumb an arrow, the right PUSH or EASE.
    const ctl = await controlBoxes(page);
    // Drags that must not scroll, zoom or pan the page: over the canvas, across the arrows, and
    // up off PUSH.
    await drag(page, cdp, scope, 'canvas', [vp.w / 2, vp.h * 0.1], [vp.w / 2, vp.h * 0.4]);
    await drag(
      page,
      cdp,
      scope,
      'steering arrows',
      [ctl['left arrow'].x, ctl['left arrow'].y],
      [ctl['right arrow'].x, ctl['right arrow'].y - 40],
    );
    await drag(page, cdp, scope, 'PUSH', [ctl.push.x, ctl.push.y], [ctl.push.x, ctl.push.y - 120]);
    const hy = ctl['left arrow'].y;
    const xl = ctl['left arrow'].x;
    const xr = ctl['right arrow'].x;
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
    await checkOneJobPerThumb(page, scope, cdp, ctl);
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

    // Steering end to end: a held arrow must move the rider laterally.
    const lateral = async (side) => {
      const d0 = (await winters(page))?.d;
      await hold(cdp, side === 'right' ? xr : xl, hy, 600);
      await sleep(150);
      const d1 = (await winters(page))?.d;
      return { d0, d1 };
    };
    const right = await lateral('right');
    ledger.check(
      right.d0 !== undefined && right.d1 - right.d0 >= 0.5,
      scope,
      'right arrow moves rider right',
      `d ${round(right.d0, 2)} -> ${round(right.d1, 2)} m (need +0.5)`,
    );
    const left = await lateral('left');
    ledger.check(
      left.d0 !== undefined && left.d0 - left.d1 >= 0.5,
      scope,
      'left arrow moves rider left',
      `d ${round(left.d0, 2)} -> ${round(left.d1, 2)} m (need -0.5)`,
    );
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: touchPoint(xr, hy),
    });
    await sleep(150);
    const downWhileHeld = await page.evaluate(() =>
      document.querySelector('.wa-key-right')?.classList.contains('wa-down'),
    );
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(100);
    const downAfter = await page.evaluate(() =>
      document.querySelector('.wa-key-right')?.classList.contains('wa-down'),
    );
    ledger.check(
      downWhileHeld === true && downAfter === false,
      scope,
      'right arrow wa-down class',
      `while held=${downWhileHeld}, after release=${downAfter}`,
    );

    // ---- Race: keep the rider in the lane, tap BOOST twice, wait for the end screen ----
    const deadline = Date.now() + RUN_TIMEOUT_MS;
    const results = page.getByRole('button', { name: /race again/i });
    let attackTapped = false;
    let boostFrom = null;
    let burnChecked = false;
    let bubbleChecked = false;
    let maxBusts = 0;
    let overAt = null;
    let podiumDone = false;
    const sampled = { climb: false, descent: false };
    let komAt = null;
    let climbFrom = null;
    let published = null;
    let courseFailed = false;
    const fills = {};
    // Keep the rider in the lane: a nudge from whichever side is near the edge.
    const steerStep = async (w) => {
      if (w?.mode === 'racing' && w.d < 1.0) await hold(cdp, xr, hy, 200);
      else if (w?.mode === 'racing' && w.d > 2.6) await hold(cdp, xl, hy, 200);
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
          await sampleNow('climb');
        } else if (!sampled.descent && w.s >= komAt + 200) {
          sampled.descent = true;
          await sampleNow('descent');
        }
      }
      if (w) {
        if (w.busts > maxBusts)
          ledger.info(scope, 'bust', `s=${round(w.s)} d=${round(w.d, 2)} t=${round(w.time, 1)} s`);
        maxBusts = Math.max(maxBusts, w.busts);
        await steerStep(w);
      }
      if (!bubbleChecked && (await page.locator('.bubble').isVisible())) {
        bubbleChecked = true;
        await sleep(400);
        reportInside(
          scope,
          'ref bubble',
          await measureInside(page, ['.bubble'], insets, true),
          insets,
          '.bubble',
        );
        await checkClearOfControls(page, scope, 'ref bubble up');
        // The same bubble carrying the ref's longest line: still inside, readable, off the controls.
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
          'ref bubble longest line readable',
          `${JSON.stringify(REF_LONGEST)} at ${long} px (>= 11)`,
        );
        reportInside(
          scope,
          'ref bubble, longest line',
          await measureInside(page, ['.bubble'], insets, true),
          insets,
          '.bubble',
        );
        await checkClearOfControls(page, scope, 'ref bubble, longest line');
      }
      const label = await page.evaluate(() =>
        document.querySelector('.wa-action')?.textContent.trim(),
      );
      // Press BOOST only once settled mid-lane, so the seconds that follow start from a safe place.
      if (!attackTapped && label === 'BOOST' && w?.mode === 'racing' && w.d > 1.3 && w.d < 2.3) {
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
        'button never offered BOOST before the run ended',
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
    const placed = /^[1-6](ST|ND|RD|TH)$/i.test(place ?? '');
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
    if (profile.mustPlace)
      ledger.check(maxBusts === 0, scope, 'probe-steered run has no busts', `busts=${maxBusts}`);
    await checkNoOverflow(page, scope, 'results');
    await checkScreenFit(page, scope, 'results', insets, fontNote);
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

    // ---- Restart ----
    const rb = await results.boundingBox();
    await page.touchscreen.tap(rb.x + rb.width / 2, rb.y + rb.height / 2);
    await page.waitForTimeout(300);
    const w1 = await winters(page);
    await sleep(500);
    const w2 = await winters(page);
    const zoneOk = await page.evaluate(() => {
      const z = document.querySelector('.wa-key-left');
      const r = z?.getBoundingClientRect();
      return (
        !!r &&
        r.width > 0 &&
        r.height > 0 &&
        !!document
          .elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
          ?.closest('.wa-steer')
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
        ? `mode ${w1.mode}/${w2.mode}, time ${round(w1.time, 2)} -> ${round(w2.time, 2)} s (<3), s ${round(w1.s)} -> ${round(w2.s)} m, left arrow usable=${zoneOk}`
        : 'no probe state',
    );
    await page.waitForTimeout(1700);
    const again = await audioStates(page);
    ledger.check(
      again.includes('running'),
      scope,
      'audio running 2 s after Race again',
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
    const profiles = PROFILES.filter((p) => p.name.toLowerCase().includes(only.toLowerCase()));
    for (const profile of profiles) {
      console.log(`\n== ${profile.name} ==`);
      if (bubbleOnly) {
        await checkBubble(browser, url, profile);
        continue;
      }
      if (!pauseOnly) await runProfile(browser, url, profile);
      if (playthrough || pauseOnly) await checkPauseTouch({ browser, url, profile, ledger });
      if (playthrough && !pauseOnly) await checkBubble(browser, url, profile);
      if (playthrough || pauseOnly) await checkBanners({ browser, url, profile, ledger });
    }
    if (!bubbleOnly && (!only || only.toLowerCase() === 'desktop') && (playthrough || pauseOnly)) {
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
