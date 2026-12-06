/**
 * The picture (`?picture=a|b|c|d`, any build): the same game drawn four ways, to judge
 * how much of "rough edges" is the low, hard-pixel picture and how much is the models. Each step
 * changes one thing: (a) the old default, (b) the same pixels scaled smoothly, (c) the screen's own pixels,
 * (d) those with the browser's edge smoothing. Edge smoothing is fixed when the page starts, so
 * changing picture means a reload.
 */
export interface Picture {
  readonly id: 'a' | 'b' | 'c' | 'd';
  /** Draw at the screen's own pixels (capped), not the low retro line count. */
  readonly high: boolean;
  /** Scale the drawn picture to the screen smoothly, not as hard blocks. */
  readonly smooth: boolean;
  /** Ask the browser to smooth edges as it draws. */
  readonly aa: boolean;
}

export const PICTURES: readonly Picture[] = [
  { id: 'a', high: false, smooth: false, aa: false },
  { id: 'b', high: false, smooth: true, aa: false },
  { id: 'c', high: true, smooth: true, aa: false },
  { id: 'd', high: true, smooth: true, aa: true },
];

/** The picture when none is asked for: the screen's own pixels with smoothed edges, on every device. */
export const DEFAULT_PICTURE: Picture = PICTURES[3]!;

/** `?picture=a|b|c|d` wins; anything else (or nothing) is the default picture (d). */
export function parsePicture(params: URLSearchParams): Picture {
  const asked = (params.get('picture') ?? '').toLowerCase();
  return PICTURES.find((p) => p.id === asked) ?? DEFAULT_PICTURE;
}

const MAX_LINES = 1080;
/** A desktop's ceiling. */
const MAX_PIXELS = 2_100_000;
/** A phone's ceiling unless asked (a phone is a screen under 500 points on its short side). */
export const PHONE_PIXELS = 1_500_000;
const MIN_PHONE_PIXELS = 375_000;

/** `?pixels=750` (any build): the phone's ceiling in thousands of pixels, to compare levels on a real phone. */
export function parsePhonePixels(params: URLSearchParams): number {
  const asked = Number.parseInt(params.get('pixels') ?? '', 10);
  if (!Number.isFinite(asked)) return PHONE_PIXELS;
  return Math.min(MAX_PIXELS, Math.max(MIN_PHONE_PIXELS, asked * 1000));
}

/**
 * The high picture's size for a canvas `cssWidth` by `cssHeight` points on a screen of `dpr` pixels a point.
 * The short side never passes 1080 lines, so a phone held upright is as sharp as one on its side.
 */
export function pictureSize(
  cssWidth: number,
  cssHeight: number,
  dpr: number,
  phonePixels: number = PHONE_PIXELS,
): { width: number; height: number } {
  const aspect = cssWidth / cssHeight;
  const budget = Math.min(cssWidth, cssHeight) < 500 ? phonePixels : MAX_PIXELS;
  const lines = aspect < 1 ? MAX_LINES / aspect : MAX_LINES;
  let height = Math.min(lines, cssHeight * dpr);
  if (height * height * aspect > budget) height = Math.sqrt(budget / aspect);
  height = Math.floor(height);
  return { width: Math.floor(height * aspect), height };
}
