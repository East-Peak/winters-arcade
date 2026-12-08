/** Minimap maths: the real loop as an outline, and where a game distance sits on it. */
import { projectPoints, type LatLon, type LocalPoint } from '../../track/geometry';
import type { SectorConfig } from '../../track/types';

export type LoopPoint = LatLon & { readonly m: number };
export type SectorSpan = Pick<SectorConfig, 'gameStart' | 'gameEnd' | 'realStartM' | 'realEndM'>;
export interface ScreenPoint {
  x: number;
  y: number;
}

/** Sector containing `s`; seams belong to the later sector. */
function sectorFor(sectors: readonly SectorSpan[], s: number): SectorSpan {
  for (let i = sectors.length - 1; i > 0; i--) {
    const sector = sectors[i] as SectorSpan;
    if (s >= sector.gameStart) return sector;
  }
  return sectors[0] as SectorSpan;
}

/** Game distance → real metres along the loop: linear within a sector, clamped to the track. */
export function gameToRealMetres(sectors: readonly SectorSpan[], s: number): number {
  const first = sectors[0];
  const last = sectors[sectors.length - 1];
  if (!first || !last) return 0;
  const at = Math.min(Math.max(s, first.gameStart), last.gameEnd);
  const sector = sectorFor(sectors, at);
  const f = (at - sector.gameStart) / (sector.gameEnd - sector.gameStart);
  return sector.realStartM + f * (sector.realEndM - sector.realStartM);
}

export function toPoints(loop: readonly LoopPoint[]): LocalPoint[] {
  return projectPoints(loop);
}

const mod = (a: number, n: number): number => ((a % n) + n) % n;

/** Length of the loop, closing the gap from the last point back to the first. */
export function loopLength(loop: readonly LoopPoint[], closed = true): number {
  const last = loop[loop.length - 1];
  const first = loop[0];
  if (!last || !first) return 0;
  if (!closed) return last.m;
  const [a, b] = projectPoints([last, first]) as [LocalPoint, LocalPoint];
  return last.m + Math.hypot(a.x - b.x, a.n - b.n);
}

/** Position at `m` metres along the loop (wraps; interpolates between points). */
export function pointAtRealMetres(
  loop: readonly LoopPoint[],
  pts: readonly LocalPoint[],
  m: number,
  L: number = loopLength(loop),
  closed = true,
): LocalPoint {
  const first = pts[0];
  if (!first || L <= 0) return { x: 0, n: 0 };
  const at = closed ? mod(m, L) : Math.max(0, Math.min(L, m));
  let a = 0;
  let b = loop.length - 1;
  if (at >= (loop[b] as LoopPoint).m) a = b;
  else {
    while (b - a > 1) {
      const mid = (a + b) >> 1;
      if ((loop[mid] as LoopPoint).m <= at) a = mid;
      else b = mid;
    }
  }
  const p = pts[a] as LocalPoint;
  const q = (a === loop.length - 1 ? first : pts[a + 1]) as LocalPoint;
  const endM = a === loop.length - 1 ? L : (loop[a + 1] as LoopPoint).m;
  const startM = (loop[a] as LoopPoint).m;
  const f = endM > startM ? (at - startM) / (endM - startM) : 0;
  return { x: p.x + (q.x - p.x) * f, n: p.n + (q.n - p.n) * f };
}

/** The part of the loop from `fromM` to `toM`, wrapping past the seam if it has to. */
export function sliceSegment(
  loop: readonly LoopPoint[],
  pts: readonly LocalPoint[],
  fromM: number,
  toM: number,
  L: number = loopLength(loop),
  closed = true,
): LocalPoint[] {
  if (L <= 0) return [];
  if (!closed) {
    const from = Math.max(0, Math.min(L, fromM));
    const to = Math.max(from, Math.min(L, toM));
    return [
      pointAtRealMetres(loop, pts, from, L, false),
      ...loop.flatMap((p, i) => (p.m > from && p.m < to ? [pts[i]!] : [])),
      pointAtRealMetres(loop, pts, to, L, false),
    ];
  }
  const start = mod(fromM, L);
  const span = toM - fromM >= L ? L : mod(toM - fromM, L);
  const inside = loop
    .map((p, i) => ({ d: mod(p.m - start, L), pt: pts[i] as LocalPoint }))
    .filter(({ d }) => d > 0 && d < span)
    .sort((x, y) => x.d - y.d)
    .map(({ pt }) => pt);
  return [
    pointAtRealMetres(loop, pts, start, L),
    ...inside,
    pointAtRealMetres(loop, pts, start + span, L),
  ];
}

export interface FittedOutline {
  readonly points: ScreenPoint[];
  /** Any local point → box coordinates (north up). */
  map(p: LocalPoint): ScreenPoint;
}

/** Scale to fit a square box with padding: aspect preserved, centred, north up. */
export function fitOutline(
  pts: readonly LocalPoint[],
  box: { size: number; pad: number },
): FittedOutline {
  let minX = Infinity;
  let maxX = -Infinity;
  let minN = Infinity;
  let maxN = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minN = Math.min(minN, p.n);
    maxN = Math.max(maxN, p.n);
  }
  const extent = Math.max(maxX - minX, maxN - minN);
  const scale = extent > 0 ? (box.size - 2 * box.pad) / extent : 0;
  const cx = (minX + maxX) / 2;
  const cn = (minN + maxN) / 2;
  const half = box.size / 2;
  const map = (p: LocalPoint): ScreenPoint => ({
    x: half + (p.x - cx) * scale,
    y: half - (p.n - cn) * scale,
  });
  return { points: pts.map(map), map };
}
