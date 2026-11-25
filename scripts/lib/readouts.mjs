/* global document, innerWidth, innerHeight, getComputedStyle */
// Page-side measurements and reporting for the race readouts (.wr-*) and the podium (.wp-*).
import { readFileSync } from 'node:fs';

/** Summit distance in metres, read from the track config so the KOM/FINISH flip is tied to the real course. */
export const SUMMIT = Number(
  /summit:\s*(\d+)/.exec(readFileSync('src/track/config.ts', 'utf8'))?.[1] ?? NaN,
);

const round = (n, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

/** One in-page pass over the readouts: everything the report needs, as plain data. */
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

    // Every rendered readout element; the climb card's backdrop may bleed by design, so only its text counts.
    const all = [...root.querySelectorAll('*')]
      .filter((e) => !e.closest('.wr-card') || e.matches('.wr-card-big, .wr-card-sub'))
      .filter((e) => rendered(e) && visibleRect(e));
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
    const small = all
      .filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
      .map((e) => ({ el: describe(e), px: parseFloat(getComputedStyle(e).fontSize) }))
      .filter((x) => x.px < 11);

    // Top-level pieces, as boxes.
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
    const cardShown = !!q('.wr-card.wr-show');
    const wr = {
      strip: box(q('.wr-strip')),
      map: box(q('.wr-map')),
      list: box(q('.wr-list')),
      card: cardShown ? union([q('.wr-card-big'), q('.wr-card-sub')]) : null,
      tag: q('.wr-tag.wr-on') ? box(q('.wr-tag')) : null,
    };
    const other = {
      'hud-place': box(q('.hud-place')),
      'hud-legs': box(q('.hud-legs')),
      'hud-clock': box(q('.hud-clock')),
      mute: box(q('.mute')),
      action: box(q('.wa-action')),
      'chevron-left': box(q('.wa-zone-left .wa-chevron')),
      'chevron-right': box(q('.wa-zone-right .wa-chevron')),
    };
    const popups = [...document.querySelectorAll('.popup')].filter(rendered).map(rect);
    const area = (a, b) => {
      const w = Math.min(a.r, b.r) - Math.max(a.l, b.l);
      const h = Math.min(a.b, b.b) - Math.max(a.t, b.t);
      return w > 0 && h > 0 ? w * h : 0;
    };
    const clashes = [];
    const wrNames = Object.keys(wr).filter((k) => wr[k]);
    for (let i = 0; i < wrNames.length; i++) {
      for (let j = i + 1; j < wrNames.length; j++) {
        const a = area(wr[wrNames[i]], wr[wrNames[j]]);
        if (a > 4) clashes.push(`wr-${wrNames[i]}/wr-${wrNames[j]} ${Math.round(a)}px2`);
      }
      for (const [name, b] of Object.entries(other)) {
        const a = b ? area(wr[wrNames[i]], b) : 0;
        if (a > 4) clashes.push(`wr-${wrNames[i]}/${name} ${Math.round(a)}px2`);
      }
    }
    for (const p of popups) {
      for (const k of ['strip', 'tag']) {
        const a = wr[k] ? area(p, wr[k]) : 0;
        if (a > 4) clashes.push(`popup/wr-${k} ${Math.round(a)}px2`);
      }
    }

    // How much of the central region (middle 40% of the width, from 35% of the height down) each piece covers.
    const central = { l: vw * 0.3, r: vw * 0.7, t: vh * 0.35, b: vh };
    const centralArea = (central.r - central.l) * (central.b - central.t);
    const occlusion = {};
    for (const k of ['strip', 'map', 'list'])
      occlusion[k] = wr[k] ? area(wr[k], central) / centralArea : 0;

    const dots = document.querySelectorAll('.wr-dot').length;
    const youDots = document.querySelectorAll('.wr-dot.wr-you').length;
    const meRow = q('.wr-row.wr-me');
    return {
      missing: false,
      n: all.length,
      outside,
      clipped,
      small,
      clashes,
      occlusion,
      dots,
      youDots,
      moto: !!q('.wr-moto'),
      dist: q('.wr-dist')?.textContent.trim() ?? null,
      meRow: !!meRow && rendered(meRow),
      pieces: Object.keys(wr).filter((k) => wr[k]),
    };
  }, insets);
}

/** Turn one sample into ledger lines. `s` is the probe's metres along the course at sample time. */
export function reportReadouts(ledger, scope, label, d, { s, insets }) {
  const at = `[${label}]`;
  if (d.missing) return ledger.fail(scope, `readouts present ${at}`, 'no .wr-root in the page');
  const safe = Object.values(insets).some((v) => v > 0) ? 'safe area' : 'viewport';
  ledger.check(
    d.n > 0 && d.outside.length === 0,
    scope,
    `readouts inside ${safe} ${at}`,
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
      ? `clipped ${JSON.stringify(d.clipped.slice(0, 2))} small(<11px) ${JSON.stringify(d.small.slice(0, 2))}`
      : 'no clipped text, none under 11px',
  );
  const occ = Object.entries(d.occlusion);
  ledger.check(
    occ.every(([, f]) => f <= 0.05),
    scope,
    `centre region stays clear ${at}`,
    occ.map(([k, f]) => `${k} ${round(f * 100)}%`).join(', ') + ' (limit 5%)',
  );
  const flipped = Math.abs(s - SUMMIT) > 30 ? (s < SUMMIT ? 'KOM' : 'FINISH') : null;
  const distOk =
    !!d.dist &&
    /^(KOM|FINISH) \d+ m/.test(d.dist) &&
    (flipped === null || d.dist.startsWith(flipped));
  ledger.check(
    d.dots === 6 && d.youDots === 1 && d.moto && d.meRow && distOk,
    scope,
    `readout structure ${at}`,
    `dots=${d.dots} (6), you-dot=${d.youDots}, moto=${d.moto}, own row shown=${d.meRow}, dist ${JSON.stringify(d.dist)} at s=${round(s, 0)} m${flipped ? ` (expect ${flipped})` : ''}`,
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
