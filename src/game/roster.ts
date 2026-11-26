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
 */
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
    strength: 1.097,
    lane: 1.3,
    drafts: false,
    attacksAt: [1850],
    takesBottle: true,
    slot: 0,
  },
  {
    id: 'feather',
    name: 'Featherweight',
    strength: 1.053,
    lane: 2.2,
    drafts: true,
    attacksAt: [640, 1010, 1855],
    takesBottle: true,
    slot: 1,
  },
  {
    id: 'metronome',
    name: 'Metronome',
    strength: 1.063,
    lane: 1.6,
    drafts: true,
    attacksAt: [830, 1845],
    takesBottle: true,
    slot: 2,
  },
  {
    id: 'limpet',
    name: 'The Limpet',
    strength: 1.063,
    lane: 1.8,
    drafts: true,
    attacksAt: [1060, 1820, 1850, 1875],
    takesBottle: true,
    slot: 3,
  },
  {
    id: 'rookie',
    name: 'Rookie',
    strength: 1.019,
    lane: 2.4,
    drafts: true,
    attacksAt: [420, 700, 1860],
    takesBottle: false,
    slot: 5,
  },
];
