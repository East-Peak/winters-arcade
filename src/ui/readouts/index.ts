import type { Readout } from '../../game/readout';
import type { Track } from '../../track';
import { el } from '../dom';
import { createCard } from './card';
import type { LoopPoint } from './course';
import { holdOffFront, type HeldOffFront } from './offFront';
import { createList } from './list';
import { createMinimap } from './minimap';
import { createStrip } from './strip';
import { createTag } from './tag';
import './readouts.css';

export interface ReadoutsOptions {
  /** Game track: samples have s (0…2000) and y (elevation); landmarks feedHandUp, summit, finish. */
  track: Track;
  /** The real course loop for the minimap (course-profile.json points). */
  loop: readonly LoopPoint[];
  /** The part of the loop this slice covers, in real metres. */
  sliceRealMetres: readonly [number, number];
  /** CSS colours by kit index (rider index); index 0 is the player. */
  kits: readonly string[];
}

export interface Readouts {
  /** One absolutely-positioned, pointer-events:none layer; append it to the stage. */
  readonly root: HTMLElement;
  /** Every animation frame. `nowMs` is for tests; it defaults to `performance.now()`. */
  update(readout: Readout, nowMs?: number): void;
  /** Slide the climb card in for about three seconds. */
  showClimbCard(): void;
  setVisible(visible: boolean): void;
  /** New race: clear the climb card, the tag and any transient state. */
  reset(): void;
}

const NO_TAG: HeldOffFront = { shown: null, absentSince: null };

export function createReadouts(options: ReadoutsOptions): Readouts {
  const { track, loop, sliceRealMetres, kits } = options;
  const strip = createStrip(track, kits);
  const map = createMinimap(track, loop, sliceRealMetres);
  const list = createList(kits);
  const tag = createTag();
  const card = createCard();

  const root = el('div', 'wr-root', strip.root, map.root, list.root, card.root, tag.root);
  root.setAttribute('aria-hidden', 'true');

  let held = NO_TAG;
  return {
    root,
    update(readout, nowMs = performance.now()) {
      strip.update(readout);
      map.update(readout);
      list.update(readout);
      held = holdOffFront(held, readout.offFront, nowMs);
      const away = held.shown;
      let isPlayer = false;
      if (away) for (const r of readout.riders) if (r.isPlayer && r.id === away.id) isPlayer = true;
      tag.update(away, isPlayer, kits);
    },
    showClimbCard: card.show,
    setVisible(visible) {
      root.hidden = !visible;
    },
    reset() {
      card.hide();
      held = NO_TAG;
      tag.update(null, false, kits);
      strip.reset();
      list.reset();
    },
  };
}
