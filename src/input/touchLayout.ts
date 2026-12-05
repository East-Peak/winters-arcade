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
  /** Diameters of the drawn PUSH and BOOST rings, 8 px clear of their regions' edges. */
  readonly rings: { readonly push: number; readonly action: number };
}

/** The steering start begins this far in from the outer edge, so a full drag outward always fits. */
export const STEER_INSET = 40;
/** The dead gap between stacked effort regions. */
export const GAP = 12;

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
  return {
    landscape,
    safe,
    steer: flip(steer),
    push: flip(push),
    ease: flip(ease),
    action: flip(action),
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
