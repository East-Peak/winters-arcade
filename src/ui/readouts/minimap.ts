/** Corner minimap: the real loop, the part the course covers in gold, its marks, and the player. */
import type { RingShape } from '../../courseRing/courseRing';
import type { Readout } from '../../game/readout';
import { lapLength, pieces, realSpan } from '../../track/course';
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
import type { StripMark } from './marks';
import { svg } from './svg';
import { createWindMark } from './windMark';

/** The minimap's square, in its own viewBox units. */
export const MAP_BOX = { size: 100, pad: 9 } as const;
const SIZE = MAP_BOX.size;

export interface Minimap {
  readonly root: HTMLElement;
  update(readout: Readout, marks?: readonly StripMark[]): void;
}

const round = (n: number): string => String(Math.round(n * 10) / 10);
const polyline = (pts: readonly ScreenPoint[]): string =>
  pts.map((p) => `${Math.round(p.x * 10) / 10},${Math.round(p.y * 10) / 10}`).join(' ');

/** Start and finish closer than this (box units) are one mark: a lap that comes back to its start. */
const MARKS_TOGETHER = 6;

export function createMinimap(
  track: Track,
  loop: readonly LoopPoint[],
  shape: RingShape = 'loop',
): Minimap {
  const closed = shape === 'loop';
  const { course } = track;
  const slice = realSpan(course);
  const pts = toPoints(loop);
  const length = loopLength(loop, closed);
  const fit = fitOutline(pts, MAP_BOX);
  // The loop is closed back to its first point so the seam is not left open.
  const outline =
    closed && pts.length > 0 ? [...fit.points, fit.points[0] as ScreenPoint] : fit.points;
  const sliced = sliceSegment(loop, pts, slice[0], slice[1], length, closed).map(fit.map);

  // Where the course starts, its feed zone and its line, on the same outline.
  const markAt = (s: number): ScreenPoint =>
    fit.map(pointAtRealMetres(loop, pts, gameToRealMetres(course.sectors, s), length, closed));
  const mark = (kind: string, at: ScreenPoint, r: number): SVGElement =>
    svg('circle', { class: `wr-map-mark wr-map-${kind}`, r, cx: round(at.x), cy: round(at.y) });
  const first = markAt(0);
  // The line stands at a place on the lap, whichever lap it is crossed on.
  const last = markAt((pieces(course, 'finish')[0] as { at: number }).at);
  const marks =
    pts.length === 0
      ? []
      : [
          ...(closed && Math.hypot(first.x - last.x, first.y - last.y) < MARKS_TOGETHER
            ? []
            : [mark('start', first, 3.4)]),
          ...pieces(course, 'feed').map((feed) => mark('feed', markAt(feed.handUp), 3)),
          mark('finish', last, 4),
        ];

  // Pads and primes come from the list the readouts are handed, and join or leave with it.
  const placed = new Map<string, SVGElement>();
  let placedKey = '';
  const syncMarks = (list: readonly StripMark[]): void => {
    const key = list.map((m) => m.id).join('|');
    if (key === placedKey) return;
    placedKey = key;
    for (const node of placed.values()) node.remove();
    placed.clear();
    if (pts.length === 0) return;
    for (const m of list) {
      const distance = m.kind === 'pad' ? m.from + (m.to - m.from) / 2 : m.at;
      const lap = closed ? distance % lapLength(course) : distance;
      const node = mark(m.kind, markAt(lap), 2.8);
      placed.set(m.id, node);
      you.before(node);
    }
  };

  const wind = createWindMark();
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
      ...marks,
      you,
    ),
    wind.root,
  );

  const setX = attrSetter(you, 'cx');
  const setY = attrSetter(you, 'cy');
  return {
    root,
    update(readout, list = []) {
      wind.update(readout.wind);
      syncMarks(list);
      if (pts.length === 0) return;
      const metres = gameToRealMetres(track.course.sectors, lapPosition(track, readout.s));
      const at = fit.map(pointAtRealMetres(loop, pts, metres, length, closed));
      setX(round(at.x));
      setY(round(at.y));
    },
  };
}
