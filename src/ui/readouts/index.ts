/**
 * The race-reading graphics: the race ladder down the right edge, the course strip across the
 * top, a corner minimap and the climb card.
 *
 * Trade-off: the spec's "a rider list with gaps and effort icons" is not built. The owner
 * asked for the dots view instead, and the ladder carries who is where, how far, and how hard
 * each rider is going on every layout.
 */
import type { RingShape } from '../../courseRing/courseRing';
import type { Readout } from '../../game/readout';
import type { Situation } from '../../game/situation';
import { Track } from '../../track/types';
import { el } from '../dom';
import { createRefStatus, type RefStatus } from './refStatus';
import { createCard } from './card';
import type { LoopPoint } from './course';
import { createMinimap } from './minimap';
import type { PrimeCall, StripMark } from './marks';
import { createRadar, type Tactic } from './radar';
import { createRoad } from './road';
import './readouts.css';

export interface ReadoutsOptions {
  /** Game track: samples have s and y (elevation); its course says where the feed zones, KOMs and finish are. */
  track: Track;
  /** The real course loop for the minimap (course-profile.json points). */
  loop: readonly LoopPoint[];
  /** Shape of the supplied real outline; independent of the playable slice. Default: loop. */
  outlineShape?: RingShape;
  /** CSS colours by kit index (rider index); index 0 is the player. */
  kits: readonly string[];
  /** CSS trim colours (shorts or helmet) by kit index, drawn under the jersey color on each dot; none if absent. */
  trims?: readonly string[];
}

/** Everything the graphics read in one animation frame. */
export interface Frame {
  readonly refStatus?: RefStatus;
  /** The race clock, seconds: the course strip carries it. */
  readonly time: number;
  readonly readout: Readout;
  readonly situation: Situation;
  /**
   * The pads and primes the strip and the minimap draw. They are the list, not the course: a
   * prime that is not in it is not drawn, so a surprise prime joins it at its bell.
   */
  readonly marks?: readonly StripMark[];
  /** The prime the strip is counting down to, once the bell has rung for it. */
  readonly primeCall?: PrimeCall | null;
  /** The boosts the player carries: the strip warns of a pad only to a rider who has one. */
  readonly boosts?: number;
  /** What the field is doing about a live move (B4); null or absent when there is none. */
  readonly tactic?: Tactic | null;
}

export interface Readouts {
  /** One absolutely-positioned, pointer-events:none layer; append it to the stage. */
  readonly root: HTMLElement;
  /** Every animation frame. */
  update(frame: Frame): void;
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
  const { track, loop, kits, trims } = options;
  const ref = createRefStatus();
  const radar = createRadar(kits, trims, track.course.tactics === true);
  const road = createRoad(track);
  const map = createMinimap(track, loop, options.outlineShape);
  const card = createCard(track.course.labels.card);

  const root = el('div', 'wr-root', radar.root, road.root, map.root, card.root, ref.root);
  for (const part of [radar.root, road.root, map.root, card.root])
    part.setAttribute('aria-hidden', 'true');

  return {
    root,
    update({ readout, situation, time, marks, primeCall, boosts, tactic, refStatus }) {
      ref.update(refStatus);
      radar.update(situation, readout.riders, time, tactic, !!refStatus);
      road.update(readout, time, { marks, primeCall, boosts });
      map.update(readout, marks);
    },
    showClimbCard: card.show,
    pause: card.pause,
    resume: card.resume,
    setVisible(visible) {
      root.hidden = !visible;
    },
    dispose() {
      radar.dispose();
      ref.dispose();
    },
    reset() {
      ref.update(undefined);
      card.hide();
      radar.reset();
      road.reset();
    },
  };
}
