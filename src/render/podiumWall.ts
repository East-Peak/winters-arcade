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
 * The wall behind the podium, the kind a press photographer shoots a winner in front of: the
 * presenter large across a dark header at the top, and the sponsors and partners in rows below it that
 * repeat across the wall in a brick pattern (sponsors bigger than partners). Lettering only, in
 * the game's banner font and palette. The layout is pure; one canvas is drawn from it and carried
 * by one plane, so the wall costs a texture and a draw call, on the podium only.
 */

/** The wall in metres (x from its left edge as the camera sees it, y up from the ground), and its canvas in pixels. */
export const WALL = { width: 24, height: 12, pixels: { width: 2048, height: 1024 } } as const;

export type WallTier = 'presenter' | 'sponsor' | 'partner';

/** One name on the wall: its middle and the box it may fill, metres. The drawing fits the lettering inside. */
export interface WallCell {
  readonly text: string;
  readonly tier: WallTier;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * The dark header the presenter stands in, from this height to the top of the wall. The title sits low
 * in it: a wide screen shows the wall only to about 6.3 m (the camera is set for the riders, not the wall).
 */
const BAND_FROM = 4.55;
const TITLE = { y: 5.5, width: 15, height: 1.2 } as const;
/** Rows below the band, top to bottom: which tier, and how high its middle is. */
const ROWS: readonly { readonly tier: 'sponsor' | 'partner'; readonly y: number }[] = [
  { tier: 'sponsor', y: 3.85 },
  { tier: 'partner', y: 2.95 },
  { tier: 'sponsor', y: 2.05 },
  { tier: 'partner', y: 1.15 },
];
/** A tier's cells: how far apart their middles are, and the height the lettering may have. */
const GRID = {
  sponsor: { pitch: 6, height: 0.62 },
  partner: { pitch: 4, height: 0.4 },
} as const;
/** A cell fills this much of its pitch, so the names never touch. */
const FILL = 0.9;

/**
 * Every name of the wall. Each tier cycles through its names across the rows it has, and every
 * other row starts half a cell in, so no name stands over the same name in the row beneath it.
 */
export function wallCells(roster: Roster): WallCell[] {
  const out: WallCell[] = [
    {
      text: roster.presenter.toUpperCase(),
      tier: 'presenter',
      x: WALL.width / 2,
      y: TITLE.y,
      width: TITLE.width,
      height: TITLE.height,
    },
  ];
  const names = { sponsor: roster.sponsors, partner: roster.partners };
  const used = { sponsor: 0, partner: 0 };
  const rowOf = { sponsor: 0, partner: 0 };
  for (const row of ROWS) {
    const { pitch, height } = GRID[row.tier];
    const list = names[row.tier];
    if (list.length === 0) continue;
    const shifted = rowOf[row.tier]++ % 2 === 1;
    const columns = Math.floor(WALL.width / pitch - (shifted ? 0.5 : 0) + 1e-9);
    for (let k = 0; k < columns; k++) {
      out.push({
        text: list[used[row.tier]++ % list.length] as string,
        tier: row.tier,
        x: pitch * (k + (shifted ? 1 : 0.5)),
        y: row.y,
        width: pitch * FILL,
        height,
      });
    }
  }
  return out;
}

const TEXT_COLOR: Record<WallTier, number> = {
  presenter: PALETTE.yellowLine,
  sponsor: PALETTE.bannerFinish,
  partner: PALETTE.tentBlue,
};

/** The wall's picture: cream ground, the presenter's header, the names, a dark skirt at the foot. */
export function drawWall(ctx: CanvasRenderingContext2D, roster: Roster, font: string): void {
  const { width: pw, height: ph } = WALL.pixels;
  const px = pw / WALL.width;
  const top = (y: number): number => ph - y * px;
  ctx.fillStyle = cssColor(PALETTE.tentWhite);
  ctx.fillRect(0, 0, pw, ph);
  ctx.fillStyle = cssColor(PALETTE.bannerFinish);
  ctx.fillRect(0, 0, pw, top(BAND_FROM));
  ctx.fillStyle = cssColor(PALETTE.tentRed);
  ctx.fillRect(0, top(BAND_FROM), pw, 0.14 * px);
  ctx.fillStyle = cssColor(PALETTE.bannerFinish);
  ctx.fillRect(0, top(0.45), pw, 0.45 * px);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const cell of wallCells(roster)) {
    let size = cell.height * px;
    ctx.font = `${size}px ${font}`;
    const fit = (cell.width * px) / Math.max(1, ctx.measureText(cell.text).width);
    if (fit < 1) {
      size *= fit;
      ctx.font = `${size}px ${font}`;
    }
    ctx.fillStyle = cssColor(TEXT_COLOR[cell.tier]);
    ctx.fillText(cell.text, cell.x * px, top(cell.y) + size * 0.04);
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
