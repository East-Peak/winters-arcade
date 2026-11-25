/** Rider list: one row per kit, reordered with CSS `order`, never rebuilt. */
import type { Readout } from '../../game/readout';
import { el } from '../dom';
import {
  colorSetter,
  attrSetter,
  flagSetter,
  hiddenSetter,
  keyedText,
  orderSetter,
  textSetter,
} from './cache';
import { effortKey, formatRiderGap, gapKey } from './format';
import { effortIcons } from './icons';

export interface RiderList {
  readonly root: HTMLElement;
  update(readout: Readout): void;
  reset(): void;
}

function createRow(colour: string) {
  const place = el('b', 'wr-place');
  const swatch = el('i', 'wr-swatch');
  const name = el('span', 'wr-name');
  const gap = el('em', 'wr-rgap');
  const root = el(
    'li',
    'wr-row',
    place,
    swatch,
    name,
    gap,
    el('span', 'wr-effort', ...effortIcons()),
  );
  colorSetter(swatch)(colour);
  return {
    root,
    order: orderSetter(root),
    place: keyedText(place, (n: number) => n, String),
    name: textSetter(name),
    // The player's own cell says YOU (the compact layout hides names, so it is needed there).
    gap: keyedText(
      gap,
      (g: number | 'you') => (g === 'you' ? Number.POSITIVE_INFINITY : gapKey(g)),
      (g) => (g === 'you' ? 'YOU' : formatRiderGap(g)),
    ),
    effort: attrSetter(root, 'data-effort'),
    windUp: flagSetter(root, 'wr-windup'),
    me: flagSetter(root, 'wr-me'),
    near: flagSetter(root, 'wr-near'),
    hidden: hiddenSetter(root),
  };
}

export function createList(kits: readonly string[]): RiderList {
  const rows = kits.map(createRow);
  const root = el('ol', 'wr-list', ...rows.map((row) => row.root));
  const seen = new Uint8Array(rows.length);

  return {
    root,
    update(readout) {
      // The short list (touch landscape) keeps the rider ahead, the player and the rider behind.
      let mine = -1;
      for (const rider of readout.riders) if (rider.isPlayer) mine = rider.place;

      seen.fill(0);
      for (const rider of readout.riders) {
        const row = rows[rider.kit];
        if (!row) continue;
        seen[rider.kit] = 1;
        row.hidden(false);
        row.order(rider.place);
        row.place(rider.place);
        row.name(rider.isPlayer ? 'YOU' : rider.name);
        row.gap(rider.isPlayer ? 'you' : rider.gap);
        row.effort(effortKey(rider.effort, rider.windUp));
        row.windUp(rider.windUp);
        row.me(rider.isPlayer);
        row.near(mine > 0 && Math.abs(rider.place - mine) <= 1);
      }
      rows.forEach((row, kit) => {
        if (!seen[kit]) row.hidden(true);
      });
    },
    reset() {
      for (const row of rows) row.windUp(false);
    },
  };
}
