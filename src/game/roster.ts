/**
 * The bunch. Fictional riders with harmless quirks — no real names, nobody's expense.
 * `strength` scales power; the player is exactly 1.
 */
export interface RiderProfile {
  readonly id: string;
  readonly name: string;
  readonly strength: number;
  /** Preferred lateral position in the lane, metres right of the yellow line. */
  readonly lane: number;
  /** Sits on wheels when there is one to sit on. */
  readonly drafts: boolean;
  /** Game distances at which this rider burns a match. The last one is the sprint for the line. */
  readonly attacksAt: readonly number[];
  readonly takesBottle: boolean;
  /** Start slot: 0 is the front of the bunch. */
  readonly slot: number;
}

export const PLAYER_ID = 'you';

export const ROSTER: readonly RiderProfile[] = [
  {
    id: PLAYER_ID,
    name: 'You',
    strength: 1,
    lane: 1.8,
    drafts: false,
    attacksAt: [],
    takesBottle: false,
    slot: 4,
  },
  {
    id: 'diesel',
    name: 'The Diesel',
    strength: 1.03,
    lane: 1.3,
    drafts: false,
    attacksAt: [1850],
    takesBottle: true,
    slot: 0,
  },
  {
    id: 'feather',
    name: 'Featherweight',
    strength: 1.02,
    lane: 2.2,
    drafts: true,
    attacksAt: [640, 1010, 1855],
    takesBottle: true,
    slot: 1,
  },
  {
    id: 'metronome',
    name: 'Metronome',
    strength: 1.02,
    lane: 1.6,
    drafts: true,
    attacksAt: [830, 1845],
    takesBottle: true,
    slot: 2,
  },
  {
    id: 'limpet',
    name: 'The Limpet',
    strength: 0.995,
    lane: 1.8,
    drafts: true,
    attacksAt: [1060, 1860],
    takesBottle: true,
    slot: 3,
  },
  {
    id: 'rookie',
    name: 'Rookie',
    strength: 0.96,
    lane: 2.4,
    drafts: true,
    attacksAt: [420],
    takesBottle: false,
    slot: 5,
  },
];
