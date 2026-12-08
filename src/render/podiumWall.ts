import {
  CanvasTexture,
  FrontSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from 'three';
import type { ClubPalette, Roster } from '../track/courses/sponsors';
import { ATLAS_RECTS } from './podiumAtlas.generated';
import { PALETTE } from './palette';

/*
 * The wall behind the podium, the kind a press photographer shoots a winner in front of: the club's
 * mark and the race across the top, the sponsors on cream tiles below it, then the partners, on
 * deep green with the club's wave. The layout is pure (it knows the roster and what part of the wall
 * the screen shows); one canvas is painted from it and carried by one plane, so the wall costs a
 * texture and a draw call, on the podium only. The artwork comes from the podium atlas, loaded
 * after the first frame: until it is there the tiles carry the names, lettered.
 */

/** The wall in metres: x from the podium's middle (camera right is +), y up from the road. */
export const WALL = { width: 16, height: 10, pixels: { width: 2048, height: 1280 } } as const;

/** What the screen shows of the wall (metres: the highest point, and how far either side of the middle). */
export interface WallView {
  /** A wide screen shows less above the riders than a tall one: the layout stacks to this. */
  readonly shape: 'wide' | 'tall';
  /** The highest point of the wall that is shown, with the camera pushed all the way in. */
  readonly top: number;
  /** The header band stands on this: above the winner's raised hands as the camera sees them. */
  readonly floor: number;
  /** Tiles stay inside this, either side of the middle: every one is whole on the screen. */
  readonly halfWidth: number;
}

export type WallKind = 'mark' | 'event' | 'tag' | 'tile';

/** One thing on the wall: its middle and size in metres. */
export interface WallItem {
  readonly kind: WallKind;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** The lettering, or the name a tile stands for. */
  readonly text?: string;
  /** A tile's artwork in the atlas; null where the roster has none and the tile is lettered. */
  readonly logo?: string | null;
  readonly tier?: 'sponsor' | 'partner';
}

export interface WallLayout {
  readonly items: readonly WallItem[];
}

/** The tile's shape: the atlas's partner tile is 360 x 200. */
const ASPECT = 360 / 200;
const MARK_ASPECT = 640 / 287;
/** Tiles across the part of the wall that is shown; a row between has one fewer, shifted half a tile. */
const COLUMNS = 5;
const ROW_GAP = 0.08;
/** The grid stops here: below it the boxes stand in front of the wall. */
const GRID_FLOOR = 1.35;
const HEADER = 0.9;
const CLUB_HEADER = 1.4;

/** The mark, the race and the club, in a band standing on `floor`. */
function header(roster: Roster, view: WallView, height: number): WallItem[] {
  const y = view.floor + height / 2;
  const half = view.halfWidth - 0.1;
  const { brand } = roster;
  const name = brand?.credit ? `${brand.credit} ${roster.presenter}` : roster.presenter;
  const top = view.floor + height;
  if (!brand) {
    const w = half * 2;
    if (!roster.event) {
      return [{ kind: 'event', text: roster.presenter, x: 0, y, w, h: height * 0.62 }];
    }
    // No mark to stand beside: the race across the wall, the club that puts it on under it.
    return [
      { kind: 'event', text: roster.event, x: 0, y: top - height * 0.33, w, h: height * 0.62 },
      {
        kind: 'tag',
        text: `Presented by ${roster.presenter}`,
        x: 0,
        y: top - height * 0.84,
        w: w * 0.7,
        h: height * 0.3,
      },
    ];
  }
  const markW = height * MARK_ASPECT;
  const textFrom = -half + markW + 0.4;
  const textW = half - textFrom;
  return [
    { kind: 'mark', text: brand.mark, x: -half + markW / 2, y, w: markW, h: height },
    {
      kind: 'event',
      text: brand.event,
      x: textFrom + textW / 2,
      y: top - height * 0.33,
      w: textW,
      h: height * 0.62,
    },
    {
      kind: 'tag',
      text: name,
      x: textFrom + textW / 2,
      y: top - height * 0.84,
      w: textW,
      h: height * 0.3,
    },
  ];
}

/**
 * Everything on the wall, or null for a race with no roster (it keeps its plain backdrop). The
 * header band stands on `view.floor`, above the winner's raised hands. Under it is a step-and-repeat:
 * a grid of small tiles, every name coming round again and again so one of its tiles is always
 * clear of the riders; rows alternate between a full row and a row of one fewer, shifted half a
 * tile. The grid is as wide as the screen shows, so no tile is cut at the edge of it.
 */
export function wallLayout(roster: Roster | null, view: WallView): WallLayout | null {
  if (!roster) return null;
  const names = [...roster.sponsors, ...roster.partners];
  // A header with the wall to itself stands taller, as far as the screen shows the wall.
  const height =
    names.length === 0
      ? Math.min(CLUB_HEADER, view.top - view.floor)
      : roster.brand
        ? HEADER
        : 0.55;
  const items = header(roster, view, height);
  if (names.length === 0) return { items };
  const pitch = (view.halfWidth * 2) / COLUMNS;
  const w = pitch * 0.9;
  const h = w / ASPECT;
  const rowPitch = h + ROW_GAP;
  // Enough rows for every name to come round twice, as many as there is wall for.
  const wanted = Math.ceil((names.length * 2) / (COLUMNS - 0.5));
  const room = Math.floor((view.floor - 0.12 - GRID_FLOOR) / rowPitch);
  const rows = Math.max(1, Math.min(wanted, room));
  let next = 0;
  for (let r = 0; r < rows; r++) {
    const across = r % 2 === 0 ? COLUMNS : COLUMNS - 1;
    const y = view.floor - 0.12 - h / 2 - r * rowPitch;
    for (let c = 0; c < across; c++) {
      const name = names[next++ % names.length] as string;
      items.push({
        kind: 'tile',
        tier: roster.sponsors.includes(name) ? 'sponsor' : 'partner',
        text: name,
        logo: roster.logos?.[name] ?? null,
        x: (c - (across - 1) / 2) * pitch,
        y,
        w,
        h,
      });
    }
  }
  return { items };
}

// ---------------------------------------------------------------------------------------------
// Colors

/** The colors of a roster with no brand of its own: the game's own ink and cream. */
export const neutralPalette: ClubPalette = {
  deep: '#1d1b22',
  forest: '#2a2731',
  green: '#3a3644',
  cream: '#f4efe4',
  pink: '#d9d4e2',
  lemon: '#f7c81e',
};

const hex = (css: string): number => Number.parseInt(css.slice(1), 16);
const cssOf = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;

/** What the boxes, their numerals and the carpet are made of. */
export interface PodiumStyle {
  readonly carpet: number;
  /** The thin border round the carpet's top, or null for none. */
  readonly trim: number | null;
  readonly box: Readonly<Record<1 | 2 | 3, number>>;
  /** The lip round each box's top. */
  readonly lip: Readonly<Record<1 | 2 | 3, number>>;
  readonly numeral: string;
  /** The glow the boxes have of their own (the sun is behind their fronts). */
  readonly emissive: number;
  readonly palette: ClubPalette;
}

const INK = 0x1d1b22;

/** A race with no roster keeps the red carpet and the gold, silver and bronze; a roster paints them in its palette. */
export function podiumStyle(roster: Roster | null): PodiumStyle {
  if (!roster) {
    return {
      carpet: PALETTE.tentRed,
      trim: null,
      box: { 1: 0xffc81e, 2: 0xf1f4fa, 3: 0xe29a5c },
      lip: { 1: INK, 2: INK, 3: INK },
      numeral: cssOf(INK),
      emissive: 0x403818,
      palette: neutralPalette,
    };
  }
  const palette = roster.brand?.palette ?? neutralPalette;
  const cream = hex(palette.cream);
  return {
    carpet: hex(palette.green),
    trim: cream,
    box: { 1: hex(palette.forest), 2: hex(palette.forest), 3: hex(palette.forest) },
    lip: { 1: hex(palette.lemon), 2: cream, 3: cream },
    numeral: palette.cream,
    emissive: 0x0c1a10,
    palette,
  };
}

// ---------------------------------------------------------------------------------------------
// Painting

/** Letters `text` as large as fits `w` x `h` pixels, centered on (x, y). */
function letter(
  ctx: CanvasRenderingContext2D,
  text: string,
  font: string,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  let size = h;
  ctx.font = `${size}px ${font}`;
  const fit = w / Math.max(1, ctx.measureText(text).width);
  if (fit < 1) {
    size *= fit;
    ctx.font = `${size}px ${font}`;
  }
  ctx.fillText(text, x, y + size * 0.05);
}

/** Paints the wall: the ground and wave, then every item. `art` is the atlas once it has loaded. */
export function paintWall(
  ctx: CanvasRenderingContext2D,
  layout: WallLayout,
  palette: ClubPalette,
  font: string,
  art: CanvasImageSource | null,
): void {
  const { width: pw, height: ph } = WALL.pixels;
  const px = pw / WALL.width;
  const at = (item: WallItem) => ({
    x: pw / 2 + (item.x - item.w / 2) * px,
    y: ph - (item.y + item.h / 2) * px,
    w: item.w * px,
    h: item.h * px,
  });
  ctx.fillStyle = palette.deep;
  ctx.fillRect(0, 0, pw, ph);
  const wave = ATLAS_RECTS['wave'];
  if (art && wave) {
    // Tone on tone: the wave is laid over the ground, not on it.
    ctx.globalAlpha = 0.5;
    ctx.drawImage(art, wave[0], wave[1], wave[2], wave[3], 0, 0, pw, ph);
    ctx.globalAlpha = 1;
  }
  // The wall fades into the plain ground it stands in front of, so it has no edge.
  for (const [x0, y0, x1, y1] of [
    [0, 0, pw * 0.1, 0],
    [pw, 0, pw * 0.9, 0],
    [0, 0, 0, ph * 0.08],
  ] as const) {
    const fade = ctx.createLinearGradient(x0, y0, x1, y1);
    fade.addColorStop(0, palette.deep);
    fade.addColorStop(1, `${palette.deep}00`);
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, pw, ph);
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const item of layout.items) {
    const r = at(item);
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    if (item.kind === 'mark') {
      const rect = ATLAS_RECTS[item.text ?? ''];
      if (art && rect) ctx.drawImage(art, rect[0], rect[1], rect[2], rect[3], r.x, r.y, r.w, r.h);
    } else if (item.kind === 'event') {
      ctx.fillStyle = palette.lemon;
      letter(ctx, (item.text ?? '').toUpperCase(), font, cx, cy, r.w, r.h);
    } else if (item.kind === 'tag') {
      ctx.fillStyle = palette.pink;
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.fillStyle = palette.deep;
      letter(ctx, (item.text ?? '').toUpperCase(), font, cx, cy, r.w * 0.94, r.h * 0.7);
    } else {
      const rect = item.logo ? ATLAS_RECTS[item.logo] : undefined;
      if (art && rect) {
        ctx.drawImage(art, rect[0], rect[1], rect[2], rect[3], r.x, r.y, r.w, r.h);
      } else {
        // No artwork (not loaded yet, or the roster has none): a tile of the same style, lettered.
        ctx.fillStyle = palette.cream;
        ctx.fillRect(r.x, r.y, r.w, r.h);
        ctx.fillStyle = palette.deep;
        letter(ctx, item.text ?? '', font, cx, cy, r.w * 0.84, r.h * 0.34);
      }
    }
  }
}

export interface Wall {
  /** The painted wall, standing from the road up (a plane facing +z; the set turns it to the camera). */
  readonly mesh: Mesh;
  /** The plain ground of the same color behind and to either side, so no part of the road shows past the wall. */
  readonly backing: Mesh;
  /** The tiles' middles and heights in metres, for the checks. */
  readonly tiles: readonly { readonly x: number; readonly y: number; readonly h: number }[];
  /** Paints the wall again once the atlas has loaded. */
  paint(art: CanvasImageSource): void;
  dispose(): void;
}

/** The wall as one plane, and the ground behind it as another. */
export function buildWall(
  roster: Roster,
  view: WallView,
  font: string,
  art: CanvasImageSource | null,
): Wall | null {
  const layout = wallLayout(roster, view);
  if (!layout) return null;
  const palette = podiumStyle(roster).palette;
  const canvas = document.createElement('canvas');
  canvas.width = WALL.pixels.width;
  canvas.height = WALL.pixels.height;
  const ctx = canvas.getContext('2d');
  const draw = (image: CanvasImageSource | null): void => {
    if (ctx) paintWall(ctx, layout, palette, font, image);
  };
  draw(art);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.anisotropy = 4;
  const geometry = new PlaneGeometry(WALL.width, WALL.height);
  const material = new MeshBasicMaterial({ map: texture, side: FrontSide, fog: false });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'podium-wall';
  const backGeometry = new PlaneGeometry(90, 40);
  const backMaterial = new MeshBasicMaterial({
    color: hex(palette.deep),
    side: FrontSide,
    fog: false,
  });
  const backing = new Mesh(backGeometry, backMaterial);
  backing.name = 'podium-wall-ground';
  return {
    mesh,
    backing,
    tiles: layout.items.filter((i) => i.kind === 'tile').map((i) => ({ x: i.x, y: i.y, h: i.h })),
    paint(image) {
      draw(image);
      texture.needsUpdate = true;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      texture.dispose();
      backGeometry.dispose();
      backMaterial.dispose();
    },
  };
}
