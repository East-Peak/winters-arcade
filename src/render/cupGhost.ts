import type { CupView } from './view';

/**
 * How a cup on the road is drawn. It is never hidden: where the cups are matters to the player.
 * - Solid: the cup, bobbing and turning over its lit ring. Ride through it.
 * - Ghost (the cup rule keeps it from the player): the whole cup still there, clearly see-through
 *   and holding still. There, but not for you; the riders behind visibly take it.
 * - Coming back (somebody took it): an empty outline over a ring that grows until the cup returns.
 *   Not there yet for anyone.
 * The three differ in shape and movement, not in color. Every change is eased, never popped.
 * Pure numbers: the scene applies them to the cups' own meshes.
 */

/** Solid to ghost or back, and a returned cup filling in, take this long. */
export const GHOST_EASE_SECONDS = 0.2;
/** How much of a ghost cup is left to see. */
const GHOST_OPACITY = 0.33;
/** The gold ring on the tarmac under a solid cup, and the share of it left under a ghost. */
const RING_OPACITY = 0.55;
const GHOST_RING = 0.25;
/** The outline of a cup that is away, and how small its ring starts. */
const OUTLINE_OPACITY = 0.6;
const RING_START = 0.15;
/** A cup just back starts from this much of its opacity, so the outline hands over without a gap. */
const BACK_START = 0.2;

export interface CupLook {
  /** The cup's own opacity: 1 is solid. */
  readonly opacity: number;
  /** Drawn as the outline of its body alone: the cup is away. */
  readonly outline: boolean;
  /** 1: the cup bobs and turns as a thing to ride through; 0: it holds still. */
  readonly motion: number;
  /** The ring on the tarmac under it: its opacity, and its size as a share of the full ring. */
  readonly ring: number;
  readonly ringScale: number;
}

/** The blend (0 solid, 1 ghost) one frame of `dt` seconds on, moving toward what the rule says now. */
export function easeGhost(blend: number, ghost: boolean, dt: number): number {
  if (!(dt > 0)) return blend;
  const step = dt / GHOST_EASE_SECONDS;
  return ghost ? Math.min(1, blend + step) : Math.max(0, blend - step);
}

/** What a cup looks like: its state, and the scene's eased blend between solid (0) and ghost (1). */
export function cupLook(cup: CupView, ghost: number): CupLook {
  if (cup.kind === 'respawning') {
    return {
      opacity: OUTLINE_OPACITY,
      outline: true,
      motion: 0,
      ring: RING_OPACITY,
      ringScale: RING_START + (1 - RING_START) * cup.progress,
    };
  }
  const arrived = Math.min(1, Math.max(0, cup.back / GHOST_EASE_SECONDS));
  return {
    opacity: (1 - (1 - GHOST_OPACITY) * ghost) * (BACK_START + (1 - BACK_START) * arrived),
    outline: false,
    motion: 1 - ghost,
    ring: RING_OPACITY * (1 - (1 - GHOST_RING) * ghost),
    ringScale: 1,
  };
}
