import {
  CanvasTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  SRGBColorSpace,
  type Texture,
} from 'three';
import type { Roster } from '../track/courses/sponsors';
import { COURSE_RECTS } from './courseAtlas.generated';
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
  | 'gantry'
  | 'presenterBar'
  | 'post'
  | 'back'
  | 'byPresenter'
  | `sponsor${number}`
  | `sponsorTile${number}`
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
  /**
   * The club's look, when the roster has one: a `presenter` row has the club's mark and its name on the deep ground, a
   * `tile` row a cream tile with a partner's logo (or its name, lettered, when it has none) in a deep frame. Absent: plain.
   */
  readonly style?: 'presenter' | 'tile';
  /** A line before the name, in the lemon accent ("PRESENTED BY"). */
  readonly lead?: string;
  /** The name of this row's logo in the course atlas artwork; none, and the tile is lettered. */
  readonly logo?: string;
}

/** The club's colors as the atlas draws with them, from the roster's palette. */
export interface AtlasPalette {
  readonly deep: number;
  readonly forest: number;
  readonly green: number;
  readonly cream: number;
  readonly pink: number;
  readonly lemon: number;
}

export interface AtlasLayout {
  readonly width: number;
  readonly height: number;
  readonly rows: readonly AtlasRow[];
  /** The club's colors, when the roster has them. */
  readonly palette?: AtlasPalette;
  /** The club's mark, a name of the artwork. */
  readonly mark?: string;
}

export const ATLAS_WIDTH = 1024;
/** A board face is eight times wider than it is tall (a partner's strip too, at half the width) (the gantry's board too); a "presented by" strip sixteen. A partner's tile, in the club's look, is four. */
export const FACE_ASPECT = 8;
export const BANNER_ASPECT = 16;
/** A logo's tile is four wide to one high, whatever the board it stands on. */
export const TILE_ASPECT = 4;
const HALF = ATLAS_WIDTH / 2;
/** The height of a half-width tile strip: four to one. */
const TILE_HEIGHT = HALF / TILE_ASPECT;

const SPONSOR_COLORS = [PALETTE.tentBlue, PALETTE.bannerPrime, PALETTE.tentRed] as const;

const PRESENTED_BY = 'PRESENTED BY';

const hex = (css: string): number => parseInt(css.replace('#', ''), 16);

/** The aspect of a partner's strip: a tile in the club's look, a half-width strip eight to one in the plain one. */
export const partnerAspect = (roster: Roster): number => (roster.brand ? TILE_ASPECT : FACE_ASPECT);

type Spec = Omit<AtlasRow, 'x' | 'y' | 'width'> & { half?: boolean };

/** The rows for a roster: full-width strips top to bottom, the partners two to a line at the foot. */
export function atlasLayout(roster: Roster): AtlasLayout {
  const face = ATLAS_WIDTH / FACE_ASPECT;
  const banner = ATLAS_WIDTH / BANNER_ASPECT;
  const presenter = roster.presenter.toUpperCase();
  const club = roster.brand?.palette;
  const palette: AtlasPalette | undefined = club && {
    deep: hex(club.deep),
    forest: hex(club.forest),
    green: hex(club.green),
    cream: hex(club.cream),
    pink: hex(club.pink),
    lemon: hex(club.lemon),
  };
  const sponsorColor = (i: number): number => SPONSOR_COLORS[i % SPONSOR_COLORS.length] as number;
  const logoOf = (name: string): { logo?: string } => {
    const logo = roster.logos?.[name];
    return logo ? { logo } : {};
  };
  /** A strip of the club's look: the deep ground, the lettering in cream. */
  const presenterRow = (
    key: AtlasRow['key'],
    height: number,
    size: number,
    extra: Partial<Spec>,
  ): Spec => ({
    key,
    text: presenter,
    height,
    bg: palette!.deep,
    fg: palette!.cream,
    size,
    style: 'presenter',
    ...extra,
  });
  /** A tile strip: a name's logo on cream in a deep frame. */
  const tile = (
    key: AtlasRow['key'],
    name: string,
    height: number,
    extra: Partial<Spec>,
  ): Spec => ({
    key,
    text: name,
    height,
    bg: palette!.deep,
    fg: palette!.deep,
    size: 0.5,
    style: 'tile',
    ...logoOf(name),
    ...extra,
  });
  const specs: Spec[] = [
    palette
      ? presenterRow('presenter', face, 0.55, {})
      : {
          key: 'presenter',
          text: presenter,
          height: face,
          bg: PALETTE.bannerFinish,
          fg: PALETTE.yellowLine,
          size: 0.6,
        },
    ...roster.sponsors.map((name, i): Spec =>
      palette
        ? tile(`sponsor${i}`, name, face, {})
        : {
            key: `sponsor${i}`,
            text: name,
            height: face,
            bg: sponsorColor(i),
            fg: PALETTE.tentWhite,
            size: 0.6,
          },
    ),
    // The gantry's board: the name large on dark, readable from the grid.
    palette
      ? presenterRow('gantry', face, 0.62, {})
      : {
          key: 'gantry',
          text: presenter,
          height: face,
          bg: PALETTE.bannerFinish,
          fg: PALETTE.yellowLine,
          size: 0.8,
        },
    // The thin strip over a roadside board's tile (the club's look only).
    ...(palette ? [presenterRow('presenterBar', banner, 0.62, {})] : []),
    palette
      ? presenterRow('byPresenter', banner, 0.62, { text: presenter, lead: PRESENTED_BY })
      : {
          key: 'byPresenter',
          text: `${PRESENTED_BY} ${presenter}`,
          height: banner,
          bg: PALETTE.bannerFinish,
          fg: PALETTE.yellowLine,
          size: 0.6,
        },
    ...roster.sponsors.map((name, i): Spec =>
      palette
        ? tile(`by${i}`, name, banner, {})
        : {
            // Just the sponsor's name, at about three fifths of the height of the big word over it.
            key: `by${i}`,
            text: name,
            height: banner,
            bg: sponsorColor(i),
            fg: PALETTE.tentWhite,
            size: 1,
          },
    ),
    // The tiles of the sponsors, for the boards that carry one over a partner's (the van's).
    ...(palette
      ? roster.sponsors.map((name, i): Spec =>
          tile(`sponsorTile${i}`, name, TILE_HEIGHT, { half: true }),
        )
      : []),
    ...roster.partners.map((name, i): Spec =>
      palette
        ? tile(`partner${i}`, name, TILE_HEIGHT, { half: true })
        : {
            key: `partner${i}`,
            text: name,
            height: face / 2,
            bg: PALETTE.tentWhite,
            fg: PALETTE.bannerFinish,
            size: 0.6,
            half: true,
          },
    ),
    {
      key: 'post',
      text: '',
      height: 16,
      bg: palette ? palette.forest : PALETTE.post,
      fg: palette ? palette.forest : PALETTE.post,
      size: 0,
    },
    {
      key: 'back',
      text: '',
      height: 16,
      bg: palette ? palette.deep : PALETTE.bannerFinish,
      fg: palette ? palette.deep : PALETTE.bannerFinish,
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
  return {
    width: ATLAS_WIDTH,
    height: y,
    rows,
    ...(palette && roster.brand ? { palette, mark: roster.brand.mark } : {}),
  };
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

/** The artwork file as loaded: one picture and where each logo sits in it. */
export interface Artwork {
  readonly image: CanvasImageSource;
  readonly rects: Readonly<Record<string, readonly [number, number, number, number]>>;
}

/** The share of a strip's height a tile takes (the deep frame is the rest), and of a presenter strip the mark takes. */
const TILE_FILL = 0.84;
const MARK_FILL = 0.74;

/** Where a tile stands in its row: four to one, centered. */
export function tileRect(row: AtlasRow): { x: number; y: number; width: number; height: number } {
  const height = row.height * TILE_FILL;
  const width = Math.min(row.width * 0.96, height * TILE_ASPECT);
  return {
    x: row.x + (row.width - width) / 2,
    y: row.y + (row.height - height) / 2,
    width,
    height,
  };
}

/** Lettering fitted to `room` wide: shrunk if it will not fit, never grown. Returns its size. */
function fitted(
  ctx: CanvasRenderingContext2D,
  text: string,
  size: number,
  room: number,
  font: string,
): number {
  ctx.font = `${size}px ${font}`;
  const fit = room / Math.max(1, ctx.measureText(text).width);
  const out = fit < 1 ? size * fit : size;
  ctx.font = `${out}px ${font}`;
  return out;
}

/** A strip in the club's look: the mark, then the line before the name (lemon), then the name (cream), a thin pink rule under it. */
function drawPresenter(
  ctx: CanvasRenderingContext2D,
  row: AtlasRow,
  palette: AtlasPalette,
  mark: string | undefined,
  art: Artwork | null,
  font: string,
): void {
  const pad = row.height * 0.14;
  let left = row.x + pad;
  const markRect = mark ? COURSE_RECTS[mark] : undefined;
  if (markRect) {
    // The mark keeps its own shape; its place is kept while the artwork comes, so the name does not jump.
    const h = row.height * MARK_FILL;
    const w = (h * markRect[2]) / markRect[3];
    if (art)
      ctx.drawImage(
        art.image,
        markRect[0],
        markRect[1],
        markRect[2],
        markRect[3],
        left,
        row.y + (row.height - h) / 2,
        w,
        h,
      );
    left += w + pad;
  }
  const room = row.x + row.width - pad - left;
  const lead = row.lead ? `${row.lead} ` : '';
  const size = fitted(ctx, lead + row.text, row.height * row.size, room, font);
  ctx.textAlign = 'left';
  const base = row.y + row.height / 2 + size * 0.04;
  let x = left + Math.max(0, (room - ctx.measureText(lead + row.text).width) / 2);
  if (lead) {
    ctx.fillStyle = cssColor(palette.lemon);
    ctx.fillText(lead, x, base);
    x += ctx.measureText(lead).width;
  }
  ctx.fillStyle = cssColor(row.fg);
  ctx.fillText(row.text, x, base);
  // The thin pink accent, along the foot.
  ctx.fillStyle = cssColor(palette.pink);
  ctx.fillRect(
    row.x + pad,
    row.y + row.height - Math.max(2, row.height * 0.06),
    row.width - pad * 2,
    Math.max(1, row.height * 0.025),
  );
  ctx.textAlign = 'center';
}

/** A tile: cream in the deep frame, the logo on it as it is (or, with no logo file, the name lettered). */
function drawTile(
  ctx: CanvasRenderingContext2D,
  row: AtlasRow,
  palette: AtlasPalette,
  art: Artwork | null,
  font: string,
): void {
  const t = tileRect(row);
  const rect = row.logo ? art?.rects[row.logo] : undefined;
  if (row.logo) {
    // Until the artwork comes the frame stands empty: a flat club-green board.
    if (!art || !rect) return;
    ctx.drawImage(art.image, rect[0], rect[1], rect[2], rect[3], t.x, t.y, t.width, t.height);
    return;
  }
  ctx.fillStyle = cssColor(palette.cream);
  ctx.fillRect(t.x, t.y, t.width, t.height);
  const size = fitted(ctx, row.text, t.height * 0.5, t.width * 0.88, font);
  ctx.fillStyle = cssColor(palette.deep);
  ctx.fillText(row.text, t.x + t.width / 2, t.y + t.height / 2 + size * 0.04);
}

/**
 * Draws the layout to a canvas context: each strip a board face, its text fitted. In the club's look the logo tiles wait
 * for `art` (the loaded artwork file); without it they are left as the deep frame.
 */
export function drawAtlas(
  ctx: CanvasRenderingContext2D,
  layout: AtlasLayout,
  font: string,
  art: Artwork | null = null,
): void {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const row of layout.rows) {
    ctx.fillStyle = cssColor(row.bg);
    ctx.fillRect(row.x, row.y, row.width, row.height);
    if (row.text === '') continue;
    if (layout.palette && row.style === 'presenter') {
      drawPresenter(ctx, row, layout.palette, layout.mark, art, font);
      continue;
    }
    if (layout.palette && row.style === 'tile') {
      drawTile(ctx, row, layout.palette, art, font);
      continue;
    }
    const rule = Math.max(2, row.height * 0.035);
    ctx.strokeStyle = cssColor(row.fg);
    ctx.lineWidth = rule;
    ctx.strokeRect(
      row.x + rule * 1.8,
      row.y + rule * 1.8,
      row.width - rule * 3.6,
      row.height - rule * 3.6,
    );
    const size = fitted(ctx, row.text, row.height * row.size, row.width * 0.88, font);
    ctx.fillStyle = cssColor(row.fg);
    ctx.fillText(row.text, row.x + row.width / 2, row.y + row.height / 2 + size * 0.04);
  }
}

let artwork: Promise<Artwork | null> | null = null;

/** The artwork file, fetched once and only when first asked; null where there is no page to fetch it (or it will not load). */
export function loadArtwork(): Promise<Artwork | null> {
  if (artwork) return artwork;
  artwork =
    typeof Image === 'undefined'
      ? Promise.resolve(null)
      : new Promise((resolve) => {
          const image = new Image();
          image.onload = () => resolve({ image, rects: COURSE_RECTS });
          image.onerror = () => resolve(null);
          image.src = `${import.meta.env.BASE_URL}brand/course-atlas.webp`;
        });
  return artwork;
}

/**
 * The atlas as one texture. In the club's look the logo file is fetched after the first frame is on its way: the boards
 * stand in flat club green at first and the logos are drawn in when it arrives.
 */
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
  if (ctx && layout.palette) {
    void loadArtwork().then((art) => {
      if (!art) return;
      drawAtlas(ctx, layout, font, art);
      texture.needsUpdate = true;
    });
  }
  return texture;
}
