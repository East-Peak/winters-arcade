/** Corner minimap: the real loop, the slice in gold, and the player on it. */
import type { Readout } from '../../game/readout';
import { lapPosition } from '../../track/query';
import { type Track } from '../../track/types';
import { el } from '../dom';
import {
  fitOutline,
  gameToRealMetres,
  loopLength,
  pointAtRealMetres,
  sliceSegment,
  toPoints,
  type LoopPoint,
  type ScreenPoint,
} from './course';
import { attrSetter } from './cache';
import { svg } from './svg';

/** The minimap's square, in its own viewBox units. */
export const MAP_BOX = { size: 100, pad: 9 } as const;
const SIZE = MAP_BOX.size;

export interface Minimap {
  readonly root: HTMLElement;
  update(readout: Readout): void;
}

const polyline = (pts: readonly ScreenPoint[]): string =>
  pts.map((p) => `${Math.round(p.x * 10) / 10},${Math.round(p.y * 10) / 10}`).join(' ');

export function createMinimap(
  track: Track,
  loop: readonly LoopPoint[],
  slice: readonly [number, number],
): Minimap {
  const pts = toPoints(loop);
  const length = loopLength(loop);
  const fit = fitOutline(pts, MAP_BOX);
  // The loop is closed back to its first point so the seam is not left open.
  const outline = pts.length > 0 ? [...fit.points, fit.points[0] as ScreenPoint] : [];
  const sliced = sliceSegment(loop, pts, slice[0], slice[1], length).map(fit.map);

  const you = svg('circle', { class: 'wr-map-you', r: 5, cx: 0, cy: 0 });
  const root = el(
    'div',
    'plate wr-map',
    svg(
      'svg',
      { viewBox: `0 0 ${SIZE} ${SIZE}`, class: 'wr-map-svg' },
      svg('polyline', { class: 'wr-map-loop', points: polyline(outline) }),
      svg('polyline', { class: 'wr-map-case', points: polyline(sliced) }),
      svg('polyline', { class: 'wr-map-slice', points: polyline(sliced) }),
      you,
    ),
  );

  const setX = attrSetter(you, 'cx');
  const setY = attrSetter(you, 'cy');
  const round = (n: number): string => String(Math.round(n * 10) / 10);
  return {
    root,
    update(readout) {
      if (pts.length === 0) return;
      const metres = gameToRealMetres(track.course.sectors, lapPosition(track, readout.s));
      const at = fit.map(pointAtRealMetres(loop, pts, metres, length));
      setX(round(at.x));
      setY(round(at.y));
    },
  };
}
