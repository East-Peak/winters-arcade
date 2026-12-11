import {
  CanvasTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  SRGBColorSpace,
  type Texture,
} from 'three';
import type { Roster } from '../track/courses/sponsors';
import artworkUrl from './brand/course-atlas.webp?url';
import { COURSE_COLORS, COURSE_LOGOS, COURSE_RECTS } from './courseAtlas.generated';
import { cssColor, PALETTE } from './palette';
import {
  BANNER_ASPECT,
  besideIn,
  boardLook,
  type BoardType,
  FACE_ASPECT,
  faceOf,
  showsBeside,
  tileAspect,
  tilesIn,
  TILE_ASPECT,
} from './sponsorLook';

/** The pixel height of an arch tile's strip. */
const ARCH_ROW = 96;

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
  | 'post'
  | 'back'
  | 'byPresenter'
  | `sponsor${number}`
  | `sponsorTile${number}`
  | `by${number}`
  | `partner${number}`
  | `feed${number}`;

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
  readonly style?: 'presenter' | 'tile' | 'name';
  /** The tile's shape, wide over high (a `tile` row). */
  readonly aspect?: number;
  /** The thin rule of a lettered `name` row: the sponsor's accent. */
  readonly accent?: number;
  /** A `tile` row whose logo stands once at the left with the sponsor's name lettered beside it (a near-square logo). */
  readonly beside?: boolean;
  /** The sponsor's own colors, for the name set beside a logo. */
  readonly own?: { readonly bg: number; readonly fg: number; readonly accent: number };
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
export { BANNER_ASPECT, FACE_ASPECT, TILE_ASPECT };
const HALF = ATLAS_WIDTH / 2;

const SPONSOR_COLORS = [PALETTE.tentBlue, PALETTE.bannerPrime, PALETTE.tentRed] as const;

const PRESENTED_BY = 'PRESENTED BY';

const hex = (css: string): number => parseInt(css.replace('#', ''), 16);

/** The aspect of a partner's strip: a tile in the club's look, a half-width strip eight to one in the plain one. */
export const partnerAspect = (roster: Roster): number => (roster.brand ? TILE_ASPECT : FACE_ASPECT);

/** A sponsor's own colors (ground, ink, accent), from the generated table; a name with none gets a plain dark ink on cream. */
export function sponsorColors(
  roster: Roster,
  name: string,
): { bg: number; fg: number; accent: number } {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const [bg, fg, accent] = COURSE_COLORS[roster.logos?.[name] ?? slug] ?? [
    '#f5f0e6',
    '#1c1c1c',
    '#7a7a7a',
  ];
  return { bg: hex(bg), fg: hex(fg), accent: hex(accent) };
}

type Spec = Omit<AtlasRow, 'x' | 'y' | 'width'> & { width?: number };

/** The rows for a roster, packed in lines: full-width strips, and the tiles of the names side by side. */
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
  /**
   * The strip a sponsor or partner has on one kind of board in the club's look: its logo on cream tiles in a deep frame
   * when the measurement says the logo reads there, else its name lettered in its own colors. `width` is the strip's
   * pixels across (its height is its width over the face's shape).
   */
  const named = (
    key: AtlasRow['key'],
    name: string,
    type: BoardType,
    look: 'logo' | 'name',
    width: number,
  ): Spec => {
    const aspect = tileAspect(roster, name);
    const shape = faceOf(type, aspect);
    const height = Math.round((width * shape.height) / shape.width);
    // A name with no logo file is always lettered.
    if (look === 'logo' && roster.logos?.[name]) {
      return {
        key,
        text: name,
        width,
        height,
        bg: palette!.deep,
        fg: palette!.deep,
        size: 0,
        style: 'tile',
        aspect,
        ...logoOf(name),
        // A near-square logo stands once, with the sponsor's name beside it, not repeated along the panel.
        ...(showsBeside(type, COURSE_LOGOS[roster.logos[name]!]?.[0] ?? Infinity)
          ? { beside: true, own: sponsorColors(roster, name) }
          : {}),
      };
    }
    const own = sponsorColors(roster, name);
    return { key, text: name, width, height, ...own, size: 0.5, style: 'name' };
  };
  const look = (type: BoardType, name: string): 'logo' | 'name' =>
    boardLook(type, roster, name) ?? 'logo';
  // A partner's tile stands on the roadside boards and on the finish straight's: it shows the logo where both read.
  const partnerLook = (name: string): 'logo' | 'name' =>
    look('roadside', name) === 'logo' && look('partnerBarrier', name) === 'logo' ? 'logo' : 'name';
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
        ? named(`sponsor${i}`, name, 'barrier', look('barrier', name), ATLAS_WIDTH)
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
    palette
      ? presenterRow('byPresenter', banner, 0.7, { text: presenter, lead: PRESENTED_BY })
      : {
          key: 'byPresenter',
          text: `${PRESENTED_BY} ${presenter}`,
          height: banner,
          bg: PALETTE.bannerFinish,
          fg: PALETTE.yellowLine,
          size: 0.6,
        },
    ...roster.sponsors.map((name, i): Spec => {
      if (!palette) {
        return {
          // Just the sponsor's name, at about three fifths of the height of the big word over it.
          key: `by${i}`,
          text: name,
          height: banner,
          bg: sponsorColor(i),
          fg: PALETTE.tentWhite,
          size: 1,
        };
      }
      // The arch's tile is as wide as its logo's shape needs, so each strip is its own width.
      const shape = faceOf('arch', tileAspect(roster, name));
      return named(
        `by${i}`,
        name,
        'arch',
        look('arch', name),
        Math.round((ARCH_ROW * shape.width) / shape.height),
      );
    }),
    // The sponsors' tiles for the board that carries one over a partner's (the van's).
    ...(palette
      ? roster.sponsors.map((name, i): Spec =>
          named(`sponsorTile${i}`, name, 'van', look('van', name), HALF),
        )
      : []),
    ...roster.partners.map((name, i): Spec =>
      palette
        ? named(`partner${i}`, name, 'roadside', partnerLook(name), HALF)
        : {
            key: `partner${i}`,
            text: name,
            width: HALF,
            height: face / 2,
            bg: PALETTE.tentWhite,
            fg: PALETTE.bannerFinish,
            size: 0.6,
          },
    ),
    // The thin strips under the feed zone's boards: a quarter of the width.
    ...(palette
      ? roster.partners.map((name, i): Spec =>
          named(`feed${i}`, name, 'feed', look('feed', name), ATLAS_WIDTH / 4),
        )
      : []),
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
  // Left to right along a line; a new line when the next strip will not fit or is a different height.
  let x = 0;
  let y = 0;
  let lineHeight = 0;
  for (const { width = ATLAS_WIDTH, ...rest } of specs) {
    if (x > 0 && (x + width > ATLAS_WIDTH || rest.height !== lineHeight)) {
      y += lineHeight;
      x = 0;
    }
    rows.push({ ...rest, x, y, width });
    lineHeight = rest.height;
    x += width;
  }
  return {
    width: ATLAS_WIDTH,
    height: y + lineHeight,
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

/** The share of a presenter strip's height the mark takes. */
const MARK_FILL = 0.74;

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

/** The tiles of a `tile` row: each the logo as it is on its own cream, side by side in the deep frame; or once, with the name beside it. */
function drawTiles(
  ctx: CanvasRenderingContext2D,
  row: AtlasRow,
  art: Artwork | null,
  font: string,
): void {
  const rect = row.logo ? art?.rects[row.logo] : undefined;
  // Until the artwork comes the frame stands empty: a flat club-green board.
  if (!art || !rect || !row.aspect) return;
  const face = { width: row.width, height: row.height };
  if (row.beside && row.own) {
    const { tile, name } = besideIn(face, row.aspect);
    ctx.drawImage(
      art.image,
      rect[0],
      rect[1],
      rect[2],
      rect[3],
      row.x + tile.x,
      row.y + tile.y,
      tile.width,
      tile.height,
    );
    drawNameIn(
      ctx,
      { x: row.x + name.x, y: row.y + name.y, width: name.width, height: name.height },
      row.text,
      row.own,
      font,
    );
    return;
  }
  const tiles = tilesIn(face, row.aspect);
  const y = row.y + (row.height - tiles.height) / 2;
  for (let k = 0; k < tiles.count; k++) {
    const x = row.x + tiles.frame + k * (tiles.width + tiles.gap);
    ctx.drawImage(art.image, rect[0], rect[1], rect[2], rect[3], x, y, tiles.width, tiles.height);
  }
}

/** The ways to set a name: one line, or two split at the space nearest the middle. */
export function lines(text: string): readonly (readonly string[])[] {
  const words = text.split(' ');
  if (words.length < 2) return [[text]];
  let best = 1;
  for (let i = 1; i < words.length; i++) {
    const at = (n: number): number =>
      Math.abs(words.slice(0, n).join(' ').length - text.length / 2);
    if (at(i) < at(best)) best = i;
  }
  return [[text], [words.slice(0, best).join(' '), words.slice(best).join(' ')]];
}

/** A sponsor's name in the game's banner font, on the sponsor's own ground in its ink, with a thin rule in its accent, filling `box`. */
function drawNameIn(
  ctx: CanvasRenderingContext2D,
  box: { x: number; y: number; width: number; height: number },
  text: string,
  colors: { bg: number; fg: number; accent: number },
  font: string,
): void {
  ctx.fillStyle = cssColor(colors.bg);
  ctx.fillRect(box.x, box.y, box.width, box.height);
  const rule = Math.max(2, box.height * 0.04);
  ctx.strokeStyle = cssColor(colors.accent);
  ctx.lineWidth = rule;
  ctx.strokeRect(
    box.x + rule * 1.5,
    box.y + rule * 1.5,
    box.width - rule * 3,
    box.height - rule * 3,
  );
  // Whichever setting letters larger: a long name on a thin strip is better on two lines.
  let best: { size: number; rows: readonly string[] } | null = null;
  for (const rows of lines(text)) {
    const cap =
      (box.height * (rows.length === 1 ? 0.62 : 0.8)) / (rows.length === 1 ? 1 : rows.length * 1.1);
    let size = cap;
    for (const line of rows) {
      ctx.font = `${size}px ${font}`;
      size = Math.min(size, (size * box.width * 0.88) / Math.max(1, ctx.measureText(line).width));
    }
    if (!best || size > best.size) best = { size, rows };
  }
  if (!best) return;
  const chosen = best;
  ctx.font = `${chosen.size}px ${font}`;
  ctx.fillStyle = cssColor(colors.fg);
  const step = chosen.size * 1.1;
  chosen.rows.forEach((line, i) => {
    const y =
      box.y + box.height / 2 + (i - (chosen.rows.length - 1) / 2) * step + chosen.size * 0.04;
    ctx.fillText(line, box.x + box.width / 2, y);
  });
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
      drawTiles(ctx, row, art, font);
      continue;
    }
    if (layout.palette && row.style === 'name') {
      drawNameIn(
        ctx,
        row,
        row.text,
        { bg: row.bg, fg: row.fg, accent: row.accent ?? row.fg },
        font,
      );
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
          // Two frame callbacks leave a paint opportunity even when this request is queued
          // before the game's first render callback. The task also keeps decoding/redrawing
          // out of the second frame callback. All atlases share this one pending request.
          requestAnimationFrame(() =>
            requestAnimationFrame(() =>
              setTimeout(() => {
                const image = new Image();
                image.onload = () => resolve({ image, rects: COURSE_RECTS });
                image.onerror = () => resolve(null);
                // Hosted file or embedded single-file artwork, as before.
                image.src = artworkUrl;
              }, 0),
            ),
          );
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
