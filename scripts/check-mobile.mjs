/* global document, window, innerWidth, innerHeight, getComputedStyle, devicePixelRatio, matchMedia, setTimeout */
// Mobile-emulation acceptance checks for Winters Arcade (Slice 1 spec, "4. Acceptance").
// usage: npm run check:mobile            (builds first; serves dist/ with `vite preview`)
//        node scripts/check-mobile.mjs [--only <profile substring>] [--no-playthrough]
// Exits non-zero if any check FAILs. Screenshots land in check-output/ (gitignored).
import { devices } from 'playwright';
import { mkdirSync } from 'node:fs';
import { createLedger, withBrowserAndServer } from './lib/harness.mjs';

const OUT = 'check-output';
const RUN_TIMEOUT_MS = 8 * 60_000;
const FPS_SAMPLE_MS = 5000;
const IG_UA_SUFFIX =
  ' Instagram 330.0.0.12.113 (iPhone14,5; iOS 16_6; en_US; en-US; scale=3.00; 1170x2532; 570000000)';

// Chromium cannot reproduce the notch itself, so safe-area insets are injected over CDP.
const NOTCH_PORTRAIT = { top: 47, bottom: 34, left: 0, right: 0 };
const NOTCH_LANDSCAPE = { top: 0, bottom: 21, left: 47, right: 47 };

const PROFILES = [
  { name: 'iPhone 13', options: devices['iPhone 13'], insets: NOTCH_PORTRAIT },
  { name: 'iPhone 13 landscape', options: devices['iPhone 13 landscape'], insets: NOTCH_LANDSCAPE },
  { name: 'Pixel 7', options: devices['Pixel 7'] },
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
mkdirSync(OUT, { recursive: true });
const ledger = createLedger();

/** Runs in the page before any app code: counts AudioContexts and samples frame times. */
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
  window.__frames = null;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) =>
    raf((t) => {
      window.__frames?.push(t);
      cb(t);
    });
}

const round = (n, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

/** Bounding boxes and ancestry are read in-page; this is the shared snippet. */
const PAGE_HELPERS = `
  const box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const label = (e) => e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\\s+/).join('.') : '') + (e.textContent ? '[' + e.textContent.trim().slice(0, 18) + ']' : '');
`;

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

async function scrollMetrics(page) {
  return page.evaluate(() => ({
    sh: document.documentElement.scrollHeight,
    ih: innerHeight,
    sw: document.documentElement.scrollWidth,
    iw: innerWidth,
    sy: window.scrollY,
    bsh: document.body.scrollHeight,
  }));
}

/** Descendants of `rootSel` that are rendered but poke outside the viewport (or the safe rect). */
async function outsideViewport(page, rootSel, insets) {
  return page.evaluate(
    ({ rootSel, insets, helpers }) => {
      const run = new Function(
        'rootSel',
        'insets',
        `${helpers}
        const root = document.querySelector(rootSel);
        if (!root) return { missing: true, bad: [], n: 0 };
        const vw = innerWidth, vh = innerHeight;
        const nodes = [root, ...root.querySelectorAll('*')].filter((e) => {
          const r = e.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden';
        });
        const bad = [];
        for (const e of nodes) {
          const b = box(e);
          const over = Math.max(-b.l + insets.left, -b.t + insets.top, b.r - (vw - insets.right), b.b - (vh - insets.bottom), 0);
          if (over > 0.5) bad.push({ el: label(e), over: Math.round(over * 10) / 10, box: [b.l, b.t, b.r, b.b].map(Math.round) });
        }
        return { bad, n: nodes.length };`,
      );
      return run(rootSel, insets);
    },
    { rootSel, insets, helpers: PAGE_HELPERS },
  );
}

async function registerLink(page) {
  return page.evaluate(() => {
    const a = [...document.querySelectorAll('a')].find(
      (x) => /^https?:\/\//.test(x.getAttribute('href') ?? '') && x.target === '_blank',
    );
    if (!a) return null;
    const r = a.getBoundingClientRect();
    const s = getComputedStyle(a);
    return {
      href: a.href,
      w: r.width,
      h: r.height,
      visible: r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none',
      inView: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
    };
  });
}

function overlapArea(a, b) {
  const w = Math.min(a.r, b.r) - Math.max(a.l, b.l);
  const h = Math.min(a.b, b.b) - Math.max(a.t, b.t);
  return w > 0 && h > 0 ? w * h : 0;
}

const touchPoint = (x, y) => [{ x, y, id: 1 }];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function checkScreenFit(page, scope, screenName, insets) {
  const fit = await outsideViewport(page, '.screen .card', {
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  });
  ledger.check(
    !fit.missing && fit.bad.length === 0,
    scope,
    `${screenName} fits viewport`,
    fit.missing
      ? 'no .card'
      : fit.bad.length
        ? `${fit.bad.length}/${fit.n} clipped, worst ${JSON.stringify(fit.bad.sort((a, b) => b.over - a.over)[0])}`
        : `${fit.n} elements inside`,
  );
  if (Object.values(insets).some((v) => v > 0)) {
    const safe = await outsideViewport(page, '.screen .card', insets);
    ledger.check(
      !safe.missing && safe.bad.length === 0,
      scope,
      `${screenName} inside safe area`,
      safe.bad.length ? JSON.stringify(safe.bad[0]) : `insets ${JSON.stringify(insets)}`,
    );
  }
}

async function checkRegister(page, scope, screenName) {
  const link = await registerLink(page);
  const ok = !!link && link.visible && link.h >= 44;
  ledger.check(
    ok,
    scope,
    `${screenName} register link`,
    link
      ? `${link.visible ? 'visible' : 'hidden'}, h=${round(link.h)}px, w=${round(link.w)}px, in view=${link.inView}`
      : 'no http(s) target=_blank anchor',
  );
}

async function checkNoScroll(page, scope, where) {
  const m = await scrollMetrics(page);
  ledger.check(
    m.sh <= m.ih && m.sw <= m.iw,
    scope,
    `no overflow (${where})`,
    `scrollH ${m.sh}/${m.ih}, scrollW ${m.sw}/${m.iw}`,
  );
}

async function checkControls(page, scope, insets) {
  const r = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const box = (e) => {
      const b = e?.getBoundingClientRect();
      return b && { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height };
    };
    return {
      vw: innerWidth,
      vh: innerHeight,
      left: box(q('.wa-zone-left')),
      right: box(q('.wa-zone-right')),
      action: box(q('.wa-action')),
      text: q('.wa-action')?.textContent.trim(),
    };
  });
  const { vw, vh } = r;
  for (const side of ['left', 'right']) {
    const z = r[side];
    const wf = z ? z.w / vw : 0;
    const hf = z ? z.h / vh : 0;
    ledger.check(
      !!z && wf >= 0.35 && hf >= 0.4,
      scope,
      `steering zone ${side}`,
      `${round(wf * 100)}% w x ${round(hf * 100)}% h of viewport`,
    );
  }
  const a = r.action;
  if (!a) return ledger.fail(scope, 'action button', 'missing .wa-action');
  const edge = Math.min(a.l, a.t, vw - a.r, vh - a.b);
  const rider = { l: vw * 0.35, r: vw * 0.65, t: vh * 0.55, b: vh * 0.95 };
  const ov = overlapArea(a, rider) / (a.w * a.h);
  ledger.check(a.w >= 92 && a.h >= 92, scope, 'action size', `${round(a.w)}x${round(a.h)}px`);
  ledger.check(edge >= 8, scope, 'action edge margin', `${round(edge)}px to nearest edge`);
  ledger.check(
    /^(ATTACK|GRAB|—)$/i.test(r.text ?? ''),
    scope,
    'action label',
    JSON.stringify(r.text),
  );
  ledger.check(
    ov <= 0.1,
    scope,
    'action vs rider area',
    `${round(ov * 100)}% overlap with centre-bottom rect`,
  );
  if (Object.values(insets).some((v) => v > 0)) {
    const over = Math.max(
      insets.left - a.l,
      insets.top - a.t,
      a.r - (vw - insets.right),
      a.b - (vh - insets.bottom),
    );
    ledger.check(over <= 0.5, scope, 'action inside safe area', `${round(over)}px overshoot`);
  }
}

async function checkHud(page, scope, insets) {
  const r = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const box = (e) => {
      const b = e.getBoundingClientRect();
      return { l: b.left, t: b.top, r: b.right, b: b.bottom };
    };
    const fs = (e) => parseFloat(getComputedStyle(e).fontSize);
    const blocks = { place: q('.hud-place'), clock: q('.hud-clock'), legs: q('.hud-legs') };
    if (!blocks.place || !blocks.clock || !blocks.legs) return null;
    return {
      vw: innerWidth,
      vh: innerHeight,
      boxes: Object.fromEntries(Object.entries(blocks).map(([k, e]) => [k, box(e)])),
      fonts: {
        place: fs(q('.hud-place b')),
        placeOf: fs(q('.hud-place span')),
        clock: fs(q('.hud-clock span')),
        legsLabel: fs(q('.hud-legs-label span')),
      },
      barH: q('.hud-bar').getBoundingClientRect().height,
    };
  });
  if (!r) return ledger.fail(scope, 'HUD present', 'missing .hud-place/.hud-clock/.hud-legs');
  const out = Object.entries(r.boxes).filter(
    ([, b]) =>
      b.l < insets.left - 0.5 ||
      b.t < insets.top - 0.5 ||
      b.r > r.vw - insets.right + 0.5 ||
      b.b > r.vh,
  );
  ledger.check(
    out.length === 0,
    scope,
    'HUD inside viewport',
    out.length
      ? out.map(([k, b]) => `${k} [${Object.values(b).map(Math.round)}]`).join('; ')
      : 'place, clock, legs inside' + (insets.top || insets.left ? ' and safe area' : ''),
  );
  const small = Object.entries(r.fonts).filter(([, v]) => v < 12);
  ledger.check(
    small.length === 0 && r.barH >= 12,
    scope,
    'HUD readable size',
    `fonts ${JSON.stringify(Object.fromEntries(Object.entries(r.fonts).map(([k, v]) => [k, round(v)])))}, bar ${round(r.barH)}px`,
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
    clashes.join('; ') || 'no overlaps',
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
  const text = `median ${round(fps)} fps over ${frames.length} frames (SwiftShader software GL; triangle count not exposed by the app)`;
  if (fps < 30) ledger.warn(scope, 'frame rate', text);
  else ledger.pass(scope, 'frame rate', text);
}

async function audioState(page) {
  return page.evaluate(() => (window.__audio ?? []).map((c) => c.state));
}

async function runProfile(browser, url, profile) {
  const scope = profile.name;
  const slug = scope.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const shot = (name) =>
    page.screenshot({ path: `${OUT}/${slug}-${name}.png` }).catch(() => undefined);
  const context = await browser.newContext(profile.options);
  const page = await context.newPage();
  const problems = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) => {
    // The Google Fonts stylesheet is an external request; the sandbox may be offline. Not an app error.
    if (!/fonts\.(googleapis|gstatic)\.com/.test(r.url()))
      problems.push(`requestfailed: ${r.url()}`);
  });
  await page.addInitScript(installProbes);
  const cdp = await context.newCDPSession(page);
  const insets = { top: 0, right: 0, bottom: 0, left: 0 };
  try {
    if (profile.insets)
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: profile.insets });
  } catch (e) {
    ledger.warn(scope, 'safe-area emulation', `CDP override unavailable: ${e.message}`);
  }

  try {
    // ---- Title ----
    await page.goto(url, { waitUntil: 'load' });
    const start = page.getByRole('button', { name: /tap to race/i });
    await start.waitFor({ state: 'visible', timeout: 30_000 });
    await page.waitForTimeout(800);
    Object.assign(insets, await insetsOf(page));
    if (profile.insets && !Object.values(insets).some((v) => v > 0)) {
      ledger.warn(
        scope,
        'safe-area emulation',
        'override accepted but env(safe-area-inset-*) is still 0; safe-area checks skipped',
      );
    } else if (profile.insets) {
      ledger.info(scope, 'safe-area insets', JSON.stringify(insets));
    }
    const vp = await page.evaluate(() => ({
      w: innerWidth,
      h: innerHeight,
      dpr: devicePixelRatio,
      touch: matchMedia('(pointer: coarse)').matches,
    }));
    ledger.info(scope, 'viewport', `${vp.w}x${vp.h} @${vp.dpr}x, coarse pointer=${vp.touch}`);
    await checkNoScroll(page, scope, 'title');
    await checkScreenFit(page, scope, 'title', insets);
    await checkRegister(page, scope, 'title');
    const audioBefore = await audioState(page);
    ledger.check(
      audioBefore.length === 0,
      scope,
      'no AudioContext before tap',
      `${audioBefore.length} created`,
    );
    await shot('1-title');
    if (!playthrough) return;

    // ---- Play ----
    const box = await start.boundingBox();
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await page.locator('.hud').waitFor({ state: 'visible', timeout: 10_000 });
    await page.waitForTimeout(2000);
    const audioAfter = await audioState(page);
    if (audioAfter.length === 0) {
      ledger.warn(
        scope,
        'audio after tap',
        'audio not wired: 0 AudioContexts 2 s after tapping "Tap to race"',
      );
    } else {
      ledger.check(
        audioAfter.includes('running'),
        scope,
        'audio after tap',
        `${audioAfter.length} context(s): ${audioAfter.join(', ')}`,
      );
    }
    await shot('2-play');
    await checkNoScroll(page, scope, 'play');
    await checkControls(page, scope, insets);
    await checkHud(page, scope, insets);
    await sampleFps(page, scope);

    // Drag a finger down the middle of the screen: the page must not scroll.
    const { vw, vh } = { vw: vp.w, vh: vp.h };
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: touchPoint(vw / 2, vh * 0.3),
    });
    for (let i = 1; i <= 8; i++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: touchPoint(vw / 2, vh * (0.3 + 0.05 * i)),
      });
      await sleep(30);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const after = await scrollMetrics(page);
    ledger.check(
      after.sy === 0 && after.sh <= after.ih,
      scope,
      'drag does not scroll',
      `scrollY=${after.sy}`,
    );

    // Hold the right steering zone for 400 ms.
    const hx = vw * 0.7;
    const hy = vh * 0.52;
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: touchPoint(hx, hy),
    });
    await sleep(200);
    const downWhileHeld = await page.evaluate(() =>
      document.querySelector('.wa-zone-right')?.classList.contains('wa-down'),
    );
    await sleep(200);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(100);
    const downAfter = await page.evaluate(() =>
      document.querySelector('.wa-zone-right')?.classList.contains('wa-down'),
    );
    ledger.check(
      downWhileHeld === true && downAfter === false,
      scope,
      'right zone press',
      `wa-down while held=${downWhileHeld}, after release=${downAfter}`,
    );

    // The context button: grab in the feed zone, attack after it. Wait for ATTACK, then tap once.
    const deadline = Date.now() + RUN_TIMEOUT_MS;
    const results = page.getByRole('button', { name: /race again/i });
    let attackSeen = false;
    while (Date.now() < deadline) {
      const label = await page.evaluate(() =>
        document.querySelector('.wa-action')?.textContent.trim(),
      );
      if (label === 'ATTACK') {
        attackSeen = true;
        break;
      }
      if (await results.isVisible()) break;
      await sleep(250);
    }
    if (!attackSeen) {
      ledger.fail(scope, 'attack popup', 'button never offered ATTACK before the run ended');
    } else {
      const ab = await page.locator('.wa-action').boundingBox();
      await page.touchscreen.tap(ab.x + ab.width / 2, ab.y + ab.height / 2);
      const popup = await page
        .locator('.popup', { hasText: /attack/i })
        .first()
        .waitFor({ state: 'visible', timeout: 1000 })
        .then(
          () => true,
          () => false,
        );
      ledger.check(
        popup,
        scope,
        'attack popup within 1 s',
        popup ? 'popup "Attack!" shown' : 'no popup',
      );
      await shot('3-attack');
    }

    // ---- Let the run finish ----
    const finished = await results
      .waitFor({ state: 'visible', timeout: Math.max(1000, deadline - Date.now()) })
      .then(
        () => true,
        () => false,
      );
    if (!finished) {
      ledger.fail(scope, 'run finishes', `no "Race again" within ${RUN_TIMEOUT_MS / 60000} min`);
      await shot('x-timeout');
      return;
    }
    await page.waitForTimeout(600);
    await shot('4-results');
    const place = await page.evaluate(() =>
      document.querySelector('.screen .card h1')?.textContent.trim(),
    );
    ledger.check(
      /^(\d+(ST|ND|RD|TH)|Disqualified)$/i.test(place ?? '') && !/^7/.test(place ?? ''),
      scope,
      'results show a place',
      JSON.stringify(place),
    );
    await checkNoScroll(page, scope, 'results');
    await checkScreenFit(page, scope, 'results', insets);
    await checkRegister(page, scope, 'results');
    const copyBtn = await page.getByRole('button', { name: /copy link/i }).boundingBox();
    ledger.info(
      scope,
      'Copy link button',
      copyBtn ? `${round(copyBtn.width)}x${round(copyBtn.height)}px` : 'missing',
    );

    // ---- Restart ----
    const rb = await results.boundingBox();
    await page.touchscreen.tap(rb.x + rb.width / 2, rb.y + rb.height / 2);
    const t0 = Date.now();
    let clock = null;
    while (Date.now() - t0 < 3000) {
      clock = await page.evaluate(() => {
        const m = /(\d+):(\d\d)\.(\d)/.exec(
          document.querySelector('.hud-layer:not([hidden]) .hud-clock')?.textContent ?? '',
        );
        return m ? Number(m[1]) * 60 + Number(m[2]) + Number(m[3]) / 10 : null;
      });
      if (clock !== null && clock < 3) break;
      await sleep(100);
    }
    ledger.check(
      clock !== null && clock < 3,
      scope,
      'restart works',
      `HUD clock ${clock === null ? 'not visible' : clock + ' s'} after ${Date.now() - t0} ms`,
    );
    await shot('5-restarted');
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

await withBrowserAndServer(async ({ browser, url }) => {
  const profiles = PROFILES.filter((p) => p.name.toLowerCase().includes(only.toLowerCase()));
  for (const profile of profiles) {
    console.log(`\n== ${profile.name} ==`);
    await runProfile(browser, url, profile);
  }
});

const [pass, fail, warn] = ['PASS', 'FAIL', 'WARN'].map((s) => ledger.count(s));
console.log(`\n${pass} pass, ${fail} fail, ${warn} warn. Screenshots in ${OUT}/`);
process.exit(fail > 0 ? 1 : 0);
