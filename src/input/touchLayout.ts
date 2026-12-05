/**
 * Where the thumb controls are on a phone, as one pure function of the stage's size and its safe
 * areas. Drawing and hit-testing both use it, so what is drawn is exactly what answers a touch.
 * All lengths are CSS px in the stage's coordinates. The rectangles are the truth: the rings drawn
 * inside them are decoration, and everything outside them (the gaps included) is dead.
 */

export interface Rect {
  readonly l: number;
  readonly t: number;
  readonly r: number;
  readonly b: number;
}
export interface Insets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}
export type Hand = 'right' | 'left';
export type Region = 'steer' | 'push' | 'ease' | 'action';

export interface TouchLayout {
  readonly landscape: boolean;
  /** The control-safe rectangle every region sits in. */
  readonly safe: Rect;
  readonly steer: Rect;
  readonly push: Rect;
  readonly ease: Rect;
  readonly action: Rect;
  /**
   * The room the start instruction has: off every region, and in portrait above the rider too.
   * Portrait hangs it from the top of this; landscape stands it on the bottom, beside the road.
   */
  readonly hint: Rect;
  /** Diameters of the drawn PUSH and BOOST rings, 8 px clear of their regions' edges. */
  readonly rings: { readonly push: number; readonly action: number };
}

/** The steering start begins this far in from the outer edge, so a full drag outward always fits. */
export const STEER_INSET = 40;
/** The dead gap between stacked effort regions. */
export const GAP = 12;

/** The tallest the start instruction gets: four lines of it, with its padding and border. */
export const HINT_ROOM = 96;
/**
 * What the phone HUD takes in portrait (style.css, readouts.css): the top bar ends 112 px under the
 * safe top, then a 24 px row for the tactics chip, 72 px of banners and a 50 px climb card; the race
 * rail is 76 px wide down the right edge, whichever hand steers.
 */
const HUD = { bar: 112, banners: 24 + 72 + 50, rail: 76 };
/** The top of the player's helmet is never higher than this share of a portrait screen (camera.ts). */
const RIDER_TOP = 0.6;

const clamp = (lo: number, v: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const ring = (R: Rect, most: number): number => Math.min(most, R.r - R.l - 16, R.b - R.t - 16);

/**
 * `hand: 'left'` mirrors the regions across the safe rectangle (steering on the right, effort on
 * the left); it changes where things are, never what dragging left or right means.
 */
export function touchLayout(
  width: number,
  height: number,
  insets: Insets,
  hand: Hand = 'right',
): TouchLayout {
  const safe = {
    l: Math.max(16, insets.left + 8),
    t: Math.max(10, insets.top),
    r: width - Math.max(16, insets.right + 8),
    b: height - Math.max(16, insets.bottom + 12),
  };
  const { l, t, r, b } = safe;
  const W = r - l;
  const H = b - t;
  const landscape = width > height;
  let steer: Rect;
  let push: Rect;
  let ease: Rect;
  let action: Rect;
  if (!landscape) {
    steer = { l: l + STEER_INSET, r: l + 0.46 * W, t: t + 0.7 * H, b };
    const col = { l: l + 0.6 * W, r };
    const e = clamp(48, 0.08 * H, 56);
    const p = clamp(88, 0.14 * H, 112);
    const a = clamp(80, 0.12 * H, 92);
    ease = { ...col, t: b - e, b };
    push = { ...col, t: b - e - GAP - p, b: b - e - GAP };
    action = { ...col, t: b - e - 2 * GAP - p - a, b: b - e - 2 * GAP - p };
  } else {
    steer = { l: l + STEER_INSET, r: l + 0.34 * W, t: t + 0.56 * H, b };
    const col = { l: l + 0.84 * W, r };
    const p = clamp(72, 0.3 * H, 96);
    const a = clamp(64, 0.27 * H, 80);
    push = { ...col, t: b - p, b };
    action = { ...col, t: b - p - GAP - a, b: b - p - GAP };
    ease = { l: l + 0.7 * W, r: l + 0.84 * W - GAP, t: b - 56, b };
  }
  const flip = (R: Rect): Rect =>
    hand === 'left' ? { l: l + r - R.r, r: l + r - R.l, t: R.t, b: R.b } : R;
  let hint: Rect;
  if (!landscape) {
    // Under the banners and the card where the screen is tall enough for that; always above BOOST
    // and above the rider, who is on the start line while this is up.
    const top = Math.max(
      t + HUD.bar,
      Math.min(t + HUD.bar + HUD.banners, Math.min(action.t, RIDER_TOP * height) - GAP - HINT_ROOM),
    );
    const right = width - Math.max(10, insets.right) - HUD.rail - 6;
    hint = { l, r: Math.max(l + 120, right), t: top, b: top + HINT_ROOM };
  } else {
    // Beside the road, over the steering thumb: the third of the width on the steering side, from
    // the top bar's own end (style.css), standing 12 px above the steering region and no taller
    // than the gap under the top bar (one 52 px row).
    const foot = steer.t - GAP;
    const top = Math.max(t + 52, foot - HINT_ROOM);
    hint =
      hand === 'left'
        ? { l: (2 * width) / 3, r: width - Math.max(16, insets.right), t: top, b: foot }
        : { l: Math.max(12, insets.left), r: width / 3, t: top, b: foot };
  }
  return {
    landscape,
    safe,
    steer: flip(steer),
    push: flip(push),
    ease: flip(ease),
    action: flip(action),
    hint,
    rings: { push: ring(push, 96), action: ring(action, 80) },
  };
}

const REGIONS: readonly Region[] = ['steer', 'push', 'ease', 'action'];

/** The region a touch at (x, y) starts in, or null: left and top edges belong to a region, right and bottom do not. */
export function regionAt(layout: TouchLayout, x: number, y: number): Region | null {
  for (const k of REGIONS) {
    const R = layout[k];
    if (x >= R.l && x < R.r && y >= R.t && y < R.b) return k;
  }
  return null;
}
