import { HUMAN_PERSONAS, PERSONAS, type PersonaId } from '../lab/personas';
import type { IncidentKind } from '../lab/incidents';
import { occurrences, type CourseId } from '../track/course';
import { courseDefinition } from '../track/courses';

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
    placements: [{ rider: 2, s: TOP - 0.05, d: 2.0, v: 14, matches: 0 }],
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
