import type { Roster } from '../track/courses/sponsors';
import { COURSE_LOGOS, COURSE_RECTS } from './courseAtlas.generated';
import { PERSON_SCALE } from './personBody';

/*
 * What each kind of board carries and how big it is: pure. A board shows a sponsor's LOGO when the logo reads from the
 * saddle and the sponsor's NAME, lettered in the sponsor's own colors, when it does not. The rule is a measurement: the
 * board's size and the logo's shape give the height the logo is drawn at, and that is projected at the viewing distance
 * the game's chase camera has on a desktop window. A kind of board that cannot show every logo at the bar letters
 * all its names, so a kind of board looks the same all the way along.
 */

/** A board face is eight times wider than it is tall; a "presented by" strip sixteen; a logo tile, in the plain look, four. */
export const FACE_ASPECT = 8;
export const BANNER_ASPECT = 16;
export const TILE_ASPECT = 4;

/** The share of a board's height that its frame takes, each side. */
export const FRAME = 0.06;
/** The widest a lettered tile (a name with no logo shape of its own) is drawn. */
export const NAME_ASPECT = 4.5;

export type BoardType = 'barrier' | 'partnerBarrier' | 'roadside' | 'van' | 'arch' | 'feed';

export const BOARD_TYPES: readonly BoardType[] = [
  'barrier',
  'partnerBarrier',
  'roadside',
  'van',
  'arch',
  'feed',
];

/** The chase camera on a 1444 x 840 window, and the distance a board is judged from. */
export const VIEW = { distance: 25, windowHeight: 840, fov: 50 } as const;
/** The least a logo may be drawn at, in CSS pixels, at that distance; and the least share of the board's width it may cover. */
export const READABLE = { px: 14, width: 0.4 } as const;

/** Pixels in a metre at the judging distance. */
export const PX_PER_M =
  VIEW.windowHeight / 2 / (VIEW.distance * Math.tan((VIEW.fov * Math.PI) / 360));

export interface Face {
  readonly width: number;
  readonly height: number;
}

const S = PERSON_SCALE;
/** The barrier's board: eight times wider than tall, the size the lettered ones had. */
const BARRIER = { width: 4.7 * S, height: (4.7 * S) / FACE_ASPECT };

/** The tile's shape for a name: its logo's (kept between 1.6 and 4.5), or the lettered tile's. */
export function tileAspect(roster: Roster, name: string): number {
  const logo = roster.logos?.[name];
  const rect = logo ? COURSE_RECTS[logo] : undefined;
  return rect ? rect[2] / rect[3] : NAME_ASPECT;
}

/** The face of a board of this kind, for a name whose tile has this shape (only the arch board's width follows it). */
export function faceOf(type: BoardType, aspect: number): Face {
  switch (type) {
    case 'barrier':
      return BARRIER;
    case 'partnerBarrier':
      return { width: BARRIER.height * TILE_ASPECT, height: BARRIER.height };
    case 'roadside':
    case 'van':
      return { width: 4.4, height: 1.1 };
    case 'arch':
      // 70% of the big word's board (1.5 m), hung under it, as wide as the shape needs.
      return { width: 2 * 1.05 * FRAME + (1.05 - 2 * 1.05 * FRAME) * aspect, height: 1.05 };
    case 'feed':
      // Hung under a feed zone's 5 m board (its lower edge 2 m up): 4.4 m by 1.1 m.
      return { width: 4.4, height: 1.1 };
  }
}

/** How a face of this size sets tiles of a shape: as many as keep each whole at the face's height, side by side, a frame's gap apart. */
export function tilesIn(
  face: Face,
  aspect: number,
): { count: number; width: number; height: number; gap: number; frame: number } {
  const frame = face.height * FRAME;
  const inner = { width: face.width - 2 * frame, height: face.height - 2 * frame };
  const count = Math.max(
    1,
    Math.ceil((inner.width + frame) / (inner.height * aspect + frame) - 0.02),
  );
  const width = (inner.width - (count - 1) * frame) / count;
  return { count, width, height: Math.min(inner.height, width / aspect), gap: frame, frame };
}

/** A logo narrower than this (wide over high) is not repeated along a panel: it stands once, with the name beside it. */
export const BESIDE_SHAPE = 2;

/** Whether a logo of this shape stands once with the name lettered beside it on this kind of board (the arch's and the van's tiles are single already). */
export const showsBeside = (type: BoardType, shape: number): boolean =>
  type !== 'arch' && type !== 'van' && shape < BESIDE_SHAPE;

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** A face set with the logo's tile once at the left, whole at the board's height, and the room to its right for the name. */
export function besideIn(face: Face, aspect: number): { tile: Box; name: Box; frame: number } {
  const frame = face.height * FRAME;
  const height = face.height - 2 * frame;
  const width = Math.min(height * aspect, (face.width - 3 * frame) / 2);
  const tile = { x: frame, y: frame, width, height };
  const x = frame + width + frame;
  return { tile, name: { x, y: frame, width: face.width - frame - x, height }, frame };
}

/** What a logo is drawn at on a face of this kind: its height in metres, and the share of the face's width the logos cover. */
export function logoDrawn(
  type: BoardType,
  roster: Roster,
  name: string,
): { height: number; coverage: number; px: number } | null {
  const key = roster.logos?.[name];
  const info = key ? COURSE_LOGOS[key] : undefined;
  if (!key || !info) return null;
  const aspect = tileAspect(roster, name);
  const face = faceOf(type, aspect);
  const [shape, fill] = info;
  if (showsBeside(type, shape)) {
    // Once, at the board's height; the name fills the rest of the face.
    const height = besideIn(face, aspect).tile.height * fill;
    return { height, coverage: 1, px: height * PX_PER_M };
  }
  const tiles = tilesIn(face, aspect);
  const height = tiles.height * fill;
  const width = Math.min(height * shape, tiles.width);
  return { height, coverage: (tiles.count * width) / face.width, px: height * PX_PER_M };
}

/** The names a kind of board carries, in the roster. */
export function namesOn(type: BoardType, roster: Roster): readonly string[] {
  switch (type) {
    case 'barrier':
    case 'arch':
      return roster.sponsors;
    case 'van':
      return roster.sponsors.slice(0, 1);
    default:
      return roster.partners;
  }
}

/**
 * "logo" or "name" for one sponsor on one kind of board: its logo when that reads there (drawn at the bar's height or
 * more, and across enough of the face), otherwise its name lettered in its own colors. A name with no logo file is
 * always lettered. A roster with no club look has neither.
 */
export function boardLook(
  type: BoardType,
  roster: Roster,
  name: string,
  bar: { readonly px: number; readonly width: number } = READABLE,
): 'logo' | 'name' | null {
  if (!roster.brand) return null;
  const drawn = logoDrawn(type, roster, name);
  return drawn && drawn.px >= bar.px && drawn.coverage >= bar.width ? 'logo' : 'name';
}

/** The average width of a banner-font capital over its size: an estimate, for judging a lettered name before it is drawn. */
const CHAR = 0.85;
const CAP = 0.72;

/** Lettering of a name on a face: its capitals' height in metres, set on one line or two, whichever is larger (as the atlas draws it). */
export function nameCap(face: Face, text: string): number {
  const words = text.split(' ');
  const settings = [[text]];
  if (words.length > 1) {
    let best = 1;
    const off = (n: number): number =>
      Math.abs(words.slice(0, n).join(' ').length - text.length / 2);
    for (let i = 1; i < words.length; i++) if (off(i) < off(best)) best = i;
    settings.push([words.slice(0, best).join(' '), words.slice(best).join(' ')]);
  }
  let em = 0;
  for (const rows of settings) {
    const high =
      (face.height * (rows.length === 1 ? 0.62 : 0.8)) /
      (rows.length === 1 ? 1 : rows.length * 1.1);
    const wide = (face.width * 0.88) / (Math.max(...rows.map((r) => r.length)) * CHAR);
    em = Math.max(em, Math.min(high, wide));
  }
  return em * CAP;
}
