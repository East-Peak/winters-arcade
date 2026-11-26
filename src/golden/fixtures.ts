import { HUMAN_PERSONAS, PERSONAS, type PersonaId } from '../lab/personas';
import type { IncidentKind } from '../lab/incidents';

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
}

export type ScriptId = 'line-hog';

export interface Fixture {
  readonly id: string;
  /** What the fixture is for, in a line. */
  readonly about: string;
  readonly roster: RosterSpec;
  readonly player: PlayerSpec;
  /** Riders moved from their rolling-start place before the first step. */
  readonly placements?: readonly Placement[];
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
    about: `${persona} on a varied field`,
    roster: { varied: 100 + i },
    player: { persona, seed: 100 + i },
  },
  {
    id: `${persona}-default`,
    about: `${persona} on the shipped roster`,
    roster: 'default',
    player: { persona, seed: 7 },
  },
]);

/** The four people the game is for get a third race, on another varied field. */
const humanFixtures = HUMAN_PERSONAS.map((persona, i): Fixture => ({
  id: `${persona}-varied-b`,
  about: `${persona} on a second varied field`,
  roster: { varied: 200 + i },
  player: { persona, seed: 200 + i },
}));

const dedicated: Fixture[] = [
  {
    id: 'collision-chain',
    about:
      'four riders in one line, nose to tail, with the front one slowed: the three behind are held up in one step',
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
    about: 'the player rides into the first row of hay bales',
    roster: { varied: 301 },
    player: { persona: 'competent', seed: 301 },
    incident: 'bale',
  },
  {
    id: 'bale-crash-ai',
    about:
      'an AI rider starts the descent already past the bale wall (no AI rider rides that wide by itself) and hits it',
    roster: 'default',
    player: { persona: 'competent', seed: 302 },
    placements: [{ rider: 3, s: 1300, d: 4.3, v: 20 }],
  },
  {
    id: 'bust',
    about: 'the player crosses the yellow line under the ref once, is held, released and finishes',
    roster: { varied: 303 },
    player: { persona: 'competent', seed: 303 },
    incident: 'bust',
  },
  {
    id: 'disqualified',
    about: 'the player stays over the line: three busts, and out of the race',
    roster: 'default',
    player: { script: 'line-hog' },
  },
  {
    id: 'dropped-at-summit',
    about: 'the competent bot is set back four seconds at the summit',
    roster: { varied: 304 },
    player: { persona: 'competent', seed: 304 },
    drop: { seconds: 4, at: 'summit' },
  },
];

export const FIXTURES: readonly Fixture[] = [...personaFixtures, ...humanFixtures, ...dedicated];
