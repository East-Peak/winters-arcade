/* global document, innerWidth, innerHeight, getComputedStyle */
// Page-side measurements and reporting for the race readouts (.wr-*) and the podium (.wp-*).
import { CHECK_FIELD_SIZE } from './checkCourse.mjs';
import { courseFromProbe, expectedDistanceLabel } from './course.mjs';

const round = (n, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

/** One in-page pass over the readouts and the boosts module: everything the report needs, as plain data. */
export function sampleReadouts(page, insets) {
  return page.evaluate((insets) => {
    const vw = innerWidth;
    const vh = innerHeight;
    const q = (s) => document.querySelector(s);
    const rect = (e) => {
      const b = e.getBoundingClientRect();
      return { l: b.left, t: b.top, r: b.right, b: b.bottom };
    };
    const rendered = (e) => {
      const b = e.getBoundingClientRect();
      return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== 'hidden';
    };
    const describe = (e) =>
      e.tagName.toLowerCase() +
      (typeof e.className === 'string' && e.className.trim()
        ? '.' + e.className.trim().split(/\s+/).join('.')
        : '') +
      '[' +
      (e.textContent ?? '').trim().slice(0, 14) +
      ']';
    // What of an element is actually on screen: its box clipped by every overflow-clipping ancestor.
    const visibleRect = (e) => {
      let r = rect(e);
      for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
        const cs = getComputedStyle(a);
        if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
        const c = rect(a);
        r = {
          l: Math.max(r.l, c.l),
          t: Math.max(r.t, c.t),
          r: Math.min(r.r, c.r),
          b: Math.min(r.b, c.b),
        };
        if (r.r <= r.l || r.b <= r.t) return null;
      }
      return r;
    };
    const root = q('.wr-root');
    if (!root) return { missing: true };
    // The card slides in and out: measure it only once its transform has settled.
    const cardEl = q('.wr-card.wr-show');
    const cardT = cardEl ? getComputedStyle(cardEl).transform : 'none';
    const cardShown = !!cardEl && (cardT === 'none' || cardT === 'matrix(1, 0, 0, 1, 0, 0)');

    // Every rendered readout element and the you panel / boost pips of the HUD root; the climb card is only measured once it has settled.
    const hudPieces = [...document.querySelectorAll('.hud-you, .hud-effort, .hud-pad')];
    const all = [
      ...root.querySelectorAll('*'),
      ...hudPieces.flatMap((p) => [p, ...p.querySelectorAll('*')]),
    ]
      .filter(
        (e) => !e.closest('.wr-card') || (cardShown && e.matches('.wr-card-big, .wr-card-sub')),
      )
      // .wr-pin is the positioning wrapper of a dot, chip or count; its visible child is what gets measured.
      .filter((e) => !e.matches('.wr-pin') && rendered(e) && visibleRect(e));
    const outside = [];
    for (const e of all) {
      const b = visibleRect(e);
      const over = Math.max(
        insets.left - b.l,
        insets.top - b.t,
        b.r - (vw - insets.right),
        b.b - (vh - insets.bottom),
        0,
      );
      if (over > 0.5)
        outside.push({
          el: describe(e),
          over: Math.round(over * 10) / 10,
          box: [b.l, b.t, b.r, b.b].map(Math.round),
        });
    }
    outside.sort((a, b) => b.over - a.over);
    const hasText = (e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    const clipped = all
      .filter((e) => hasText(e) && e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1)
      .map((e) => ({ el: describe(e), scrollWidth: e.scrollWidth, clientWidth: e.clientWidth }));
    // No text under 12 px on a desktop, 11 px on a phone, anywhere in either HUD root (banners included).
    const touch = !!q('#stage.touch');
    const minPx = touch ? 11 : 12;
    const small = [...root.querySelectorAll('*'), ...document.querySelectorAll('.hud-layer *')]
      .filter((e) => hasText(e) && rendered(e) && !e.closest('.wr-card:not(.wr-show)'))
      .map((e) => ({ el: describe(e), px: parseFloat(getComputedStyle(e).fontSize) }))
      .filter((x) => x.px < minPx);

    const box = (e) => (e && rendered(e) ? rect(e) : null);
    const union = (els) => {
      const rs = els.filter((e) => e && rendered(e)).map(rect);
      if (!rs.length) return null;
      return {
        l: Math.min(...rs.map((r) => r.l)),
        t: Math.min(...rs.map((r) => r.t)),
        r: Math.max(...rs.map((r) => r.r)),
        b: Math.max(...rs.map((r) => r.b)),
      };
    };
    const wr = {
      radar: box(q('.wr-radar')),
      road: box(q('.wr-road')),
      map: box(q('.wr-map')),
      you: box(q('.hud-you')),
      pips: box(q('.hud-pad')),
      // The tactics line: a chip beside the rail on a phone (only while a move is live).
      tactic: box(q('.wr-tactic')),
      card: cardShown ? union([q('.wr-card-big'), q('.wr-card-sub')]) : null,
    };
    const other = {
      mute: box(q('.mute')),
      pause: box(q('.pause-btn')),
      // The thumb regions (their rectangles are what answers a touch).
      action: box(q('.wa-action')),
      steer: box(q('.wa-steer')),
      push: box(q('.wa-push')),
      ease: box(q('.wa-ease')),
    };
    // Pop-ups overshoot in and drift away: only a settled one counts, not its pop-in or fade-out.
    const popups = [...document.querySelectorAll('.popup')]
      .filter((e) => {
        const t = e.getAnimations()[0]?.currentTime;
        return (
          rendered(e) &&
          parseFloat(getComputedStyle(e).opacity) >= 0.95 &&
          (t === undefined || Number(t) >= 400)
        );
      })
      .map((e) => {
        // Layout box: the pop-up's -2deg tilt is decoration and would add a few px to its bounding box.
        const r = rect(e);
        const cx = (r.l + r.r) / 2;
        const cy = (r.t + r.b) / 2;
        return {
          l: cx - e.offsetWidth / 2,
          r: cx + e.offsetWidth / 2,
          t: cy - e.offsetHeight / 2,
          b: cy + e.offsetHeight / 2,
        };
      });
    const area = (a, b) => {
      const w = Math.min(a.r, b.r) - Math.max(a.l, b.l);
      const h = Math.min(a.b, b.b) - Math.max(a.t, b.t);
      return w > 0 && h > 0 ? w * h : 0;
    };
    const clashes = [];
    const wrNames = Object.keys(wr).filter((k) => wr[k]);
    for (let i = 0; i < wrNames.length; i++) {
      for (let j = i + 1; j < wrNames.length; j++) {
        // On a desktop the tactics line is a row inside the race panel.
        if (`${wrNames[i]}/${wrNames[j]}` === 'radar/tactic' && !touch) continue;
        const a = area(wr[wrNames[i]], wr[wrNames[j]]);
        if (a > 4) clashes.push(`${wrNames[i]}/${wrNames[j]} ${Math.round(a)}px2`);
      }
      for (const [name, b] of Object.entries(other)) {
        // A phone draws the boost pips on BOOST itself: that one meeting is the design.
        if (wrNames[i] === 'pips' && name === 'action' && touch) continue;
        const a = b ? area(wr[wrNames[i]], b) : 0;
        if (a > 4) clashes.push(`${wrNames[i]}/${name} ${Math.round(a)}px2`);
      }
    }
    for (const p of popups) {
      for (const [name, b] of Object.entries(other)) {
        const a = b ? area(p, b) : 0;
        if (a > 4) clashes.push(`popup/${name} ${Math.round(a)}px2`);
      }
      for (const k of ['road', 'radar', 'you', 'pips', 'map', 'card', 'tactic']) {
        const a = wr[k] ? area(p, wr[k]) : 0;
        if (a > 4)
          clashes.push(
            `popup/${k} ${Math.round(a)}px2 (popup y ${Math.round(p.t)}-${Math.round(p.b)}, ${k} y ${Math.round(wr[k].t)}-${Math.round(wr[k].b)})`,
          );
      }
    }

    // How much of the central region (middle 40% of the width, from 35% of the height down) each piece covers.
    const central = { l: vw * 0.3, r: vw * 0.7, t: vh * 0.35, b: vh };
    const centralArea = (central.r - central.l) * (central.b - central.t);
    const occlusion = {};
    for (const k of ['radar', 'road', 'you', 'pips', 'map'])
      occlusion[k] = wr[k] ? area(wr[k], central) / centralArea : 0;
    // The ladder's labels: what is on screen, and whether any two of them touch.
    const labels = [...document.querySelectorAll('.wr-label')].filter(rendered);
    const labelBoxes = labels.map(rect);
    const labelClash = [];
    for (let i = 0; i < labelBoxes.length; i++)
      for (let j = i + 1; j < labelBoxes.length; j++)
        if (area(labelBoxes[i], labelBoxes[j]) > 1)
          labelClash.push(`${labels[i].textContent.trim()} / ${labels[j].textContent.trim()}`);
    const labelText = labels.map((e) => e.textContent.replace(/\s+/g, ' ').trim());

    // Every panel sits on the one plate: the class is there, and what is on screen looks like a bare plate.
    const bare = document.createElement('div');
    bare.className = 'plate';
    document.body.append(bare);
    const look = (e) => {
      const c = getComputedStyle(e);
      return [
        c.backgroundColor,
        c.boxShadow,
        c.borderTopWidth,
        c.borderTopStyle,
        c.borderTopColor,
      ].join('|');
    };
    const plateLook = look(bare);
    bare.remove();
    // A phone's boost pips are drawn on the BOOST button, not on a plate of their own.
    const plateBad = [
      '.hud-you',
      '.hud-effort',
      ...(touch ? [] : ['.hud-pad']),
      '.wr-road',
      '.wr-radar',
      '.wr-map',
      '.wr-card',
      '.mute',
      '.pause-btn',
    ]
      .map((sel) => [sel, q(sel)])
      .filter(
        ([, e]) => e && (!e.classList.contains('plate') || (rendered(e) && look(e) !== plateLook)),
      )
      .map(([sel]) => sel);

    const rdots = [...document.querySelectorAll('.wr-rdot')];
    const bodyW = (e) => e.querySelector('.wr-rdot-body')?.getBoundingClientRect().width ?? 0;
    const you = q('.wr-rdot.wr-you');
    const lane = q('.wr-rlane');
    const yb = you?.querySelector('.wr-rdot-body')?.getBoundingClientRect();
    const lb = lane?.getBoundingClientRect();
    const fill = q('.wr-progress-fill');
    const slices = [...document.querySelectorAll('.wr-slice')];
    // The pips that are on screen: the you panel's row on a desktop, the plate by the button on a phone.
    const pipRow = [...document.querySelectorAll('.hud-pips')].find(rendered);
    const pips = [...(pipRow?.querySelectorAll('u') ?? [])].map((e) => e.className.trim());
    return {
      missing: false,
      n: all.length,
      outside,
      clipped,
      small,
      clashes,
      occlusion,
      labelText,
      plateBad,
      labelClash,
      minPx,
      rdots: rdots.length,
      youDots: document.querySelectorAll('.wr-rdot.wr-you').length,
      rivalMin: Math.min(...rdots.filter((e) => e !== you && rendered(e)).map(bodyW)),
      youSize: yb ? yb.width : 0,
      youAt:
        yb && lb && lb.height > 0 ? ((yb.top + yb.height / 2 - lb.top) / lb.height) * 100 : null,
      state: q('.hud-tag')?.textContent.trim() ?? null,
      moto: !!q('.wr-moto'),
      slices: slices.length,
      bands: slices.map((e) => e.getAttribute('data-band')),
      dist: q('.wr-dist')?.textContent.trim() ?? null,
      fill: fill ? fill.getBoundingClientRect().width : null,
      listPresent: !!q('.wr-list'),
      mapVisible: !!q('.wr-map') && rendered(q('.wr-map')),
      pips,
      pieces: Object.keys(wr).filter((k) => wr[k]),
    };
  }, insets);
}

/**
 * Turn one sample into ledger lines. `s` is the probe's metres along the course at sample time;
 * `probe` is the whole probe object, whose published course says where the KOM is.
 */
export function reportReadouts(
  ledger,
  scope,
  label,
  d,
  { s, insets, probe, touchLandscape = false },
) {
  const at = `[${label}]`;
  if (d.missing) return ledger.fail(scope, `readouts present ${at}`, 'no .wr-root in the page');
  const safe = Object.values(insets).some((v) => v > 0) ? 'safe area' : 'viewport';
  ledger.check(
    d.n > 0 && d.outside.length === 0,
    scope,
    `readouts + boosts inside ${safe} ${at}`,
    d.outside.length
      ? `${d.outside.length}/${d.n} outside, worst ${JSON.stringify(d.outside[0])}`
      : `${d.n} elements inside (pieces: ${d.pieces.join(', ')})`,
  );
  ledger.check(
    d.clashes.length === 0,
    scope,
    `readouts do not overlap HUD/controls ${at}`,
    d.clashes.join('; ') || 'no overlaps',
  );
  ledger.check(
    d.clipped.length === 0 && d.small.length === 0,
    scope,
    `readout text clipped/small ${at}`,
    d.clipped.length || d.small.length
      ? `clipped ${JSON.stringify(d.clipped.slice(0, 2))} small(<${d.minPx}px) ${JSON.stringify(d.small.slice(0, 2))}`
      : `no clipped text, none under ${d.minPx}px`,
  );
  const occ = Object.entries(d.occlusion);
  ledger.check(
    occ.every(([, f]) => f <= 0.05),
    scope,
    `centre region stays clear ${at}`,
    occ.map(([k, f]) => `${k} ${round(f * 100)}%`).join(', ') + ' (limit 5%)',
  );
  let flipped = null;
  let courseProblem = null;
  try {
    flipped = expectedDistanceLabel(courseFromProbe(probe), s);
  } catch (error) {
    courseProblem = error.message;
  }
  ledger.check(
    courseProblem === null,
    scope,
    `course published for the checks ${at}`,
    courseProblem ?? 'the probe carries a whole course, every mark finite',
  );
  const distOk =
    courseProblem === null &&
    !!d.dist &&
    /^(((KOM|FINISH) IN|BOOST ZONE IN|PRIME IN) \d+ m|BOOST NOW )/.test(d.dist) &&
    // The strip gives way to a pad or a prime (Goal B3) while one is announced: the KOM/FINISH flip is
    // only judged when it is showing its own distance.
    (flipped === null ||
      d.dist.startsWith(flipped) ||
      /^((BOOST ZONE IN|PRIME IN) \d+ m|BOOST NOW )/.test(d.dist));
  ledger.check(
    d.rdots === CHECK_FIELD_SIZE &&
      d.youDots === 1 &&
      d.moto &&
      Math.abs((d.youAt ?? -99) - 62) <= 2 &&
      /^(IN THE BUNCH|SOLO|OFF THE BACK|OFF THE FRONT|AWAY)$/.test(d.state ?? '') &&
      !d.listPresent,
    scope,
    `radar truth ${at}`,
    `rider dots=${d.rdots} (${CHECK_FIELD_SIZE}), you=${d.youDots}, you at ${round(d.youAt ?? NaN)}% down the lane (62 +-2), state ${JSON.stringify(d.state)}, moto=${d.moto}, .wr-list present=${d.listPresent} (must be false)`,
  );
  ledger.check(
    d.plateBad.length === 0,
    scope,
    `every panel is a plate ${at}`,
    d.plateBad.length
      ? `not on the plate: ${d.plateBad.join(', ')}`
      : 'class and computed look match a bare plate',
  );
  ledger.check(
    d.labelClash.length === 0 &&
      d.labelText.some((t) => /^You\b/.test(t)) &&
      d.labelText.every((t) => !/NaN/.test(t)),
    scope,
    `ladder labels ${at}`,
    d.labelClash.length
      ? `touching: ${d.labelClash.join('; ')}`
      : `${d.labelText.length} labels, none touching: ${JSON.stringify(d.labelText)}`,
  );
  ledger.check(
    d.rivalMin >= 8 && d.youSize >= 12,
    scope,
    `radar dot sizes ${at}`,
    `smallest rival ${round(d.rivalMin)}px (>=8), you ${round(d.youSize)}px (>=12)`,
  );
  const bandsOk = d.bands.every((b) => ['down', 'flat', 'rolling', 'climb', 'steep'].includes(b));
  const wantBand = label === 'climb' ? ['climb', 'steep'] : label === 'descent' ? ['down'] : null;
  const bandSeen = wantBand ? d.bands.some((b) => wantBand.includes(b)) : true;
  ledger.check(
    d.slices === 40 && bandsOk && distOk && bandSeen,
    scope,
    `road ahead ${at}`,
    `${d.slices} slices (40), bands valid=${bandsOk}${wantBand ? `, has ${wantBand.join('/')}=${bandSeen}` : ''}, dist ${JSON.stringify(d.dist)} at s=${round(s, 0)} m${flipped ? ` (expect ${flipped})` : ''}, progress fill ${round(d.fill ?? NaN)}px`,
  );
  ledger.check(
    !d.listPresent && (!touchLandscape || !d.mapVisible),
    scope,
    `rider list gone, minimap hidden on touch landscape ${at}`,
    `.wr-list present=${d.listPresent} (must be false), .wr-map visible=${d.mapVisible}${touchLandscape ? ' (must be false in landscape)' : ''}`,
  );
  const inHand = d.pips.filter((c) => c === '').length;
  ledger.check(
    d.pips.length === 5,
    scope,
    `boost pips ${at}`,
    `${d.pips.length} pips (5): ${d.pips.map((c) => c || 'ready').join(',')}; in hand ${inHand}`,
  );
}

/** Text-bearing .wp elements: inside the viewport/safe area, unclipped. */
export function sampleWords(page, insets) {
  return page.evaluate((insets) => {
    const vw = innerWidth;
    const vh = innerHeight;
    const rendered = (e) => {
      const b = e.getBoundingClientRect();
      return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== 'hidden';
    };
    const els = [...document.querySelectorAll('.wp-root *')].filter(
      (e) => rendered(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()),
    );
    const outside = [];
    const clipped = [];
    for (const e of els) {
      const b = e.getBoundingClientRect();
      const over = Math.max(
        insets.left - b.left,
        insets.top - b.top,
        b.right - (vw - insets.right),
        b.bottom - (vh - insets.bottom),
        0,
      );
      const name = `${e.tagName.toLowerCase()}.${String(e.className).trim().split(/\s+/).join('.')}[${e.textContent.trim().slice(0, 14)}]`;
      if (over > 0.5)
        outside.push({
          el: name,
          over: Math.round(over * 10) / 10,
          box: [b.left, b.top, b.right, b.bottom].map(Math.round),
        });
      if (e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1)
        clipped.push({ el: name, scrollWidth: e.scrollWidth, clientWidth: e.clientWidth });
    }
    outside.sort((a, b) => b.over - a.over);
    const skip = document.querySelector('.wp-skip');
    const sb = skip?.getBoundingClientRect();
    const mute = document.querySelector('.mute');
    return {
      n: els.length,
      outside,
      clipped,
      skip: sb && {
        h: sb.height,
        w: sb.width,
        hit: !!document
          .elementFromPoint(sb.left + sb.width / 2, sb.top + sb.height / 2)
          ?.closest('.wp-skip'),
        over: Math.max(
          insets.left - sb.left,
          insets.top - sb.top,
          sb.right - (vw - insets.right),
          sb.bottom - (vh - insets.bottom),
        ),
      },
      muteVisible: !!mute && rendered(mute),
      prize: document.querySelector('.wp-prize')?.textContent.trim().replace(/\s+/g, ' ') ?? null,
    };
  }, insets);
}

export function reportWords(ledger, scope, beat, d, insets) {
  const at = `[podium beat ${beat}]`;
  const safe = Object.values(insets).some((v) => v > 0) ? 'safe area' : 'viewport';
  ledger.check(
    d.n > 0 && d.outside.length === 0,
    scope,
    `podium text inside ${safe} ${at}`,
    d.outside.length
      ? `${d.outside.length}/${d.n} outside, worst ${JSON.stringify(d.outside[0])}`
      : `${d.n} text elements inside`,
  );
  ledger.check(
    d.clipped.length === 0,
    scope,
    `podium text unclipped ${at}`,
    d.clipped.length ? JSON.stringify(d.clipped.slice(0, 2)) : 'no clipped text',
  );
}
