import type { RingShape } from '../courseRing/courseRing';
import type { SetPiece } from '../track/course';

/**
 * The hand-written course file (`courses-src/<id>/course.json`): the facts a person read off
 * the organizer's pages, each with a source note, and the hand touches anchored to named features.
 */
export type SectionKind = 'rolling' | 'descent' | 'climb' | 'false-flat' | 'kicker';
export const SECTION_KINDS: readonly SectionKind[] = [
  'rolling',
  'descent',
  'climb',
  'false-flat',
  'kicker',
];

export interface Sourced {
  /** A key of `sources`. */
  readonly source: string;
}
export interface Section extends Sourced {
  readonly id: string;
  readonly name: string;
  readonly from: number;
  readonly to: number;
  readonly kind: SectionKind;
  readonly note?: string;
}
export type ClimbRank = 'decisive' | 'named' | 'kicker';
export const CLIMB_RANKS: readonly ClimbRank[] = ['decisive', 'named', 'kicker'];

export interface Climb extends Sourced {
  readonly id: string;
  readonly name: string;
  readonly foot: number;
  readonly summit: number;
  /** The decisive climb: the KOM stands at its top. */
  readonly main?: boolean;
  /** How much of a race the climb is: sets the floor on its game length. Absent: named. */
  readonly rank?: ClimbRank;
  /** A hand-set game length for the climb's sector, which replaces the density and the floor. */
  readonly gameLengthM?: number;
  readonly note?: string;
}
export interface Landmark extends Sourced {
  readonly id: string;
  readonly name: string;
  readonly at: number;
  readonly note?: string;
}
/** A marked turn at a road junction: a corner whatever angle the route measures. */
export interface Junction extends Sourced {
  readonly id: string;
  readonly name: string;
  readonly at: number;
  readonly note?: string;
}
export interface Place extends Sourced {
  readonly name: string;
  readonly at: number;
}
export interface EventCard extends Sourced {
  readonly name: string;
  readonly promoter: string;
  /** Defaults to "the"; an empty string omits the article. */
  readonly promoterArticle?: string;
  readonly dedication?: string;
  readonly place: string;
  readonly since: string;
  readonly link: string;
}

/** A hand touch. It names a feature and an offset in game metres; metres are resolved last. */
export type Override =
  | {
      readonly op: 'place';
      readonly piece: { readonly kind: 'cup' | 'prime'; readonly id: string; readonly d?: number };
      readonly anchor: string;
      readonly offset?: number;
      readonly note: string;
    }
  | {
      readonly op: 'move';
      readonly id: string;
      readonly anchor: string;
      readonly offset?: number;
      readonly note: string;
    }
  | { readonly op: 'remove'; readonly id: string; readonly note: string };

/** A shipped course, written down for the proof run: what the draft is compared with. */
export interface Shipped {
  readonly sectors: readonly {
    readonly name: string;
    readonly gameStart: number;
    readonly gameEnd: number;
    readonly realStartM: number;
    readonly realEndM: number;
    readonly turnScale: number;
    readonly maxCurvature: number;
    readonly gradeScale: number;
    readonly maxGrade: number;
    readonly musicLift: number;
  }[];
  readonly pieces: readonly SetPiece[];
}

/**
 * A body of open water beside the road, from a map outline: the stretch of route it lies along,
 * the side, and at places along it how far the near and the far shore are from the road. Every
 * length is in route metres, whatever the file's units.
 */
export interface Water extends Sourced {
  readonly id: string;
  readonly name: string;
  readonly side: 'left' | 'right';
  readonly from: number;
  readonly to: number;
  /** [route metre, metres to the near shore, metres to the far shore], in route order. */
  readonly shore: readonly (readonly [number, number, number])[];
  readonly note?: string;
}

export interface CompareNote {
  readonly about: string;
  readonly verdict: 'rule' | 'hand touch' | 'ok';
  readonly note: string;
}

export interface CourseSource {
  readonly schema: 1;
  readonly kind?: 'road' | 'criterium';
  readonly shape?: RingShape;
  readonly id: string;
  readonly units: 'miles' | 'meters';
  readonly sources: Readonly<Record<string, string>>;
  readonly route: Sourced & {
    readonly file: string;
    readonly track?: string;
    readonly lapLength: number;
    readonly direction: string;
    readonly closed: boolean;
  };
  readonly start: Place;
  readonly finish: Place;
  readonly feedZone: Place;
  readonly sections: readonly Section[];
  readonly climbs: readonly Climb[];
  readonly landmarks: readonly Landmark[];
  /** Turns the course file marks as junctions; none if it marks none. */
  readonly junctions: readonly Junction[];
  readonly event: EventCard;
  readonly overrides: readonly Override[];
  /** Lakes and reservoirs beside the road; none if the file has none. */
  readonly water: readonly Water[];
  readonly shipped?: Shipped;
  readonly compareNotes?: readonly CompareNote[];
}

type Obj = Record<string, unknown>;

function fail(what: string): never {
  throw new RangeError(`course.json: ${what}`);
}

function obj(v: unknown, what: string): Obj {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) fail(`${what} must be an object`);
  return v as Obj;
}
function list(v: unknown, what: string): Obj[] {
  if (!Array.isArray(v)) fail(`${what} must be a list`);
  return v.map((e, i) => obj(e, `${what}[${i}]`));
}
function str(o: Obj, key: string, what: string): string {
  const v = o[key];
  if (typeof v !== 'string' || v === '') fail(`${what} needs a "${key}" text`);
  return v;
}
function num(o: Obj, key: string, what: string): number {
  const v = o[key];
  if (typeof v !== 'number' || !Number.isFinite(v)) fail(`${what} needs a "${key}" number`);
  return v;
}

/** Throws on a course file the compiler could not make sense of; returns it typed. */
export function parseSource(raw: unknown): CourseSource {
  const src = obj(raw, 'the file');
  if (src['schema'] !== 1) fail('schema must be 1');
  const units = src['units'];
  if (units !== 'miles' && units !== 'meters') fail('units must be "miles" or "meters"');
  if (src['kind'] !== undefined && !['road', 'criterium'].includes(String(src['kind'])))
    fail('invalid course kind');
  if (
    src['shape'] !== undefined &&
    !['loop', 'out-and-back', 'point-to-point'].includes(String(src['shape']))
  )
    fail('invalid course shape');
  if (src['kind'] === 'criterium' && src['shape'] !== 'loop') fail('a criterium needs loop shape');
  const closed = obj(src['route'], 'route')['closed'];
  if (src['shape'] !== undefined && closed !== (src['shape'] !== 'point-to-point'))
    fail('shape and route.closed disagree');
  const sources = obj(src['sources'], 'sources');
  const lap = num(obj(src['route'], 'route'), 'lapLength', 'route');
  const sourced = (o: Obj, what: string): void => {
    const key = str(o, 'source', what);
    if (typeof sources[key] !== 'string')
      fail(`${what} cites source "${key}", which sources does not list`);
  };
  sourced(obj(src['route'], 'route'), 'route');
  for (const key of ['start', 'finish', 'feedZone', 'event'] as const)
    sourced(obj(src[key], key), key);
  const within = (v: number, what: string): void => {
    if (!(v >= 0 && v <= lap)) fail(`${what} must lie within the lap (0 to ${lap})`);
  };
  for (const key of ['start', 'finish', 'feedZone'] as const) {
    within(num(obj(src[key], key), 'at', key), key);
  }

  const sections = list(src['sections'], 'sections');
  let cursor = 0;
  for (const s of sections) {
    const id = str(s, 'id', 'a section');
    sourced(s, `section "${id}"`);
    const kind = s['kind'];
    if (!SECTION_KINDS.includes(kind as SectionKind))
      fail(`section "${id}" has kind "${String(kind)}"`);
    if (num(s, 'from', `section "${id}"`) !== cursor)
      fail(`section "${id}" must start where the one before ends (${cursor})`);
    cursor = num(s, 'to', `section "${id}"`);
    if (!(cursor > (s['from'] as number))) fail(`section "${id}" ends before it starts`);
  }
  if (cursor !== lap) fail(`the sections must reach the end of the lap (${lap}), not ${cursor}`);

  const climbs = list(src['climbs'], 'climbs');
  for (const c of climbs) {
    const id = str(c, 'id', 'a climb');
    sourced(c, `climb "${id}"`);
    within(num(c, 'foot', `climb "${id}"`), `climb "${id}" foot`);
    within(num(c, 'summit', `climb "${id}"`), `climb "${id}" summit`);
    if (c['rank'] !== undefined && !CLIMB_RANKS.includes(c['rank'] as ClimbRank))
      fail(`climb "${id}" has rank "${String(c['rank'])}"; use decisive, named or kicker`);
    if (c['gameLengthM'] !== undefined) {
      const g = c['gameLengthM'];
      if (typeof g !== 'number' || !(g > 0) || g % 5 !== 0)
        fail(`climb "${id}" needs a "gameLengthM" that is a positive multiple of 5`);
    }
  }
  if (climbs.length > 0 && climbs.filter((c) => c['main'] === true).length !== 1)
    fail('exactly one climb must be the main climb');
  for (const l of list(src['landmarks'], 'landmarks')) {
    const id = str(l, 'id', 'a landmark');
    sourced(l, `landmark "${id}"`);
    within(num(l, 'at', `landmark "${id}"`), `landmark "${id}"`);
  }
  for (const j of list(src['junctions'] ?? [], 'junctions')) {
    const id = str(j, 'id', 'a junction');
    str(j, 'name', `junction "${id}"`);
    sourced(j, `junction "${id}"`);
    within(num(j, 'at', `junction "${id}"`), `junction "${id}"`);
  }
  const event = obj(src['event'], 'event');
  const dedication = event['dedication'];
  if (
    dedication !== undefined &&
    (typeof dedication !== 'string' || dedication.trim() === '' || [...dedication].length > 80)
  )
    fail('event dedication must be non-empty text of at most 80 characters');
  for (const key of ['name', 'promoter', 'place']) str(event, key, 'event');
  if (
    event['promoterArticle'] !== undefined &&
    event['promoterArticle'] !== '' &&
    event['promoterArticle'] !== 'the'
  )
    fail('event promoterArticle must be "the" or empty');
  // A proof course may have no date or link to give; the review sheet leaves them out.
  for (const key of ['since', 'link'])
    if (typeof event[key] !== 'string') fail(`event needs a "${key}" text`);
  list(src['overrides'] ?? [], 'overrides');
  for (const w of list(src['water'] ?? [], 'water')) {
    const id = str(w, 'id', 'a body of water');
    const what = `water "${id}"`;
    str(w, 'name', what);
    sourced(w, what);
    if (w['side'] !== 'left' && w['side'] !== 'right') fail(`${what} needs a side, left or right`);
    const [from, to] = [num(w, 'from', what), num(w, 'to', what)];
    if (!(to > from)) fail(`${what} ends before it starts`);
    if (!Array.isArray(w['shore']) || w['shore'].length < 2)
      fail(`${what} needs a shore of two rows or more`);
    let last = -Infinity;
    for (const [i, row] of (w['shore'] as unknown[]).entries()) {
      const r = row as unknown[];
      if (
        !Array.isArray(r) ||
        r.length !== 3 ||
        !r.every((v) => typeof v === 'number' && Number.isFinite(v))
      ) {
        fail(`${what} shore row ${i} must be three numbers (route metre, near shore, far shore)`);
      }
      const [m, near, far] = r as [number, number, number];
      if (m < from || m > to) fail(`${what} shore row ${i} lies off its stretch`);
      if (m <= last) fail(`${what} shore rows must be in order`);
      if (!(near >= 0)) fail(`${what} shore row ${i} has a near shore below 0`);
      if (!(far > near)) fail(`${what} shore row ${i}: the far shore must be beyond the near one`);
      last = m;
    }
  }
  return { overrides: [], junctions: [], water: [], ...src } as unknown as CourseSource;
}

/** The facts in real route metres, with every named feature a hand touch may anchor to. */
export interface Facts {
  readonly id: string;
  readonly lapM: number;
  readonly startM: number;
  readonly finishM: number;
  readonly feedM: number;
  readonly sections: readonly {
    id: string;
    name: string;
    kind: SectionKind;
    fromM: number;
    toM: number;
  }[];
  readonly climbs: readonly {
    id: string;
    name: string;
    footM: number;
    summitM: number;
    main: boolean;
    rank: ClimbRank;
    gameLengthM?: number;
  }[];
  readonly landmarks: readonly { id: string; name: string; atM: number }[];
  readonly junctions: readonly { id: string; name: string; atM: number }[];
  /** Named places along the lap, real metres: "finish", "climb:papa-bear:foot", "section:mama-bear:end". */
  readonly features: Readonly<Record<string, number>>;
}

/**
 * Miles are the organizer's, the route is the measured file: the miles are stretched over the
 * route's own length, so the lap ends where the route does. Metres pass through unchanged.
 */
export function resolveFacts(src: CourseSource, routeLengthM: number): Facts {
  const lapM = src.units === 'miles' ? routeLengthM : src.route.lapLength;
  const k = src.units === 'miles' ? routeLengthM / src.route.lapLength : 1;
  const m = (v: number): number =>
    src.units === 'miles' && v === src.route.lapLength ? lapM : v * k;
  const sections = src.sections.map((s) => ({
    id: s.id,
    name: s.name,
    kind: s.kind,
    fromM: m(s.from),
    toM: m(s.to),
  }));
  const climbs = src.climbs.map((c) => ({
    id: c.id,
    name: c.name,
    footM: m(c.foot),
    summitM: m(c.summit),
    main: c.main === true,
    rank: c.rank ?? 'named',
    ...(c.gameLengthM !== undefined && { gameLengthM: c.gameLengthM }),
  }));
  const landmarks = src.landmarks.map((l) => ({ id: l.id, name: l.name, atM: m(l.at) }));
  const junctions = src.junctions.map((j) => ({ id: j.id, name: j.name, atM: m(j.at) }));
  const features: Record<string, number> = {
    start: m(src.start.at),
    finish: m(src.finish.at),
    feed: m(src.feedZone.at),
  };
  for (const s of sections) {
    features[`section:${s.id}:start`] = s.fromM;
    features[`section:${s.id}:end`] = s.toM;
  }
  for (const c of climbs) {
    features[`climb:${c.id}:foot`] = c.footM;
    features[`climb:${c.id}:summit`] = c.summitM;
  }
  for (const l of landmarks) features[`landmark:${l.id}`] = l.atM;
  for (const j of junctions) features[`junction:${j.id}`] = j.atM;
  return {
    id: src.id,
    lapM,
    startM: features['start'] as number,
    finishM: features['finish'] as number,
    feedM: features['feed'] as number,
    sections,
    climbs,
    landmarks,
    junctions,
    features,
  };
}
