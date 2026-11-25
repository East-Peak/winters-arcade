/**
 * Every word the game says. The joke is always on the cheater — never on entrants,
 * volunteers or officials — and nothing here is course guidance.
 */
export const LINKS = {
  /** The real race: course information and registration. */
  register: 'https://dolcevitacycling.org/winters',
  /** The real course: map, profile and race-day information. Not this game. */
  course: 'https://dolcevitacycling.org/winters',
  /** Where this game lives, for "Copy link" when it runs inside a host frame. */
  play: 'https://claude.ai/artifact/Kygy26pKv72MUtUdznr6Js',
} as const;

export const COPY = {
  title: 'Winters Arcade',
  stage: 'Stage 1 · Cantelow',
  blurb: 'Feed zone to the foot of the descent. Ninety seconds. Six riders. One referee.',
  disclaimer: 'An arcade interpretation of the Winters Road Race course — not course guidance.',
  courseLink: 'See the real course',
  registerCta: 'Register for the real race',
  start: 'Tap to race',
  howTo: [
    ['Steer', 'Sit in a rider’s wake — the blue chevrons — to save your legs.'],
    ['Attack', 'One button. In the feed zone it grabs a bottle; anywhere else it burns a match.'],
    ['The yellow line', 'Cross it while the ref’s beacon is flashing and it’s five seconds.'],
    ['Ease off', 'Hold S (or both thumbs) to drop back off a wheel and get your legs back.'],
  ],
  keys: 'Arrows or A / D steer · Space acts · S eases off · M mutes',
  replay: 'Race again',
  copyLink: 'Copy link',
  copied: 'Link copied',
  copyFailed: 'Copy the address from your browser',
  argue: 'ARGUE',
} as const;

/** What the ref yells, by bust number. */
export const REF_YELLS: readonly string[] = [
  'YELLOW LINE! That’s five seconds, hotshot.',
  'The line is not a suggestion! Five more.',
  'Three?! Hand over the number. And the snacks.',
];

/** Tap-to-argue: your excuse, and how well it goes. */
export const ARGUMENTS: readonly { you: string; ref: string }[] = [
  { you: '“The line moved!”', ref: 'Lines don’t move. You moved. Five seconds.' },
  { you: '“I was dodging a walnut!”', ref: 'Then the walnut gets five seconds too.' },
  { you: '“Everyone was doing it!”', ref: 'Everyone else is in their lane.' },
];

export const DQ = {
  headline: 'Disqualified',
  body: 'Three strikes. The ref has your race number and, somehow, your lunch. Clean racing wins this thing — honest.',
} as const;

export const POPUPS = {
  grab: 'Bottle! Legs topped up',
  attack: 'Attack!',
  sittingIn: 'Sitting in · saving legs',
  closeCall: 'Close call — the ref saw that',
  released: '+5 seconds · back in the race',
  kom: 'KOM! +1 match',
  cleanLine: 'Clean line',
  noMatches: 'No matches left',
  yellowLine: 'Yellow line!',
} as const;
