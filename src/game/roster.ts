import {
  finishLine,
  landmarkAt,
  lapLength,
  occurrences,
  type Landmark,
  type CourseDefinition,
} from '../track/course';
import { GAME } from './config';

/**
 * How a computer rider answers a move: plain numbers and flags, no code, so the overnight league can
 * evolve them. The allocation (`allocation.ts`) reads them once a second.
 */
export interface Tactics {
  /** The gap to the move (seconds) at which this rider starts to care. */
  readonly care: number;
  /** How willing it is to work, 0 to 1: the chance, each second it could, that it steps up. */
  readonly willing: number;
  /** Will it jump across to a move that is a few seconds up the road. */
  readonly bridges: boolean;
  /** How long it pulls on the front before it swings off, seconds. */
  readonly pull: number;
  /** The Legs under which it gives up the work (0 to 1). */
  readonly floor: number;
}

/**
 * What a computer rider is good at, each a multiplier near 1 (about 0.90 to 1.12): `climb` and `flat`
 * scale its strength by the gradient, `sprint` while it sprints for the line, `endurance` how slowly
 * its Legs drain. They only count with `GAME.abilities.on`, and a field's riders average 1.
 */
export interface Abilities {
  readonly climb: number;
  readonly flat: number;
  readonly sprint: number;
  readonly endurance: number;
}

/**
 * The bunch. Fictional riders with harmless quirks — no real names, nobody's expense.
 * `strength` scales power; the player is exactly 1.
 */
export interface RiderProfile {
  readonly id: string;
  readonly name: string;
  readonly strength: number;
  /** What it is good at (computer riders; the player has none, so it is exactly 1 everywhere). */
  readonly abilities?: Abilities;
  /** Preferred lateral position in the lane, metres right of the yellow line. */
  readonly lane: number;
  /** Sits on wheels when there is one to sit on. */
  readonly drafts: boolean;
  /** Game distances at which this rider burns a match. The last one is the sprint for the line. */
  readonly attacksAt: readonly number[];
  readonly takesBottle: boolean;
  /** Never sprints for a prime, however many boosts it holds. */
  readonly timid?: boolean;
  /** Start slot: 0 is the front of the bunch. */
  readonly slot: number;
  /**
   * The alliance this rider rides in, by name (a shared kit color): allies do not chase each other
   * and block for each other. Only a course with tactics has them; the slice's riders have none.
   */
  readonly ally?: string;
  /** How it answers a move (computer riders, on a course with tactics only). */
  readonly tactics?: Tactics;
}

/** A landmark an attack is placed against: the earliest KOM of the last lap, or the finish line. */
export type AttackMark = 'kom' | 'line';

/**
 * A rider as the shipped bunch holds them: the same profile, but its attacks are placed against
 * course landmarks (`attackBy[i]` metres from the `attackFrom[i]` mark, negative = before it),
 * so one roster rides any course. `rosterFor` resolves them to race distances.
 */
export type RiderPlan = Omit<RiderProfile, 'attacksAt'> & {
  readonly attackFrom: readonly AttackMark[];
  readonly attackBy: readonly number[];
};

/** Where a landmark stands on a course, in race distance. */
export function markAt(course: CourseDefinition, mark: AttackMark): number | null {
  if (mark === 'line') return finishLine(course).at;
  // A course may name the place its big climb is decided at (a finish on the summit): the last lap's showing of it.
  const named = course.decisive && decisiveAt(course, course.decisive);
  if (named !== null && named !== undefined) return named;
  // A race of several laps is decided on its last: the script is for that lap's climb.
  const tops = occurrences(course, 'kom')
    .filter((k) => k.lap === course.laps - 1)
    .map((k) => k.at);
  return tops.length === 0 ? null : Math.min(...tops);
}

/** A named landmark on the last lap, or null when the course has no such piece. */
function decisiveAt(course: CourseDefinition, landmark: Landmark): number | null {
  try {
    return landmarkAt(course, landmark) + (course.laps - 1) * lapLength(course);
  } catch {
    return null;
  }
}

/** How far before a pad an attack is still moved onto it, metres. */
const PAD_REACH = 150;

/**
 * A scripted attack that stands within 150 m before a pad (or on it) is moved so that its
 * ignition, a wind-up later, lands in the middle of that pad. It is moved, never added: the script
 * keeps its length, and stays in order. A course with no pads (the slice) gets its script back
 * untouched. Idempotent, so the lab can jitter an attack point and place it again.
 */
export function placeAttacksOnPads(
  course: CourseDefinition,
  attacksAt: readonly number[],
): readonly number[] {
  const pads = occurrences(course, 'pad');
  if (pads.length === 0) return attacksAt;
  let moved = false;
  const placed = attacksAt.map((at) => {
    const pad = pads.find((p) => at >= p.from - PAD_REACH && at <= p.to);
    if (!pad) return at;
    moved = true;
    return (pad.from + pad.to) / 2 - GAME.pad.attackLead;
  });
  return moved ? placed.sort((a, b) => a - b) : attacksAt;
}

/** The roster ridden on `course`: every attack placed against that course's landmarks. */
export function rosterFor(course: CourseDefinition, plan: readonly RiderPlan[]): RiderProfile[] {
  // A landmark the course does not have (no KOM) takes its attacks with it: no climb, no attack there.
  return plan.map(({ attackFrom, attackBy, ally, tactics, ...profile }) => ({
    ...profile,
    ...(course.tactics === true && ally !== undefined && { ally }),
    ...(course.tactics === true && tactics !== undefined && { tactics }),
    attacksAt: placeAttacksOnPads(
      course,
      attackBy.flatMap((by, i) => {
        const at = markAt(course, attackFrom[i] as AttackMark);
        return at === null ? [] : [at + by];
      }),
    ),
  }));
}

export const PLAYER_ID = 'you';

/*
 * Balance rounds 1–2: the bunch was too weak for anyone who rode properly (a competent rider won
 * 93 %, feather took half the AI wins, rookie and limpet none). Round 1 went to 1.15–1.23; round 2
 * trimmed it to 1.02–1.10 once the catch-up help was reshaped, because a field that strong
 * left the first-timer last two races in three. Each rider has a way to win:
 *  - Diesel never drafts, so the deep wake costs him; the extra strength is what keeps him in it.
 *  - Featherweight is the climber (attacks at 640 and 1010).
 *  - Metronome is steady, two attacks.
 *  - The Limpet sits in all day and stacks three boosts in the sprint (1820, 1850, 1875).
 *  - The Rookie goes early (420, 700): sometimes it sticks.
 *
 * Alliances (B4, the full lap only): the player with the Metronome (rose), the Diesel with the
 * Limpet (teal), the Featherweight with the Rookie (amber). Each pair shares a kit jersey.
 */
export const ROSTER: readonly RiderPlan[] = [
  {
    id: PLAYER_ID,
    name: 'You',
    strength: 1,
    lane: 1.8,
    drafts: false,
    attackFrom: [],
    attackBy: [],
    takesBottle: false,
    slot: 4,
    ally: 'rose',
  },
  {
    id: 'diesel',
    name: 'The Diesel',
    strength: 1.097,
    abilities: { climb: 0.94, flat: 1.08, sprint: 0.96, endurance: 1.02 },
    lane: 1.3,
    drafts: false,
    attackFrom: ['line'],
    attackBy: [-135],
    takesBottle: true,
    slot: 0,
    ally: 'teal',
    tactics: { care: 1.5, willing: 0.6, bridges: true, pull: 12, floor: 0.4 },
  },
  {
    id: 'feather',
    name: 'Featherweight',
    strength: 1.053,
    abilities: { climb: 1.1, flat: 0.94, sprint: 0.96, endurance: 1.0 },
    lane: 2.2,
    drafts: true,
    attackFrom: ['kom', 'kom', 'line'],
    attackBy: [-460, -90, -130],
    takesBottle: true,
    slot: 1,
    ally: 'amber',
    tactics: { care: 3, willing: 0.35, bridges: true, pull: 8, floor: 0.5 },
  },
  {
    id: 'metronome',
    name: 'Metronome',
    strength: 1.063,
    abilities: { climb: 0.99, flat: 1.02, sprint: 0.94, endurance: 1.08 },
    lane: 1.6,
    drafts: true,
    attackFrom: ['kom', 'line'],
    attackBy: [-270, -140],
    takesBottle: true,
    slot: 2,
    ally: 'rose',
    tactics: { care: 2, willing: 0.7, bridges: false, pull: 14, floor: 0.35 },
  },
  {
    id: 'limpet',
    name: 'The Limpet',
    strength: 1.063,
    abilities: { climb: 0.96, flat: 0.96, sprint: 1.1, endurance: 0.99 },
    lane: 1.8,
    drafts: true,
    attackFrom: ['kom', 'line', 'line', 'line'],
    attackBy: [-40, -165, -135, -110],
    takesBottle: true,
    timid: true,
    slot: 3,
    ally: 'teal',
    tactics: { care: 4, willing: 0.15, bridges: false, pull: 6, floor: 0.6 },
  },
  {
    id: 'rookie',
    name: 'Rookie',
    strength: 1.019,
    abilities: { climb: 1.01, flat: 1.0, sprint: 1.04, endurance: 0.91 },
    lane: 2.4,
    drafts: true,
    attackFrom: ['kom', 'kom', 'line'],
    attackBy: [-680, -400, -125],
    takesBottle: false,
    timid: true,
    slot: 5,
    ally: 'amber',
    tactics: { care: 3, willing: 0.3, bridges: true, pull: 5, floor: 0.5 },
  },
];
