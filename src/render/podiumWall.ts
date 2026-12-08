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
import type { Roster } from '../track/courses/sponsors';
import { cssColor, PALETTE } from './palette';

/*
 * The backdrop behind the podium, the kind a photographer shoots a winner in front of: a cream
 * board on legs, the presenter on one line across the top, and below it the sponsors and partners
 * in small lettering that repeats in offset rows. It is sized to the podium (a little wider than
 * the three boxes) so the whole of it is in the picture, and quiet, so the riders stay the subject.
 * The layout is pure; one canvas is drawn from it and carried by one plane.
 */

/**
 * The board in metres, in podium space: `width` centered on the middle box, its lower and upper edge
 * `bottom` and `top` above the road. Its canvas is `pixels`, the same shape.
 */
export const WALL = {
  width: 8.4,
  bottom: 1.4,
  top: 6.3,
  height: 4.9,
  pixels: { width: 1536, height: 896 },
} as const;

/** The board's two legs, to the road: where they stand across it and how thick they are, metres. Beside the boxes, so they show. */
export const LEG = { x: WALL.width / 2 - 0.3, size: 0.2 } as const;

export type WallTier = 'presenter' | 'sponsor' | 'partner';

/** One name on the wall: its middle (x from the board's left edge as the camera sees it, y above the road), and the box it fills, metres. */
export interface WallCell {
  readonly text: string;
  /** The name as set, one line or two. */
  readonly lines: readonly string[];
  readonly tier: WallTier;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** The height of a capital letter, metres. */
  readonly cap: number;
}

/** Capital height by tier: the presenter about 0.45 m, the sponsors 0.28, the partners 0.2. */
export const CAP = { presenter: 0.45, sponsor: 0.28, partner: 0.2 } as const;
/** How wide a capital is as a share of its height, with the room between letters (a little generous, so a name never overruns its cell). */
const CHAR = 0.85;
/** The em of the font as a share of a capital's height. */
const EM = 1 / 0.72;

const TITLE_Y = 5.85;
const TITLE_WIDTH = 7.6;
/** The names fill the board from here down to its last row, metres above the road. */
const ROWS_FROM = 5.4;
const ROWS_TO = 1.5;
const MARGIN = 0.25;
const GAP = 0.35;
const ROW_GAP = 0.1;
/** The tiers of the rows, top down, repeating: a partner is half the size of a sponsor, so partners get the rows. */
const PATTERN = ['sponsor', 'partner', 'sponsor', 'partner', 'partner'] as const;
/** A second line of a name stands this many capitals below the first. */
const LEADING = 1.15;
/** A name longer than this is set on two lines, so it takes a cell no wider than a short one. */
const LONG = 12;

/** A name on one line, or two when it is long (split at the space nearest the middle). */
export function setLines(name: string): readonly string[] {
  if (name.length <= LONG || !name.includes(' ')) return [name];
  const middle = name.length / 2;
  let best = -1;
  for (let i = 0; i < name.length; i++) {
    if (name[i] === ' ' && (best < 0 || Math.abs(i - middle) < Math.abs(best - middle))) best = i;
  }
  return [name.slice(0, best), name.slice(best + 1)];
}

/**
 * Every name of the wall. Below the presenter, rows go sponsors, partners, sponsors, partners, partners and again, each tier cycling
 * through its names from where the last of its rows left off, and rows alternate between standing at the
 * left of the board and at the right, so no name stands over the same name in the row beneath it.
 */
export function wallCells(roster: Roster): WallCell[] {
  const out: WallCell[] = [
    {
      text: roster.presenter.toUpperCase(),
      lines: [roster.presenter.toUpperCase()],
      tier: 'presenter',
      x: WALL.width / 2,
      y: TITLE_Y,
      width: TITLE_WIDTH,
      height: CAP.presenter,
      cap: CAP.presenter,
    },
  ];
  const names = { sponsor: roster.sponsors, partner: roster.partners };
  // The partners start at the third name: that puts the shortest where the riders leave room.
  const next = { sponsor: 0, partner: 2 };
  const rowsOf = { sponsor: 0, partner: 0 };
  const room = WALL.width - 2 * MARGIN;
  let top = ROWS_FROM;
  for (let r = 0; ; r++) {
    const tier = PATTERN[r % PATTERN.length] as 'sponsor' | 'partner';
    const list = names[tier];
    if (list.length === 0) break;
    const cap = CAP[tier];
    const cells: { name: string; lines: readonly string[]; width: number; height: number }[] = [];
    let used = 0;
    for (let k = 0; k < list.length * 2; k++) {
      const name = list[(next[tier] + k) % list.length] as string;
      const lines = setLines(name);
      const width = Math.max(...lines.map((l) => l.length)) * cap * CHAR;
      if (used + (cells.length > 0 ? GAP : 0) + width > room) break;
      used += (cells.length > 0 ? GAP : 0) + width;
      cells.push({ name, lines, width, height: lines.length * cap * LEADING });
    }
    if (cells.length === 0) break;
    const rowHeight = Math.max(...cells.map((c) => c.height));
    if (top - rowHeight < ROWS_TO) break;
    next[tier] = (next[tier] + Math.max(1, cells.length - 1)) % list.length;
    const left = rowsOf[tier]++ % 2 === 0;
    let x = left ? MARGIN : WALL.width - MARGIN - used;
    for (const c of cells) {
      out.push({
        text: c.name,
        lines: c.lines,
        tier,
        x: x + c.width / 2,
        y: top - rowHeight / 2,
        width: c.width,
        height: c.height,
        cap,
      });
      x += c.width + GAP;
    }
    top -= rowHeight + ROW_GAP;
  }
  return out;
}

const mix = (a: number, b: number, share: number): number => {
  const ch = (shift: number): number =>
    Math.round(((a >> shift) & 255) * share + ((b >> shift) & 255) * (1 - share));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};

/** Ink on cream, turned down: the presenter a little stronger than the names, none of it loud. */
const INK = {
  presenter: mix(PALETTE.bannerFinish, PALETTE.tentWhite, 0.8),
  sponsor: mix(PALETTE.bannerFinish, PALETTE.tentWhite, 0.55),
  partner: mix(PALETTE.bannerFinish, PALETTE.tentWhite, 0.55),
} as const;

/** The wall's picture: cream ground and the names in one muted ink. */
export function drawWall(ctx: CanvasRenderingContext2D, roster: Roster, font: string): void {
  const { width: pw, height: ph } = WALL.pixels;
  const px = pw / WALL.width;
  ctx.fillStyle = cssColor(PALETTE.tentWhite);
  ctx.fillRect(0, 0, pw, ph);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const cell of wallCells(roster)) {
    let size = cell.cap * EM * px;
    ctx.font = `${size}px ${font}`;
    const widest = Math.max(...cell.lines.map((l) => ctx.measureText(l).width));
    const fit = (cell.width * px) / Math.max(1, widest);
    if (fit < 1) {
      size *= fit;
      ctx.font = `${size}px ${font}`;
    }
    ctx.fillStyle = cssColor(INK[cell.tier]);
    const line = cell.cap * LEADING * px;
    cell.lines.forEach((text, i) => {
      const dy = (i - (cell.lines.length - 1) / 2) * line;
      ctx.fillText(text, cell.x * px, (WALL.top - cell.y) * px + dy + size * 0.04);
    });
  }
}

export interface Wall {
  readonly mesh: Mesh;
  dispose(): void;
}

/** The wall as one plane (facing +z, its left edge at -x: the set turns it to face the camera). */
export function buildWall(roster: Roster, font: string): Wall {
  const canvas = document.createElement('canvas');
  canvas.width = WALL.pixels.width;
  canvas.height = WALL.pixels.height;
  const ctx = canvas.getContext('2d');
  if (ctx) drawWall(ctx, roster, font);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.anisotropy = 4;
  const geometry = new PlaneGeometry(WALL.width, WALL.height);
  const material = new MeshBasicMaterial({ map: texture, side: FrontSide });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'podium-wall';
  return {
    mesh,
    dispose() {
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}
