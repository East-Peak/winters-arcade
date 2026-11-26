import type { SectorConfig } from './types';

/**
 * A course is data: sectors, a number of laps, and the set pieces that stand on one lap.
 * Every position in a set piece is a lap position (metres from the line that starts a lap).
 * A rider's `s` is race distance, cumulative over the laps.
 */
export interface FeedZone {
  readonly kind: 'feed';
  readonly id: string;
  readonly start: number;
  readonly handUp: number;
  readonly end: number;
}
export interface Kom {
  readonly kind: 'kom';
  readonly id: string;
  readonly at: number;
}
/** The red kilometre kite. Stands on the final lap only. */
export interface Kite {
  readonly kind: 'kite';
  readonly id: string;
  readonly at: number;
}
export interface BaleRow {
  readonly kind: 'bales';
  readonly id: string;
  readonly from: number;
  readonly to: number;
  /** Which side of the road the bales stand: 1 right, -1 left. */
  readonly side: 1 | -1;
}
/** An espresso cup: one physical thing at a lap position, `d` metres right of the yellow line. */
export interface Cup {
  readonly kind: 'cup';
  readonly id: string;
  readonly at: number;
  readonly d: number;
}
/** The line. Counts on the final lap only. */
export interface Finish {
  readonly kind: 'finish';
  readonly id: string;
  readonly at: number;
}

export type SetPiece = FeedZone | Kom | Kite | BaleRow | Cup | Finish;
export type PieceKind = SetPiece['kind'];
export type PieceOf<K extends PieceKind> = Extract<SetPiece, { readonly kind: K }>;

export interface CourseDefinition {
  readonly laps: number;
  /** Contiguous from 0; the last one ends where a lap ends. */
  readonly sectors: readonly SectorConfig[];
  readonly pieces: readonly SetPiece[];
}

/**
 * One lap's showing of a set piece. Positions are race distance; `occurrence` names it
 * (piece id and lap) so a bottle, a KOM or a cup can be remembered per showing.
 */
export type Occurrence<K extends PieceKind = PieceKind> = PieceOf<K> & {
  readonly occurrence: string;
  readonly lap: number;
};

/** Pieces that stand on the final lap only. */
const FINAL_LAP_ONLY: ReadonlySet<PieceKind> = new Set(['kite', 'finish']);

/** A deep-frozen copy, so a shared course cannot be edited by a consumer. */
export function freezeCourse(course: CourseDefinition): CourseDefinition {
  return Object.freeze({
    ...course,
    sectors: Object.freeze(course.sectors.map((s) => Object.freeze({ ...s }))),
    pieces: Object.freeze(course.pieces.map((p) => Object.freeze({ ...p }))),
  });
}

export function lapLength(course: CourseDefinition): number {
  return (course.sectors[course.sectors.length - 1] as SectorConfig).gameEnd;
}

/** Race distance from the first start to the last lap's end. */
export function raceDistance(course: CourseDefinition): number {
  return course.laps * lapLength(course);
}

/** The pieces of a kind, at lap positions, in the order the course lists them (for drawing). */
export function pieces<K extends PieceKind>(course: CourseDefinition, kind: K): PieceOf<K>[] {
  return course.pieces.filter((p): p is PieceOf<K> => p.kind === kind);
}

function shifted<K extends PieceKind>(piece: PieceOf<K>, by: number): PieceOf<K> {
  const p = piece as SetPiece;
  switch (p.kind) {
    case 'feed':
      return { ...p, start: p.start + by, handUp: p.handUp + by, end: p.end + by } as PieceOf<K>;
    case 'bales':
      return { ...p, from: p.from + by, to: p.to + by } as PieceOf<K>;
    default:
      return { ...p, at: p.at + by } as PieceOf<K>;
  }
}

const cache = new WeakMap<CourseDefinition, Map<PieceKind, readonly Occurrence[]>>();

/** Every showing of a kind over the whole race, lap by lap, in race distance. */
export function occurrences<K extends PieceKind>(
  course: CourseDefinition,
  kind: K,
): readonly Occurrence<K>[] {
  let byKind = cache.get(course);
  if (!byKind) cache.set(course, (byKind = new Map()));
  let found = byKind.get(kind);
  if (!found) {
    const length = lapLength(course);
    const first = FINAL_LAP_ONLY.has(kind) ? course.laps - 1 : 0;
    const out: Occurrence[] = [];
    for (let lap = first; lap < course.laps; lap++) {
      for (const piece of pieces(course, kind)) {
        out.push({ ...shifted(piece, lap * length), occurrence: `${piece.id}#${lap}`, lap });
      }
    }
    byKind.set(kind, (found = out));
  }
  return found as readonly Occurrence<K>[];
}

/** Where a showing is met on the road: a feed zone at its hand-up, bales where they begin. */
export function anchor(o: Occurrence): number {
  return o.kind === 'feed' ? o.handUp : o.kind === 'bales' ? o.from : o.at;
}

/** The first showing of a kind still ahead of race distance `s`, or undefined. */
export function nextAhead<K extends PieceKind>(
  course: CourseDefinition,
  kind: K,
  s: number,
): Occurrence<K> | undefined {
  return occurrences(course, kind).find((o) => anchor(o) > s);
}

/** The line a race is won at: the finish of the final lap. */
export function finishLine(course: CourseDefinition): Occurrence<'finish'> {
  return occurrences(course, 'finish')[0] as Occurrence<'finish'>;
}

/** Throws on a course the rest of the game could not run on. */
export function validateCourse(course: CourseDefinition): void {
  if (!Number.isInteger(course.laps) || course.laps < 1) {
    throw new RangeError('course: laps must be a whole number, at least 1');
  }
  if (course.sectors.length === 0) throw new RangeError('course: at least one sector is required');
  const length = lapLength(course);
  const ids = new Set<string>();
  for (const piece of course.pieces) {
    if (ids.has(piece.id)) throw new RangeError(`course: piece id "${piece.id}" is used twice`);
    ids.add(piece.id);
    const marks =
      piece.kind === 'feed'
        ? [piece.start, piece.handUp, piece.end]
        : piece.kind === 'bales'
          ? [piece.from, piece.to]
          : [piece.at];
    if (marks.some((m) => !Number.isFinite(m) || m < 0 || m > length)) {
      throw new RangeError(`course: piece "${piece.id}" must lie within one lap (0 to ${length})`);
    }
    if (marks.some((m, i) => i > 0 && m < (marks[i - 1] as number))) {
      throw new RangeError(`course: piece "${piece.id}" has its marks out of order`);
    }
  }
  if (pieces(course, 'finish').length !== 1) {
    throw new RangeError('course: exactly one finish is required');
  }
}
