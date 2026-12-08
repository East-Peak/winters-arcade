import { HUMAN_PERSONAS, PERSONAS, type PersonaId } from '../lab/personas';
import type { IncidentKind } from '../lab/incidents';
import { occurrences, type CourseId } from '../track/course';
import { courseDefinition } from '../track/courses';
import type { Wind } from '../sim';
import type { Wild } from '../track/wild';
import type { GoldenSet } from './store';

/** Who the field is: the shipped ROSTER, or the lab's seeded variation of it. */
export type RosterSpec = 'default' | { readonly varied: number };

/** The player is a lab persona (its own seeded stream), or a named script from scripts.ts. */
export type PlayerSpec =
  { readonly persona: PersonaId; readonly seed: number } | { readonly script: ScriptId };

/** Where a script is, if it was put anywhere other than the start line. */
export interface Placement {
  /** Roster index. */
  readonly rider: number;
  readonly s?: number;
  readonly d?: number;
  readonly v?: number;
  /** Boosts in hand (the carry limit is 5). */
  readonly matches?: number;
}

/** A pick-up put somewhere else: the race carries its own, so a fixture can lay them out. */
export interface PickupPlacement {
  /** Index into `GAME.pickups.at`. */
  readonly index: number;
  readonly s: number;
  readonly d: number;
}

export type ScriptId = 'line-hog';

export interface Fixture {
  readonly id: string;
  /** Which course the race is ridden on. */
  readonly course: CourseId;
  /** What the fixture is for, in a line. */
  readonly about: string;
  readonly roster: RosterSpec;
  readonly player: PlayerSpec;
  /** The wind the race is ridden in: named, never drawn. Calm when absent. */
  readonly wind?: Wind;
  /** The wild cards of the race (the surprise prime's place, the musette's bag): named, never drawn. None when absent. */
  readonly wild?: Wild;
  /** Riders moved from their rolling-start place before the first step. */
  readonly placements?: readonly Placement[];
  readonly pickups?: readonly PickupPlacement[];
  /** An AI rider's scripted attack points, instead of the roster's. */
  readonly attackPoints?: readonly { readonly rider: number; readonly at: readonly number[] }[];
  /** The lab's drop: the player is set back this many seconds at the summit or the red kite. */
  readonly drop?: { readonly seconds: number; readonly at: 'summit' | 'kite' };
  /** The lab's planned mistake, by the real rules (the competent bot's). */
  readonly incident?: IncidentKind;
  /**
   * A golden may not contain a projected finish or a timeout unless the fixture says so,
   * and why.
   */
  readonly allows?: {
    readonly projected?: readonly string[];
    readonly timedOut?: true;
    readonly reason: string;
  };
}

/** Every persona as the player: once on a varied field, once on the shipped roster. */
const personaFixtures = PERSONAS.flatMap((persona, i): Fixture[] => [
  {
    id: `${persona}-varied`,
    course: 'slice',
    about: `${persona} on a varied field`,
    roster: { varied: 100 + i },
    player: { persona, seed: 100 + i },
  },
  {
    id: `${persona}-default`,
    course: 'slice',
    about: `${persona} on the shipped roster`,
    roster: 'default',
    player: { persona, seed: 7 },
  },
]);

/** The four people the game is for get a third race, on another varied field. */
const humanFixtures = HUMAN_PERSONAS.map((persona, i): Fixture => ({
  id: `${persona}-varied-b`,
  course: 'slice',
  about: `${persona} on a second varied field`,
  roster: { varied: 200 + i },
  player: { persona, seed: 200 + i },
}));

/** Where the slice's first KOM is, read off the course. */
const TOP = (occurrences(courseDefinition('slice'), 'kom')[0] as { at: number }).at;

const dedicated: Fixture[] = [
  {
    id: 'collision-chain',
    course: 'slice',
    about:
      'four riders in one line, nose to tail, with the front one slowed: the three behind are held up in turn, front to back',
    roster: 'default',
    player: { persona: 'sit-in', seed: 1 },
    placements: [
      { rider: 1, s: 300, d: 1.8, v: 6 },
      { rider: 2, s: 297.6, d: 1.8, v: 17 },
      { rider: 3, s: 295.3, d: 1.8, v: 17 },
      { rider: 0, s: 293, d: 1.8, v: 17 },
    ],
  },
  {
    id: 'bale-crash-player',
    course: 'slice',
    about: 'the player rides into the first row of hay bales',
    roster: { varied: 301 },
    player: { persona: 'competent', seed: 301 },
    incident: 'bale',
  },
  {
    id: 'bale-crash-ai',
    course: 'slice',
    about:
      'an AI rider starts the descent already past the bale wall (no AI rider rides that wide by itself) and hits it',
    roster: 'default',
    player: { persona: 'competent', seed: 302 },
    placements: [{ rider: 3, s: 1300, d: 4.3, v: 20 }],
  },
  {
    id: 'bust',
    course: 'slice',
    about: 'the player crosses the yellow line under the ref once, is held, released and finishes',
    roster: { varied: 303 },
    player: { persona: 'competent', seed: 303 },
    incident: 'bust',
  },
  {
    id: 'disqualified',
    course: 'slice',
    about: 'the player stays over the line: three busts, and out of the race',
    roster: 'default',
    player: { script: 'line-hog' },
  },
  {
    id: 'dropped-at-summit',
    course: 'slice',
    about: 'the competent bot is set back four seconds at the summit',
    roster: { varied: 304 },
    player: { persona: 'competent', seed: 304 },
    drop: { seconds: 4, at: 'summit' },
  },
  {
    id: 'bottle-or-cup',
    course: 'slice',
    about:
      'a bottle-taker in its bottle approach with two cups in reach: the first cup wins the lane over the bottle',
    roster: 'default',
    player: { persona: 'sit-in', seed: 1 },
    // A rider up the road, off the cups' lines: the bottle-taker starts at the front of the grid,
    // and the rider leading the race leaves the cups (the cup rule). With twelve riders rider 6 shares the
    // front row, on the cups' side of the road and the quicker of the two, so it is put at the back of the
    // grid (a row behind rider 11 at 9 m, in the cups' lane): clear of every other rider by more than a bump.
    placements: [
      { rider: 2, s: 60, d: -1.5, v: 12 },
      { rider: 6, s: 5.6, d: 2.3 },
    ],
    pickups: [
      { index: 0, s: 40, d: 1.9 },
      { index: 1, s: 45, d: 1.5 },
    ],
  },
  {
    id: 'kom-and-pickup',
    course: 'slice',
    about:
      'an AI rider crosses the summit and rides through a cup in the same step: the kom, then the pickup, in one step',
    roster: 'default',
    player: { persona: 'sit-in', seed: 1 },
    // The cup rule leaves the cups only to a leader clear of the next rider by 0.3 s: rider 1 is put 2 m
    // behind (0.14 s), a lane away from the cup, so rider 2 is with the field and takes the cup.
    placements: [
      { rider: 2, s: TOP - 0.05, d: 2.0, v: 14, matches: 0 },
      { rider: 1, s: TOP - 2.05, d: 0.8, v: 14 },
    ],
    pickups: [{ index: 0, s: TOP + 0.5, d: 2.0 }],
  },
  {
    id: 'grab-and-windup',
    course: 'slice',
    about: 'an AI rider is handed a bottle and starts its wind-up in the same step',
    roster: 'default',
    player: { persona: 'sit-in', seed: 1 },
    placements: [{ rider: 1, s: 125, d: 2.5, v: 17 }],
    attackPoints: [{ rider: 1, at: [125] }],
  },
  {
    id: 'grab-at-carry-limit',
    course: 'slice',
    about: 'a bottle handed to a rider already carrying five boosts brings none',
    roster: 'default',
    player: { persona: 'sit-in', seed: 1 },
    placements: [{ rider: 2, s: 130, d: 2.5, v: 17, matches: 5 }],
  },
];

export const FIXTURES: readonly Fixture[] = [...personaFixtures, ...humanFixtures, ...dedicated];

/**
 * The full lap's net is small: enough to catch an accidental change, not a balance record. Four
 * people on varied and shipped fields, the rider who never steers, and the dedicated events
 * (a bust, a disqualification, the bales, a drop at the summit) on the long course.
 */
const CALM_RACES: readonly Fixture[] = [
  ...(['competent-default', 'casual-default'] as const).map((id, i): Fixture => ({
    id,
    course: 'winters',
    about: `${id.split('-')[0]} on the shipped roster, the whole lap`,
    roster: 'default',
    player: { persona: id.split('-')[0] as PersonaId, seed: 7 + i },
  })),
  ...(['competent', 'first-timer', 'expert', 'sit-in'] as const).map((persona, i): Fixture => ({
    id: `${persona}-varied`,
    course: 'winters',
    about: `${persona} on a varied field, the whole lap`,
    roster: { varied: 500 + i },
    player: { persona, seed: 500 + i },
  })),
  {
    id: 'bust',
    course: 'winters',
    about: 'the player crosses the yellow line under the ref once, is held, released and finishes',
    roster: { varied: 303 },
    player: { persona: 'competent', seed: 303 },
    incident: 'bust',
  },
  {
    id: 'disqualified',
    course: 'winters',
    about: 'the player stays over the line after the free lesson: three busts, and out of the race',
    roster: 'default',
    player: { script: 'line-hog' },
  },
  {
    id: 'bale-crash-player',
    course: 'winters',
    about: 'the player rides into the first row of hay bales',
    roster: { varied: 301 },
    player: { persona: 'competent', seed: 301 },
    incident: 'bale',
  },
  {
    id: 'dropped-at-summit',
    course: 'winters',
    about: 'the competent bot is set back four seconds at the summit',
    roster: { varied: 304 },
    player: { persona: 'competent', seed: 304 },
    drop: { seconds: 4, at: 'summit' },
  },
];

const PREVAILING: Wind = { from: 225, speed: 4 };
const STRONG: Wind = { from: 225, speed: 7 };
const NORTHERLY: Wind = { from: 0, speed: 4 };

/**
 * The full lap in the wind: each of the course's three winds, named, ridden by people and by the
 * shipped field, and the events that matter (a bust, the bales, a drop at the summit) in the
 * strong one. Recorded after calm was shown to reproduce the calm set exactly.
 */
const WIND_RACES: readonly Fixture[] = [
  {
    id: 'competent-prevailing',
    course: 'winters',
    about: 'competent on the shipped roster in the prevailing southwesterly',
    roster: 'default',
    player: { persona: 'competent', seed: 7 },
    wind: PREVAILING,
  },
  {
    id: 'competent-strong',
    course: 'winters',
    about: 'competent on the shipped roster in the strong southwesterly',
    roster: 'default',
    player: { persona: 'competent', seed: 8 },
    wind: STRONG,
  },
  {
    id: 'casual-northerly',
    course: 'winters',
    about: 'casual on the shipped roster in the northerly',
    roster: 'default',
    player: { persona: 'casual', seed: 9 },
    wind: NORTHERLY,
  },
  {
    id: 'expert-varied-prevailing',
    course: 'winters',
    about: 'expert on a varied field in the prevailing southwesterly',
    roster: { varied: 610 },
    player: { persona: 'expert', seed: 610 },
    wind: PREVAILING,
  },
  {
    id: 'first-timer-varied-strong',
    course: 'winters',
    about: 'first-timer on a varied field in the strong southwesterly',
    roster: { varied: 611 },
    player: { persona: 'first-timer', seed: 611 },
    wind: STRONG,
  },
  {
    id: 'sit-in-varied-northerly',
    course: 'winters',
    about: 'sit-in on a varied field in the northerly',
    roster: { varied: 612 },
    player: { persona: 'sit-in', seed: 612 },
    wind: NORTHERLY,
  },
  {
    id: 'bust-strong',
    course: 'winters',
    about: 'the player crosses the yellow line once in the strong southwesterly',
    roster: { varied: 613 },
    player: { persona: 'competent', seed: 613 },
    incident: 'bust',
    wind: STRONG,
  },
  {
    id: 'dropped-at-summit-prevailing',
    course: 'winters',
    about: 'the competent bot is set back four seconds at the summit, in the prevailing wind',
    roster: { varied: 614 },
    player: { persona: 'competent', seed: 614 },
    drop: { seconds: 4, at: 'summit' },
    wind: PREVAILING,
  },
];

/**
 * The wild cards the full lap's fixtures name, in turn (never drawn): every musette, and six
 * surprise places in all three stretches (Timm, the descent's run-out, the descent between its bales; the
 * valley's was closed when the line moved to 5,540). Fixture n takes
 * place n mod 6, so each of the 18 rides one of them.
 */
const WILD_CARDS: readonly Wild[] = [
  { surprise: 1800, musette: 'one' },
  { surprise: 4260, musette: 'legs' },
  { surprise: 3850, musette: 'two' },
  { surprise: 1700, musette: 'legs' },
  { surprise: 4240, musette: 'two' },
  { surprise: 3890, musette: 'one' },
];
const named = (list: readonly Fixture[], first: number): readonly Fixture[] =>
  list.map((f, i) => ({ ...f, wild: WILD_CARDS[(first + i) % WILD_CARDS.length] as Wild }));

export const WINTERS_CALM_FIXTURES: readonly Fixture[] = named(CALM_RACES, 0);
export const WINTERS_WIND_FIXTURES: readonly Fixture[] = named(WIND_RACES, CALM_RACES.length);

/** The full lap's whole set: calm, then each wind. One folder of goldens (winters-v4). */
export const WINTERS_FIXTURES: readonly Fixture[] = [
  ...WINTERS_CALM_FIXTURES,
  ...WINTERS_WIND_FIXTURES,
];

/** The fixtures a set of goldens is recorded for. */
export function fixturesFor(set: GoldenSet): readonly Fixture[] {
  return set === 'winters' ? WINTERS_FIXTURES : FIXTURES;
}
