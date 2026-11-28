import { GAME } from '../game/config';
import type { Rider } from '../game/types';
import { occurrences } from '../track/course';
import type { CourseId } from '../track/course';
import type { Wind } from '../sim';
import { drawWild, NO_WILD, type Wild } from '../track/wild';
import type { PersonaId } from './personas';
import { courseTrack, playRace } from './play';

/**
 * Goal B3, "something to decide" (ruling 5): the places on the lap where a rider has something to
 * choose, and the gaps between them as the rider rides them. A decision point is one of
 * - `cup`: a cup's place;
 * - `pad`: a pad's start, but only for a rider that carries a boost at that moment;
 * - `prime-bell`: a prime's announcement, when its `primeAhead` event fires (the leader reaches
 *   `GAME.prime.announce` metres out, whoever the rider is and wherever they are);
 * - `prime`: a prime's line;
 * - `feed`: the feed zone's start;
 * - `surprise-bell` and `surprise-prime`: the same two for the race's surprise prime, present only in a
 *   race that drew one (the bell is a decision at the moment it rings);
 * - `kom`, `bales` (a row's start) and `kite`.
 * The crosswind banner is not one: it fires within seconds of the start.
 */
export type PointKind =
  | 'cup'
  | 'pad'
  | 'prime-bell'
  | 'prime'
  | 'surprise-bell'
  | 'surprise-prime'
  | 'feed'
  | 'kom'
  | 'bales'
  | 'kite';
export const POINT_KINDS: readonly PointKind[] = [
  'cup',
  'pad',
  'prime-bell',
  'prime',
  'surprise-bell',
  'surprise-prime',
  'feed',
  'kom',
  'bales',
  'kite',
];

export interface Point {
  readonly kind: PointKind;
  readonly id: string;
  /** Where on the road, m. */
  readonly at: number;
}

/** The decision points of a course, in road order. */
export function decisionPoints(course: CourseId = 'winters', wild: Wild = NO_WILD): Point[] {
  const { course: def } = courseTrack(course);
  const out: Point[] = [];
  for (const c of occurrences(def, 'cup')) out.push({ kind: 'cup', id: c.id, at: c.at });
  for (const p of occurrences(def, 'pad')) out.push({ kind: 'pad', id: p.id, at: p.from });
  for (const p of occurrences(def, 'prime')) {
    out.push({ kind: 'prime-bell', id: p.id, at: p.at - GAME.prime.announce });
    out.push({ kind: 'prime', id: p.id, at: p.at });
  }
  if (wild.surprise !== null) {
    out.push({
      kind: 'surprise-bell',
      id: 'prime-surprise',
      at: wild.surprise - GAME.prime.announce,
    });
    out.push({ kind: 'surprise-prime', id: 'prime-surprise', at: wild.surprise });
  }
  for (const f of occurrences(def, 'feed')) out.push({ kind: 'feed', id: f.id, at: f.start });
  for (const k of occurrences(def, 'kom')) out.push({ kind: 'kom', id: k.id, at: k.at });
  for (const b of occurrences(def, 'bales')) out.push({ kind: 'bales', id: b.id, at: b.from });
  for (const k of occurrences(def, 'kite')) out.push({ kind: 'kite', id: k.id, at: k.at });
  return out.sort((a, b) => a.at - b.at);
}

export interface Gap {
  /** What the gap starts at and ends at ('start' and 'finish' at the ends). */
  readonly from: string;
  readonly to: string;
  readonly seconds: number;
}

export interface Lap {
  readonly seed: number;
  readonly wind: string;
  /** Race clock of each decision point the rider met, road order. */
  readonly met: readonly { readonly label: string; readonly t: number }[];
  readonly finish: number;
  readonly gaps: readonly Gap[];
  readonly longest: Gap;
}

/** The gaps between the times in `met`, from 0 to `finish`, first and last included. */
export function gapsBetween(
  met: readonly { readonly label: string; readonly t: number }[],
  finish: number,
): Gap[] {
  const stops = [{ label: 'start', t: 0 }, ...met, { label: 'finish', t: finish }];
  return stops.slice(1).map((stop, i) => {
    const before = stops[i]!;
    return { from: before.label, to: stop.label, seconds: stop.t - before.t };
  });
}

export interface LapOptions {
  readonly seed: number;
  readonly wind: Wind;
  readonly persona?: PersonaId;
  readonly course?: CourseId;
  /** The race's wild cards: named, or (absent) drawn from the seed as the title and `playRace` do. */
  readonly wild?: Wild;
  /** Kinds of decision point left out of the measure (a control). */
  readonly without?: readonly PointKind[];
}

/** One lap of a persona (the competent rider by default), with the gaps between decision points. */
export function lap({
  seed,
  wind,
  persona = 'competent',
  course = 'winters',
  without = [],
  wild,
}: LapOptions): Lap {
  const { course: def } = courseTrack(course);
  const drawn = wild ?? drawWild(def.wild, seed);
  const all = decisionPoints(course, drawn).filter((p) => !without.includes(p.kind));
  // A bell is met when it rings (the event), not when the rider reaches the same place on the road.
  const isBell = (p: Point): boolean => p.kind === 'prime-bell' || p.kind === 'surprise-bell';
  const points = all.filter((p) => !isBell(p));
  const bells = all.filter(isBell);
  const met: { label: string; t: number }[] = [];
  let next = 0;
  let finish = Infinity;
  playRace({
    seed,
    course,
    persona,
    wind,
    wild: drawn,
    onStep: (_before, after) => {
      for (const e of after.events) {
        if (e.type !== 'primeAhead') continue;
        const id = e.occurrence.split('#')[0];
        const bell = bells.find((p) => p.id === id);
        if (bell)
          met.push({ label: `${bell.kind} ${bell.id} ${Math.round(bell.at)}`, t: after.time });
      }
      const me = after.riders[0] as Rider;
      if (me.finishTime !== null) {
        finish = Math.min(finish, me.finishTime);
        return;
      }
      while (next < points.length && me.s >= (points[next] as Point).at) {
        const p = points[next++] as Point;
        // A pad is a decision only for a rider who carries a boost as it reaches it.
        if (p.kind === 'pad' && me.effort.matches === 0) continue;
        met.push({ label: `${p.kind} ${p.id} ${Math.round(p.at)}`, t: after.time });
      }
    },
  });
  met.sort((a, b) => a.t - b.t);
  const gaps = gapsBetween(met, finish);
  const longest = gaps.reduce((a, b) => (b.seconds > a.seconds ? b : a));
  return { seed, wind: `${wind.from}/${wind.speed}`, met, finish, gaps, longest };
}
