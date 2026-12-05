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
/** A desktop's ceiling, and a phone's (a phone is a screen under 500 points on its short side). */
const MAX_PIXELS = 2_100_000;
const PHONE_PIXELS = 750_000;

/** The high picture's size for a canvas `cssWidth` by `cssHeight` points on a screen of `dpr` pixels a point. */
export function pictureSize(
  cssWidth: number,
  cssHeight: number,
  dpr: number,
): { width: number; height: number } {
  const aspect = cssWidth / cssHeight;
  const budget = Math.min(cssWidth, cssHeight) < 500 ? PHONE_PIXELS : MAX_PIXELS;
  let height = Math.min(MAX_LINES, cssHeight * dpr, (cssWidth * dpr) / aspect);
  if (height * height * aspect > budget) height = Math.sqrt(budget / aspect);
  height = Math.floor(height);
  return { width: Math.floor(height * aspect), height };
}
