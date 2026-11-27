/**
 * The race-reading graphics: a vertical bunch radar down the right edge, the road ahead under
 * the HUD row, a corner minimap and the climb card.
 *
 * Trade-off: the spec's "a rider list with gaps and effort icons" is not built. The owner
 * asked for the dots view instead, and the radar carries who is where, how far, and how hard
 * each rider is going on every layout.
 */
import type { Readout } from '../../game/readout';
import type { PlayerGaps, Situation } from '../../game/situation';
import { Track } from '../../track/types';
import { el } from '../dom';
import { createCard } from './card';
import type { LoopPoint } from './course';
import { createMinimap } from './minimap';
import { createRadar } from './radar';
import { createRoad } from './road';
import './readouts.css';

export interface ReadoutsOptions {
  /** Game track: samples have s (0…2000) and y (elevation); its course says where the feed zones, KOMs and finish are. */
  track: Track;
  /** The real course loop for the minimap (course-profile.json points). */
  loop: readonly LoopPoint[];
  /** The part of the loop this slice covers, in real metres. */
  sliceRealMetres: readonly [number, number];
  /** CSS colours by kit index (rider index); index 0 is the player. */
  kits: readonly string[];
}

/** Everything the graphics read in one animation frame. */
export interface Frame {
  /** The race clock, seconds: the course strip carries it. */
  readonly time: number;
  readonly readout: Readout;
  readonly situation: Situation;
  /** The radar's gap chips measured from the player; without it, the group edges' gaps. */
  readonly you?: PlayerGaps;
}

export interface Readouts {
  /** One absolutely-positioned, pointer-events:none layer; append it to the stage. */
  readonly root: HTMLElement;
  /** Every animation frame. `nowMs` is for tests; it defaults to `performance.now()`. */
  update(frame: Frame, nowMs?: number): void;
  /** Slide the climb card in for about three seconds. */
  showClimbCard(): void;
  /** The pause menu is up: the climb card's hold stops running down. */
  pause(): void;
  resume(): void;
  setVisible(visible: boolean): void;
  /** Stops the radar watching its lane. Optional: the layer is meant to live as long as the page. */
  dispose(): void;
  /** New race: clear the climb card, the tag and any transient state. */
  reset(): void;
}

export function createReadouts(options: ReadoutsOptions): Readouts {
  const { track, loop, sliceRealMetres, kits } = options;
  const radar = createRadar(kits);
  const road = createRoad(track);
  const map = createMinimap(track, loop, sliceRealMetres);
  const card = createCard();

  const root = el('div', 'wr-root', radar.root, road.root, map.root, card.root);
  root.setAttribute('aria-hidden', 'true');

  return {
    root,
    update({ readout, situation, you, time }, nowMs = performance.now()) {
      radar.update(situation, readout.riders, nowMs, you);
      road.update(readout, time);
      map.update(readout);
    },
    showClimbCard: card.show,
    pause: card.pause,
    resume: card.resume,
    setVisible(visible) {
      root.hidden = !visible;
    },
    dispose: radar.dispose,
    reset() {
      card.hide();
      radar.reset();
      road.reset();
    },
  };
}
