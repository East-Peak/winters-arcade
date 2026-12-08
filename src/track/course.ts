import type { WindOption } from '../sim/wind';
import type { SectorConfig } from './types';
import type { WildData } from './wild';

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
  /** The lettering on the banner over the road at the top. */
  readonly label: string;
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
/** A launch pad: painted road. A boost lit while a rider is on it burns longer (`GAME.pad`). */
export interface Pad {
  readonly kind: 'pad';
  readonly id: string;
  readonly from: number;
  readonly to: number;
}
/** A prime: a line across the road. The first rider over it gets one boost (`GAME.prime`). */
export interface Prime {
  readonly kind: 'prime';
  readonly id: string;
  readonly at: number;
}
/** The line. Counts on the final lap only. */
export interface Finish {
  readonly kind: 'finish';
  readonly id: string;
  readonly at: number;
}

/**
 * A body of open water beside the road (a reservoir): the stretch of lap it lies along (lap
 * metres), the side of the road, and, at places along the stretch, how far the near shore and the
 * far shore are from the road's centerline (metres). Scenery only: nothing in a race reads it.
 */
export interface Lake {
  readonly id: string;
  readonly name: string;
  readonly side: 'left' | 'right';
  readonly from: number;
  readonly to: number;
  /** [lap metre, metres to the near shore, metres to the far shore], in order from `from` to `to`. */
  readonly shore: readonly (readonly [number, number, number])[];
}

/** A place named by a piece of the course: its id, and which mark of it (a piece with one place needs none). */
export interface Landmark {
  readonly piece: string;
  readonly mark?: 'start' | 'handUp' | 'end' | 'from' | 'to';
}

/**
 * How much of the catch-up help (`GAME.chase`) a rider gets, by where they ride: all of it up to
 * `fullUntil`, none from `zeroAt`, a straight line between. A course without one gives full help
 * everywhere. On a course of several laps it applies on the final lap only.
 */
export interface HelpTaper {
  readonly fullUntil: Landmark;
  readonly zeroAt: Landmark;
}

export type SetPiece = FeedZone | Kom | Kite | BaleRow | Pad | Prime | Cup | Finish;
export type PieceKind = SetPiece['kind'];
export type PieceOf<K extends PieceKind> = Extract<SetPiece, { readonly kind: K }>;

/** The courses the game ships. Add one here, and in `courses/index.ts`. */
export type CourseId = 'slice' | 'winters' | 'berkeley';

/** How a race on the course begins: a rolling start, the riders already moving. */
export interface StartConfig {
  /** Speed everyone starts at, m/s. */
  readonly speed: number;
  /** Where the front rider starts, metres from the line. */
  readonly leaderS: number;
  /** The gap between start rows, metres. */
  readonly rowGap: number;
  /** Legs at the start, 0 to 1: a course that starts ten miles in starts tired. */
  readonly legs: number;
}

/**
 * The free lesson: the first stretch of a race where the rules teach before they punish.
 * Both are race distances on the first lap.
 */
export interface LessonConfig {
  /** Before this the ref is out of range: the line earns a glare, never a bust. */
  readonly freeUntil: number;
  /** Before this the "sitting in" message is held back (a feed zone's messages own the road). */
  readonly quietUntil: number;
}

/**
 * The real race a course is made after: who puts it on, where its own page is, and the credit its
 * road data asks for. A course without it (Winters) has the game's own links and words.
 */
export interface CourseAbout {
  readonly event: string;
  /** The club that puts the race on. */
  readonly promoter: string;
  readonly place: string;
  readonly since: string;
  /** The event's own page: where "the real race" leads. */
  readonly link: string;
  /** The credit line the road data's license asks for, shown with the small print. */
  readonly credit: string;
}

/** What the screens say about a course. Every word of it comes from here. */
export interface CourseLabels {
  /** The title screen's line under the logo. */
  readonly stage: string;
  /** One sentence under it. */
  readonly blurb: string;
  /** The course picker's choice: a big name, and how long it takes. */
  readonly choice: {
    readonly name: string;
    readonly length: string;
    /** How long the whole race takes over more laps than one, by the number of laps (a circuit only). */
    readonly longer?: Readonly<Record<number, string>>;
  };
  /**
   * The event this course belongs to, for the title's picker: courses that name the same event are
   * one row there (the event's name), told apart by their `variant`; absent means the course is an
   * event of its own, named by its choice.
   */
  readonly event?: {
    readonly id: string;
    readonly name: string;
    /** What this course is called among the event's, on the picker's line; absent: its choice's name. */
    readonly variant?: string;
  };
  /** The climb card as the rider reaches the climb: its name, and the small print. */
  readonly card: { readonly name: string; readonly facts: string };
  /** The real race and who runs it; absent for a course whose links are the game's own. */
  readonly about?: CourseAbout;
}

/**
 * A course whose lap is a circuit: the builder bends the road, by the least that does it, until
 * the end of the lap meets its start (`close.ts`). Only a circuit can be raced over several laps.
 */
export interface Loop {
  /** A stretch (lap metres, from and to) kept exactly as the road data gives it. */
  readonly hold?: readonly [number, number];
}

export interface CourseDefinition {
  readonly id: CourseId;
  readonly labels: CourseLabels;
  readonly start: StartConfig;
  readonly lesson: LessonConfig;
  readonly laps: number;
  /** The lap closes on itself; absent means the road runs from a start to an end somewhere else. */
  readonly loop?: Loop;
  /** The winds a race on this course can have; the race seed picks one. Calm only: no wind. */
  readonly winds: readonly WindOption[];
  /** Contiguous from 0; the last one ends where a lap ends. */
  readonly sectors: readonly SectorConfig[];
  readonly pieces: readonly SetPiece[];
  /** The fade of the catch-up help through the lap; absent means full help everywhere. */
  readonly taper?: HelpTaper;
  /** The wild cards a race on this course draws at the title (see `wild.ts`); absent means none. */
  readonly wild?: WildData;
  /**
   * The bunch races tactically on this course (B4): the race keeps the move and the riders may
   * answer it. Absent: it does not, and the race is exactly as it was before tactics (the slice).
   */
  readonly tactics?: boolean;
  /**
   * Where the computer riders' decisive attacks are placed (their script's "kom" mark), when that
   * is not the first KOM: a course whose finish stands on its big climb names the finish.
   * Absent, or naming a piece the course does not have: the earliest KOM, as always.
   */
  readonly decisive?: Landmark;
  /** Reservoirs and lakes beside the road, drawn as scenery; absent means none. */
  readonly water?: readonly Lake[];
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
    labels: Object.freeze({
      ...course.labels,
      choice: Object.freeze({
        ...course.labels.choice,
        ...(course.labels.choice.longer && {
          longer: Object.freeze({ ...course.labels.choice.longer }),
        }),
      }),
      card: Object.freeze({ ...course.labels.card }),
      ...(course.labels.event && { event: Object.freeze({ ...course.labels.event }) }),
      ...(course.labels.about && { about: Object.freeze({ ...course.labels.about }) }),
    }),
    start: Object.freeze({ ...course.start }),
    lesson: Object.freeze({ ...course.lesson }),
    winds: Object.freeze(
      course.winds.map((o) => Object.freeze({ ...o, wind: Object.freeze({ ...o.wind }) })),
    ),
    sectors: Object.freeze(course.sectors.map((s) => Object.freeze({ ...s }))),
    pieces: Object.freeze(course.pieces.map((p) => Object.freeze({ ...p }))),
    ...(course.loop && {
      loop: Object.freeze({
        ...(course.loop.hold && { hold: Object.freeze([...course.loop.hold] as const) }),
      }),
    }),
    ...(course.wild && {
      wild: Object.freeze({
        surprise: Object.freeze(course.wild.surprise.map((s) => Object.freeze({ ...s }))),
        musette: Object.freeze({ ...course.wild.musette }),
      }),
    }),
    ...(course.water && {
      water: Object.freeze(
        course.water.map((l) =>
          Object.freeze({
            ...l,
            shore: Object.freeze(l.shore.map((r) => Object.freeze([...r] as const))),
          }),
        ),
      ),
    }),
    ...(course.decisive && { decisive: Object.freeze({ ...course.decisive }) }),
    ...(course.taper && {
      taper: Object.freeze({
        fullUntil: Object.freeze({ ...course.taper.fullUntil }),
        zeroAt: Object.freeze({ ...course.taper.zeroAt }),
      }),
    }),
  });
}

export function lapLength(course: CourseDefinition): number {
  return (course.sectors[course.sectors.length - 1] as SectorConfig).gameEnd;
}

/** The road under the whole race, whole laps: where the road a race is drawn and timed on ends, which is not where the line stands. */
export function roadLength(course: CourseDefinition): number {
  return course.laps * lapLength(course);
}

/**
 * Race distance from the first start to the line of the final lap. The line need not stand at the
 * end of the lap (on the full lap it is 460 m short of town): every lap but the last is ridden whole.
 */
export function raceDistance(course: CourseDefinition): number {
  return finishLine(course).at;
}

/**
 * The lap a rider at race distance `s` is on, from 1. A lap ends where the line stands, so it is
 * the number of times the line has been crossed, plus one; the last lap holds everything past it.
 */
export function lapNumber(course: CourseDefinition, s: number): number {
  const line = (pieces(course, 'finish')[0] as Finish).at;
  const crossed = s < line ? 0 : Math.floor((s - line) / lapLength(course)) + 1;
  return Math.min(course.laps, crossed + 1);
}

/** Where a landmark stands, in lap metres. Throws on a piece or mark the course does not have. */
export function landmarkAt(course: CourseDefinition, { piece, mark }: Landmark): number {
  const found = course.pieces.find((p) => p.id === piece);
  if (!found) throw new RangeError(`course: taper names "${piece}", which is not a piece`);
  const at = (found as unknown as Record<string, unknown>)[mark ?? 'at'];
  if (typeof at !== 'number') {
    throw new RangeError(`course: taper needs a mark for "${piece}" (it has no ${mark ?? 'at'})`);
  }
  return at;
}

const tapers = new WeakMap<CourseDefinition, readonly [number, number]>();

/**
 * The share of the catch-up help a rider at race distance `s` gets, 0 to 1: the course's taper
 * read at the rider's own position, the same for every rider. Exactly 1 where help is full.
 */
export function helpTaper(course: CourseDefinition, s: number): number {
  if (!course.taper) return 1;
  let ends = tapers.get(course);
  if (!ends) {
    ends = [landmarkAt(course, course.taper.fullUntil), landmarkAt(course, course.taper.zeroAt)];
    tapers.set(course, ends);
  }
  const length = lapLength(course);
  const finalLap = (course.laps - 1) * length;
  if (s < finalLap) return 1;
  const [full, zero] = ends;
  const here = s - finalLap;
  if (here <= full) return 1;
  if (here >= zero) return 0;
  return (zero - here) / (zero - full);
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
    case 'pad':
      return { ...p, from: p.from + by, to: p.to + by } as PieceOf<K>;
    default:
      return { ...p, at: p.at + by } as PieceOf<K>;
  }
}

/** Every showing of every kind, lap by lap, in race distance. */
export type OccurrenceIndex = { readonly [K in PieceKind]: readonly Occurrence<K>[] };

const cache = new WeakMap<CourseDefinition, OccurrenceIndex>();
let lastCourse: CourseDefinition | null = null;
let lastIndex: OccurrenceIndex | null = null;

function build(course: CourseDefinition): OccurrenceIndex {
  const length = lapLength(course);
  const list = <K extends PieceKind>(kind: K): readonly Occurrence<K>[] => {
    const first = FINAL_LAP_ONLY.has(kind) ? course.laps - 1 : 0;
    const out: Occurrence<K>[] = [];
    for (let lap = first; lap < course.laps; lap++) {
      for (const piece of pieces(course, kind)) {
        out.push({ ...shifted(piece, lap * length), occurrence: `${piece.id}#${lap}`, lap });
      }
    }
    return out;
  };
  const index: OccurrenceIndex = {
    feed: list('feed'),
    kom: list('kom'),
    kite: list('kite'),
    bales: list('bales'),
    pad: list('pad'),
    prime: list('prime'),
    cup: list('cup'),
    finish: list('finish'),
  };
  cache.set(course, index);
  return index;
}

/** All of a course's showings at once: take it once per step, not once per question. */
export function occurrenceIndex(course: CourseDefinition): OccurrenceIndex {
  // Nearly every question in a race is about the same course: remember the last one asked.
  if (course === lastCourse && lastIndex) return lastIndex;
  lastIndex = cache.get(course) ?? build(course);
  lastCourse = course;
  return lastIndex;
}

/** Every showing of a kind over the whole race, lap by lap, in race distance. */
export function occurrences<K extends PieceKind>(
  course: CourseDefinition,
  kind: K,
): readonly Occurrence<K>[] {
  return occurrenceIndex(course)[kind];
}

/**
 * The lap whose showing of a lap-position `mark` is nearest race distance `s` (a thing that
 * stands on the road once a lap: a cup). Before the first lap and past the last it is the
 * first and last.
 */
export function nearestLap(course: CourseDefinition, mark: number, s: number): number {
  if (course.laps === 1) return 0;
  const lap = Math.round((s - mark) / lapLength(course));
  return lap < 0 ? 0 : lap > course.laps - 1 ? course.laps - 1 : lap;
}

/**
 * Race distance of the first showing of a lap-position `mark` that is still ahead of `s`, or
 * Infinity when none is: the frame to compare a cup's `s` in, with a rider's.
 */
export function nextShowingAhead(course: CourseDefinition, mark: number, s: number): number {
  if (mark > s) return mark;
  if (course.laps === 1) return Infinity;
  const length = lapLength(course);
  const lap = Math.floor((s - mark) / length) + 1;
  return lap < course.laps ? mark + lap * length : Infinity;
}

/** Where a showing is met on the road: a feed zone at its hand-up, bales and pads where they begin. */
export function anchor(o: Occurrence): number {
  return o.kind === 'feed' ? o.handUp : o.kind === 'bales' || o.kind === 'pad' ? o.from : o.at;
}

/** The pad showing a rider at race distance `s` is on (its ends included), or null. */
export function padAt(course: CourseDefinition, s: number): Occurrence<'pad'> | null {
  for (const pad of occurrences(course, 'pad')) if (s >= pad.from && s <= pad.to) return pad;
  return null;
}

/** The first showing of a kind still ahead of race distance `s`, or undefined. */
export function nextAhead<K extends PieceKind>(
  course: CourseDefinition,
  kind: K,
  s: number,
): Occurrence<K> | undefined {
  return occurrences(course, kind).find((o) => anchor(o) > s);
}

/** The first showing of a kind; a course without one is an error here, not a zero. */
export function firstOccurrence<K extends PieceKind>(
  course: CourseDefinition,
  kind: K,
): Occurrence<K> {
  const first = occurrences(course, kind)[0];
  if (!first) throw new RangeError(`course has no ${kind}`);
  return first;
}

/** The stretch of the real loop a lap covers, real metres: the first sector's start to the last's end. */
export function realSpan(course: CourseDefinition): readonly [number, number] {
  const first = course.sectors[0];
  const last = course.sectors[course.sectors.length - 1];
  if (!first || !last) throw new RangeError('course has no sectors');
  return [first.realStartM, last.realEndM];
}

/** The line a race is won at: the finish of the final lap (the same place on the road on every lap). */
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
  const { start, lesson } = course;
  if (!(start.legs > 0 && start.legs <= 1)) {
    throw new RangeError('course: start legs must be above 0 and at most 1');
  }
  if (![start.speed, start.leaderS, start.rowGap].every((v) => Number.isFinite(v) && v >= 0)) {
    throw new RangeError(
      'course: the start speed, leader place and row gap must be numbers, not below 0',
    );
  }
  for (const mark of [lesson.freeUntil, lesson.quietUntil]) {
    if (!Number.isFinite(mark) || mark < 0 || mark > length) {
      throw new RangeError(`course: the lesson must lie within one lap (0 to ${length})`);
    }
  }
  if (
    course.winds.length === 0 ||
    course.winds.some((o) => !(o.weight > 0) || !(o.wind.speed >= 0))
  ) {
    throw new RangeError('course: list at least one wind, each with a weight above 0 and a speed');
  }
  const hold = course.loop?.hold;
  if (hold && !(hold[0] >= 0 && hold[0] <= hold[1] && hold[1] <= length)) {
    throw new RangeError(`course: the held stretch must lie within one lap (0 to ${length})`);
  }
  const ids = new Set<string>();
  for (const piece of course.pieces) {
    if (ids.has(piece.id)) throw new RangeError(`course: piece id "${piece.id}" is used twice`);
    ids.add(piece.id);
    const marks =
      piece.kind === 'feed'
        ? [piece.start, piece.handUp, piece.end]
        : piece.kind === 'bales' || piece.kind === 'pad'
          ? [piece.from, piece.to]
          : [piece.at];
    if (marks.some((m) => !Number.isFinite(m) || m < 0 || m > length)) {
      throw new RangeError(`course: piece "${piece.id}" must lie within one lap (0 to ${length})`);
    }
    if (marks.some((m, i) => i > 0 && m < (marks[i - 1] as number))) {
      throw new RangeError(`course: piece "${piece.id}" has its marks out of order`);
    }
  }
  if (course.taper) {
    const full = landmarkAt(course, course.taper.fullUntil);
    const zero = landmarkAt(course, course.taper.zeroAt);
    if (!(full < zero)) throw new RangeError('course: the taper must fall after it is full');
  }
  for (const lake of course.water ?? []) {
    const what = `course: water "${lake.id}"`;
    if (lake.side !== 'left' && lake.side !== 'right') {
      throw new RangeError(`${what} needs a side, left or right`);
    }
    if (!(lake.from >= 0 && lake.from < lake.to && lake.to <= length)) {
      throw new RangeError(`${what} must lie within one lap (0 to ${length}), from before to`);
    }
    let last = -Infinity;
    for (const [at, near, far] of lake.shore) {
      if (!(at >= lake.from && at <= lake.to && at > last)) {
        throw new RangeError(`${what} has its shore rows off the stretch or not in order`);
      }
      if (!(near >= 0 && far > near)) {
        throw new RangeError(`${what} needs the far shore beyond the near one`);
      }
      last = at;
    }
  }
  if (course.decisive) {
    const { piece, mark } = course.decisive;
    const found = course.pieces.find((p) => p.id === piece) as Record<string, unknown> | undefined;
    if (!found || typeof found[mark ?? 'at'] !== 'number') {
      throw new RangeError(
        `course: decisive names "${piece}"${mark ? ` (${mark})` : ''}, which the course does not have`,
      );
    }
  }
  if (pieces(course, 'finish').length !== 1) {
    throw new RangeError('course: exactly one finish is required');
  }
  const finish = pieces(course, 'finish')[0] as Finish;
  for (const kite of pieces(course, 'kite')) {
    if (!(kite.at < finish.at)) {
      throw new RangeError(`course: kite "${kite.id}" must stand before the finish`);
    }
  }
}
