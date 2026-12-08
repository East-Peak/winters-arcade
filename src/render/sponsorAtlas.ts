import {
  CanvasTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  SRGBColorSpace,
  type Texture,
} from 'three';
import type { Roster } from '../track/courses/sponsors';
import { cssColor, PALETTE } from './palette';

/*
 * Every sponsor board on the course, in one small canvas: a stack of lettered strips, each one a
 * board's face, plus two tiny solid swatches for posts and the backs of boards. The layout is
 * pure (it says which row is where, and what it reads); one canvas is drawn from it and every
 * board of the lap samples that one texture, so all the lettering is one texture and one draw.
 */

/** Rows of the atlas. A sponsor row is `sponsor0`, `sponsor1`... in the order of the roster. */
export type RowKey =
  | 'presenter'
  | 'band'
  | 'street'
  | 'post'
  | 'back'
  | 'byPresenter'
  | `sponsor${number}`
  | `by${number}`
  | `partner${number}`;

export interface AtlasRow {
  readonly key: RowKey;
  /** What the strip reads ('' for a swatch). */
  readonly text: string;
  /** Left and top edge, width and height in pixels. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly bg: number;
  readonly fg: number;
  /** The lettering's size (the font's em) as a share of the row's height. */
  readonly size: number;
}

export interface AtlasLayout {
  readonly width: number;
  readonly height: number;
  readonly rows: readonly AtlasRow[];
}

export const ATLAS_WIDTH = 1024;
/** A board face is eight times wider than it is tall (a partner's strip too, at half the width); a street banner, the gantry's band or a "presented by" strip sixteen. */
export const FACE_ASPECT = 8;
export const BANNER_ASPECT = 16;
/** The gantry's white band is a long, thin strip: twenty to one, so its lettering can fill it. */
export const BAND_ASPECT = 20;
const HALF = ATLAS_WIDTH / 2;

const SPONSOR_COLORS = [PALETTE.tentBlue, PALETTE.bannerPrime, PALETTE.tentRed] as const;

const PRESENTED_BY = 'PRESENTED BY';

/** The rows for a roster: full-width strips top to bottom, the partners two to a line at the foot (half the width, half the height). */
export function atlasLayout(roster: Roster): AtlasLayout {
  const face = ATLAS_WIDTH / FACE_ASPECT;
  const banner = ATLAS_WIDTH / BANNER_ASPECT;
  const band = Math.round(ATLAS_WIDTH / BAND_ASPECT);
  const presenter = roster.presenter.toUpperCase();
  const sponsorColor = (i: number): number => SPONSOR_COLORS[i % SPONSOR_COLORS.length] as number;
  type Spec = Omit<AtlasRow, 'x' | 'y' | 'width'> & { half?: boolean };
  const specs: Spec[] = [
    {
      key: 'presenter',
      text: presenter,
      height: face,
      bg: PALETTE.bannerFinish,
      fg: PALETTE.yellowLine,
      size: 0.6,
    },
    ...roster.sponsors.map((name, i): Spec => ({
      key: `sponsor${i}`,
      text: name,
      height: face,
      bg: sponsorColor(i),
      fg: PALETTE.tentWhite,
      size: 0.6,
    })),
    // The gantry's band: the lettering is as tall as the band is.
    {
      key: 'band',
      text: presenter,
      height: band,
      bg: PALETTE.tentWhite,
      fg: PALETTE.tentRed,
      size: 1.05,
    },
    // The street banner: a long cloth with the name in the middle of it, not filling it.
    {
      key: 'street',
      text: presenter,
      height: banner,
      bg: PALETTE.bannerFinish,
      fg: PALETTE.yellowLine,
      size: 0.5,
    },
    {
      key: 'byPresenter',
      text: `${PRESENTED_BY} ${presenter}`,
      height: banner,
      bg: PALETTE.bannerFinish,
      fg: PALETTE.yellowLine,
      size: 0.6,
    },
    ...roster.sponsors.map((name, i): Spec => ({
      // Just the sponsor's name, at about three fifths of the height of the big word over it.
      key: `by${i}`,
      text: name,
      height: banner,
      bg: sponsorColor(i),
      fg: PALETTE.tentWhite,
      size: 1,
    })),
    ...roster.partners.map((name, i): Spec => ({
      key: `partner${i}`,
      text: name,
      height: face / 2,
      bg: PALETTE.tentWhite,
      fg: PALETTE.bannerFinish,
      size: 0.6,
      half: true,
    })),
    { key: 'post', text: '', height: 16, bg: PALETTE.post, fg: PALETTE.post, size: 0 },
    {
      key: 'back',
      text: '',
      height: 16,
      bg: PALETTE.bannerFinish,
      fg: PALETTE.bannerFinish,
      size: 0,
    },
  ];
  const rows: AtlasRow[] = [];
  let y = 0;
  // A half row waits for a partner to share its line: where that line is, how tall, and whether one is open.
  let open = false;
  let lineHeight = 0;
  for (const { half, ...rest } of specs) {
    if (half) {
      rows.push({ ...rest, x: open ? HALF : 0, y, width: HALF });
      lineHeight = rest.height;
      if (open) y += lineHeight;
      open = !open;
      continue;
    }
    if (open) {
      y += lineHeight;
      open = false;
    }
    rows.push({ ...rest, x: 0, y, width: ATLAS_WIDTH });
    y += rest.height;
  }
  if (open) y += lineHeight;
  return { width: ATLAS_WIDTH, height: y, rows };
}

/** The texture rectangle of a row (u and v from the bottom left, as the texture sees it), a half pixel in from every edge. */
export function rowUv(
  layout: AtlasLayout,
  key: RowKey,
): { u0: number; v0: number; u1: number; v1: number } {
  const row = layout.rows.find((r) => r.key === key);
  if (!row) throw new RangeError(`no atlas row "${key}"`);
  const { width: w, height: h } = layout;
  return {
    u0: (row.x + 0.5) / w,
    u1: (row.x + row.width - 0.5) / w,
    v0: 1 - (row.y + row.height - 0.5) / h,
    v1: 1 - (row.y + 0.5) / h,
  };
}

/** Draws the layout to a canvas context: each strip a board face, its text fitted, a thin rule inside its edge. */
export function drawAtlas(ctx: CanvasRenderingContext2D, layout: AtlasLayout, font: string): void {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const row of layout.rows) {
    ctx.fillStyle = cssColor(row.bg);
    ctx.fillRect(row.x, row.y, row.width, row.height);
    if (row.text === '') continue;
    const rule = Math.max(2, row.height * 0.035);
    ctx.strokeStyle = cssColor(row.fg);
    ctx.lineWidth = rule;
    ctx.strokeRect(
      row.x + rule * 1.8,
      row.y + rule * 1.8,
      row.width - rule * 3.6,
      row.height - rule * 3.6,
    );
    let size = row.height * row.size;
    ctx.font = `${size}px ${font}`;
    const fit = (row.width * 0.88) / Math.max(1, ctx.measureText(row.text).width);
    if (fit < 1) {
      size *= fit;
      ctx.font = `${size}px ${font}`;
    }
    ctx.fillStyle = cssColor(row.fg);
    ctx.fillText(row.text, row.x + row.width / 2, row.y + row.height / 2 + size * 0.04);
  }
}

/** The atlas as one texture. */
export function atlasTexture(layout: AtlasLayout, font: string): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = layout.width;
  canvas.height = layout.height;
  const ctx = canvas.getContext('2d');
  if (ctx) drawAtlas(ctx, layout, font);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.anisotropy = 4;
  return texture;
}
