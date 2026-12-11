import { GAME } from '../game/config';
import { TUNING } from '../sim';
import type { Musette } from '../track/wild';
import type { CourseAbout, CourseId } from '../track/course';

/** The ref's penalty, worded so the copy always says what the rules do. */
export function penaltyWords(seconds: number): {
  amount: string;
  count: string;
  number: string;
  plus: string;
} {
  const names = [
    'no',
    'one',
    'two',
    'three',
    'four',
    'five',
    'six',
    'seven',
    'eight',
    'nine',
    'ten',
  ];
  const whole = Number.isInteger(seconds) && seconds >= 0 && seconds < names.length;
  const number = whole ? (names[seconds] as string) : String(seconds);
  const unit = seconds === 1 ? 'second' : 'seconds';
  return {
    amount: seconds === 1 ? 'a second' : `${number} ${unit}`,
    count: `${number} ${unit}`,
    number,
    plus: `+${seconds} ${unit}`,
  };
}

const PENALTY = penaltyWords(TUNING.penalty.penaltySeconds);
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Every word the game says. The joke is always on the cheater — never on entrants,
 * volunteers or officials — and nothing here is course guidance.
 */
export const LINKS = {
  /** The real race: course information and registration. */
  register: 'https://dolcevitacycling.org/winters',
  /** The real course: map, profile and race-day information. Not this game. */
  course: 'https://dolcevitacycling.org/winters',
  /** The club that makes this game: its own site. */
  club: 'https://dolcevitacycling.org/',
  /** Where this game lives, for "Copy link" when it runs inside a host frame. */
  play: 'https://norcalracing.bike/',
} as const;

/**
 * What the screens say of the real race behind a course, and where they send you: the game's own
 * words and Winters links for a course with no `about`; for one with it, the event's own page (the
 * course link), the club that puts it on, and the credit the road data asks for (`credit` is null
 * when none is owed). The register link is Winters' for every course.
 */
export function realRace(about?: CourseAbout): {
  readonly register: string;
  readonly course: string;
  readonly fine: string;
  readonly credit: string | null;
} {
  // Register is always the Winters Road Race's, whichever race is on offer: it is the owner's own.
  if (!about) {
    return { register: LINKS.register, course: LINKS.course, fine: COPY.disclaimer, credit: null };
  }
  return {
    register: LINKS.register,
    course: about.link,
    fine: `An arcade interpretation of the ${about.event} course, put on by ${[about.promoterArticle ?? 'the', about.promoter].filter(Boolean).join(' ')} (${[about.place, about.since].filter(Boolean).join(', ')}) — not course guidance.`,
    credit: about.credit,
  };
}

/** Where boosts come from, by course: the title's BOOST line says it, so it is true of that course. */
const BOOST_WHERE: Readonly<Record<CourseId, string>> = {
  winters: 'the feed, primes, KOM and a few risky matchbooks',
  slice: 'the feed, KOM and the matchbooks',
  berkeley: 'the feed, primes, KOM and a few risky matchbooks',
  pescadero: 'the feed, primes, KOM and a few risky matchbooks',
};

/** How much longer a boost lit on a launch pad lasts, as the game says it: "1.5x". */
export const PAD_GAIN = `${GAME.pad.boostScale}x`;

/**
 * What a boost zone (a launch pad) is for, on a course that has them. Desktop title only: the
 * phone's card has no room for it, and the strip and the boost pop-up say it in the race.
 */
const BOOST_ZONES: Readonly<Record<CourseId, string>> = {
  winters: ` Lit in the orange attack zone, a match lasts ${PAD_GAIN}.`,
  slice: '',
  berkeley: ` Lit in the orange attack zone, a match lasts ${PAD_GAIN}.`,
  pescadero: ` Lit in the orange attack zone, a match lasts ${PAD_GAIN}.`,
};

/** The title's BOOST line for a course, for the keys or for the thumb button. */
export const boostText = (course: CourseId, touch: boolean): string =>
  `${touch ? 'Tap: burn a match.' : 'Space: burn a match.'} Stack up to three. Win them at ${BOOST_WHERE[course]}.${touch ? '' : BOOST_ZONES[course]}`;

export const COPY = {
  music: 'Music',
  random: 'RANDOM',
  title: 'Winters Road Race: The Game',
  /** The title logo: the race in the big letters, the tag line under it. */
  logo: { race: 'Winters Road Race', tag: 'The Game' },
  disclaimer: 'An arcade interpretation of the Winters Road Race course — not course guidance.',
  best: 'Best on this course',
  newBest: 'A new best on this course',
  courseLink: 'See the real course',
  /** The pink button, on every course: it is always the Winters Road Race (the short form fits a 320 px phone). */
  registerCta: 'Register: Winters Road Race',
  /** The quiet link under it on another race's results: that race's own page. */
  aboutRace: (event: string): string => `About the ${event}`,
  /** The tag on the picker's featured event. */
  featured: 'Featured',
  /** The title's button that opens the how-to panel. */
  howToPlay: 'How to play',
  howToCard: {
    close: 'Close',
    controls: 'Controls',
    raceCraft: 'Race craft',
    hold: 'Hold',
    press: 'Press',
    push: 'Push',
    steer: 'Steer',
    ease: 'Ease off',
    boost: 'Burn a match',
    lookBack: 'Look back',
    sound: 'Sound',
    pause: 'Pause',
    legs: 'Legs',
    recover: 'Recover',
    draft: 'Draft',
    saveLegs: 'Save legs',
    stack: `Stack x${TUNING.effort.maxStack}`,
    feed: 'Feed',
    primes: 'Primes',
    kom: 'KOM',
    yellowLine: 'Center line',
    refWatching: 'Ref watching',
    dragSteer: 'Drag to steer',
    holdSteer: 'Hold Steer',
    holdPush: 'Hold Push',
    holdEase: 'Hold Ease',
    tapBoost: 'Tap: burn a match',
    padGain: PAD_GAIN,
    diagrams: {
      legs: 'Push: depleted Legs; Recover: full Legs',
      draft: 'Leader; sheltered follower',
      boost: 'Three matches burning; two spent',
      pad: 'Attack zone; longer burn',
      rewards: 'Rewards → matches',
      yellow: 'Legal side; amber beacon',
      touch: 'Screen control regions',
    },
    keys: {
      push: 'W',
      up: '↑',
      left: 'A',
      leftArrow: '←',
      ease: 'S',
      down: '↓',
      right: 'D',
      rightArrow: '→',
      space: 'Space',
      shift: 'Shift',
      look: 'C',
      sound: 'M',
      escape: 'Esc',
      pause: 'P',
    },
  },
  /** Above the race buttons on the title: the buttons are the start. */
  pickRace: 'Pick a race · Space starts it',
  pickRaceTouch: 'Tap a race to start',
  /** The label of the title's lap picker (a circuit can be raced over one, two or three). */
  laps: 'Laps',
  changeRace: 'Change race',
  replay: 'Race again',
  copyLink: 'Copy link',
  copied: 'Link copied',
  copyFailed: 'Copy the address from your browser',
  argue: 'ARGUE',
  /** The key cap on the ref's ARGUE button (keyboards only): Space argues while the bubble can be argued with. */
  argueKey: 'SPACE',
  /** The sound toggle, on the page and in the pause menu. */
  soundOn: 'Sound on',
  soundOff: 'Sound off',
  /** The music toggle in the pause menu: the tune only; effects and callouts play on. */
  musicOn: 'Music on',
  musicOff: 'Music off',
  /** The music choice's other words: the course's own tune (the default), and the three tunes by a plain name. */
  musicCourse: 'Music: course',
  musicTune: { a: 'Music: tune A', b: 'Music: tune B', c: 'Music: tune C' },
  /** The pause menu: these five are all of it. */
  /** Not on screen: the name a screen reader gives the two-bar pause button. */
  pause: 'Pause',
  resume: 'Resume',
  restart: 'Restart',
  quit: 'Quit to title',
  /** The button, on the title, the pause menu and the results, that opens the feedback form. */
  feedback: 'Feedback',
  /** The title's quiet button for the club's own sponsors, and its panel's heading and close. */
  sponsors: 'Sponsors',
  close: 'Close',
  clubSponsors: (club: string): string => `${club} sponsors`,
} as const;

/** The podium after the finish: the prize table, the receipt and the buttons. */
export const PODIUM_COPY = {
  skip: 'SKIP',
  next: 'NEXT ▸',
  continueLabel: 'CONTINUE ▸',
  net: 'NET',
  /** Under the podium for a rider who is not on it: where they finished. */
  youFinished: (place: string): string => `You finished ${place}`,
  /** What it costs to turn up: the receipt's lines, in order. */
  expenses: ['Bike', 'Wheels', 'Gas', 'Entry', 'Coffee'],
  prizeLine: 'Prize',
  check: {
    payTo: 'PAY TO THE ORDER OF:',
    payee: 'YOU',
    words: 'TWENTY DOLLARS AND 00/100',
  },
  walnutsLabel: 'WALNUTS',
  prizes: {
    check: { name: 'A novelty check', ledger: '+$20' },
    socks: { name: 'A pair of socks', ledger: 'Pair of socks' },
    walnuts: { name: 'A bag of Winters walnuts', ledger: 'Walnuts' },
    sock: { name: 'One sock', ledger: 'One sock' },
    last: { caption: '6TH: the satisfaction of finishing.', ledger: 'Satisfaction' },
  },
  /** "2ND PLACE" and "WINS…" are said as two beats of one line. */
  placeLine: (place: string): string => `${place} PLACE`,
  winsLine: 'WINS…',
} as const;

/** What the ref yells, by bust number. */
export const REF_YELLS: readonly string[] = [
  `CENTER LINE! That’s ${PENALTY.amount}, hotshot.`,
  `The line is not a suggestion! ${capital(PENALTY.number)} more.`,
  'Three?! Hand over the number. And the snacks.',
];

/** The ref's line for a bust that came from a third close call inside a minute, not from being caught on the spot. */
export const REF_YELL_REPEAT = `Three times over that line in a minute! That’s ${PENALTY.amount}, hotshot.`;

/** Tap-to-argue: your excuse, and how well it goes. */
export const ARGUMENTS: readonly { you: string; ref: string }[] = [
  { you: '“The line moved!”', ref: `Lines don’t move. You moved. ${capital(PENALTY.count)}.` },
  { you: '“I was dodging a walnut!”', ref: `Then the walnut gets ${PENALTY.amount} too.` },
  { you: '“Everyone was doing it!”', ref: 'Everyone else is in their lane.' },
];

export const DQ = {
  headline: 'Disqualified',
  body: 'Three strikes. The ref has your race number and, somehow, your lunch. Clean racing wins this thing — honest.',
} as const;

export const POPUPS = {
  feedAhead: 'Feed zone · keep right for a bottle',
  grab: 'Bottle! Legs up · +1 match',
  /** Already carrying as many boosts as you can. */
  grabFull: 'Bottle! Legs up',
  missedBottle: 'Missed the bottle',
  /** By how many boosts are alight. */
  boost: ['Burning a match', 'Burning two matches', 'Burning three matches'],
  pickup: 'Matchbook · +1 match',
  /** Retained copy key; denied pickups have no player-facing explanation. */
  cupLeft: '',
  sittingIn: 'Sitting in · legs coming back',
  closeCall: 'Over the center line · close call',
  released: `${PENALTY.plus} · back in the race`,
  kom: 'KOM! +1 match',
  /** Already carrying as many boosts as you can. */
  komFull: 'KOM!',
  prime: 'PRIME! +1 match',
  /** Already carrying as many boosts as you can. */
  primeFull: 'PRIME!',
  cleanLine: 'Clean line',
  yellowLine: "Don't cross the center line",
  offRoad: 'Off the road!',
  hayBale: 'Hay bale! Oof.',
  /** The same knock where the wall is the guardrail, not the bales. */
  guardrail: 'Guardrail! Oof.',
  lastKilometre: '1 km to go!',
  /** The road turns into a strong crosswind: once a race. */
  crosswind: 'CROSSWIND · find the shelter',
  empty: 'Legs empty — ease off',
  /** Space with nothing left to burn. */
  noBoosts: 'No matches left',
} as const;

/** The status line under THE RACE while a move is live (B4): what the field is doing about it. */
export const tacticsText = (line: { readonly kind: string; readonly working: number }): string => {
  switch (line.kind) {
    case 'blocking':
      return 'BLOCKING';
    case 'chase':
      return `CHASE ON \u00b7 ${line.working}`;
    default:
      return 'BUNCH STALLING';
  }
};

/** The popup the first time the player's ally holds the front for the player's move. */
export const allyBlockPopup = (name: string): string => `${name} is blocking for you`;

/** The musette's banners: what was in the bag. A full rack still gets the Legs. */
export const MUSETTE_POPUPS = {
  one: 'MUSETTE: ONE MATCH',
  legs: 'MUSETTE: FULL LEGS',
  two: 'MUSETTE: TWO MATCHES',
  legsUp: 'MUSETTE: LEGS UP',
} as const;

/**
 * The bottle's pop-up: it only promises a boost when one came with it. On a course with a mystery
 * musette it names the bag instead (`bag`).
 */
export const bottlePopup = (boost: boolean, bag?: Musette): string => {
  if (bag === undefined) return boost ? POPUPS.grab : POPUPS.grabFull;
  if (bag === 'legs') return MUSETTE_POPUPS.legs;
  return boost ? MUSETTE_POPUPS[bag] : MUSETTE_POPUPS.legsUp;
};

/** The KOM's pop-up: it only promises a boost when one came with it. */
export const komPopup = (boost: boolean): string => (boost ? POPUPS.kom : POPUPS.komFull);

/** The prime's pop-up: it only promises a boost when one came with it. */
export const primePopup = (boost: boolean): string => (boost ? POPUPS.prime : POPUPS.primeFull);

/**
 * The course strip's words for what is coming: the bell for a prime (the line's distance follows),
 * and a pad for a rider who has a boost to light on it. The strip says these, not a pop-up.
 */
export const STRIP = {
  primeIn: 'PRIME IN',
  padAhead: 'ATTACK ZONE',
  /** On the pad: light it here, and what that is worth. */
  padOn: 'BURN A MATCH',
  padGain: `LASTS ${PAD_GAIN}`,
  /** The pad's tag on the strip's chart. */
  padTag: 'ATTACK ZONE',
} as const;

/** The boost pop-up, by how many are alight; lit on a launch pad it says what the pad gave. */
export const boostPopup = (alight: number, onPad: boolean): string => {
  const base = POPUPS.boost[alight - 1] ?? 'Burning a match';
  return onPad ? `${base} · lasts ${PAD_GAIN}` : base;
};

/** DRAFT — Early Birds training wording; owner approval pending. */
// TODO: DRAFT for owner approval: touch hint “SWIPE TO STEER”.
export const TUTORIAL_COPY = {
  title: 'EARLY BIRDS · TRAINING',
  draft: 'DRAFT',
  mentor: 'Mentor',
  nice: 'NICE',
  start: 'GOT IT',
  acknowledge: 'ENTER / SPACE · TAP GOT IT',
  lesson: (index: number, total: number): string => `LESSON ${index} OF ${total}`,
  skip: 'SKIP · ENTER',
  retry: 'TRY AGAIN · ENTER',
  quit: 'MENU',
  skipLesson: 'Skip lesson',
  restartLesson: 'Restart lesson',
  quitTutorial: 'Quit tutorial',
  retryHint: 'Reset the group. Try again.',
  complete: 'FIRST SESSION DONE',
  more: 'Choose Tutorial to practice again.',
  result: (place: number, time: number): string => {
    const tenths = Math.round(time * 10);
    return `PLACE ${place} OF 12 · ${Math.floor(tenths / 600)}:${((tenths % 600) / 10).toFixed(1).padStart(4, '0')}`;
  },
  earned: '+1 MATCH',
  progress: (value: number): string => `${Math.round(value * 100)}%`,
  lessons: {
    line: {
      cards: [
        {
          text: 'Steer left and right. On a phone, drag the steering control left or right.',
          glyph: { keyboard: '← A / D →', touch: 'SWIPE TO STEER' },
        },
        {
          text: 'Hold a line behind Mentor in white. The draft indicator lights when you are on a wheel.',
          glyph: { keyboard: '← / →', touch: 'SWIPE TO STEER' },
        },
      ],
      goal: 'Steer both ways. Then hold a wheel for 10 seconds.',
      hint: 'Steer behind Mentor in white. Stay close.',
    },
    draft: {
      cards: [
        {
          text: 'Sit behind Mentor. Look for DRAFT: the rider ahead shelters you from the wind.',
          glyph: { keyboard: '← / →', touch: 'SWIPE TO STEER' },
        },
        {
          text: 'Watch your Legs refill in the draft. Release Push and Ease.',
          glyph: { keyboard: '↑ W / ↓ S', touch: 'RELEASE' },
        },
      ],
      goal: 'Stay in the draft. Fill your Legs.',
      hint: 'Sitting in, legs coming back. Release Push.',
      retry: 'Refill in the wheel without Push or Ease. Try again.',
    },
    wind: {
      cards: [
        {
          text: 'Hold forward to Push. Watch the Legs bar drain and your rider lean into the effort.',
          glyph: { keyboard: '↑ W', touch: 'HOLD PUSH' },
        },
        {
          text: 'Ease to get your Legs back. Watch the bar refill and your rider relax.',
          glyph: { keyboard: '↓ S', touch: 'HOLD EASE' },
        },
      ],
      goal: 'Push to drain your Legs. Ease to refill them.',
      hint: 'Hold Push until halfway. Then hold Ease to fill the goal.',
      retry: 'Hold Ease to refill after pushing. Try again.',
    },
    matches: {
      cards: [
        {
          text: 'A match gives you a short burst of speed. Your matches are limited. Each press burns one.',
          glyph: { keyboard: 'SPACE', touch: 'TAP MATCH' },
        },
        {
          text: 'Ride through the cup on the left to earn +1 match. Then burn one and feel the acceleration.',
          glyph: { keyboard: '← / →', touch: 'SWIPE TO STEER' },
        },
      ],
      goal: 'Earn a match. Burn one. Feel the speed.',
      hint: 'Take the cup on the left. Then press Space or tap Match.',
    },
    boost: {
      cards: [
        {
          text: 'Find the attack zone on the progress bar. A match lit inside the zone lasts longer.',
          glyph: { keyboard: 'SPACE', touch: 'TAP MATCH' },
        },
        {
          text: 'The painted road marks the attack zone. Burn a match here: the same burst lasts half again as long.',
          glyph: { keyboard: 'SPACE', touch: 'TAP MATCH' },
        },
      ],
      goal: 'Burn a match inside the attack zone.',
      hint: 'Press Space or tap Match while on the painted road.',
    },
    'center-line': {
      cards: [
        {
          text: "Don't cross the center line",
          glyph: { keyboard: '← / →', touch: 'SWIPE TO STEER' },
        },
        {
          text: 'Road races have this rule. Criteriums do not. These cones are only for practice.',
          glyph: { keyboard: '← / →', touch: 'SWIPE TO STEER' },
        },
      ],
      watch: 'Watch Mentor stay right of the cones.',
      goal: 'Stay right of the cones.',
      hint: 'Ride the stretch. Stay right of the cones.',
      warning: 'Stay right. Try that line again.',
      retry: 'Stay right. Try that line again.',
    },
    corners: {
      cards: [
        {
          text: 'Follow Mentor. Ease before the turn.',
          glyph: { keyboard: '↓ S', touch: 'HOLD EASE' },
        },
      ],
      goal: 'Hold the wheel through two corners.',
      hint: 'Stay on the road and on the wheel from entry to exit. Ease before the turn.',
      retry: 'Reset the group. Hold the wheel through two corners.',
    },
    sprint: {
      cards: [
        {
          text: 'Save a match. Push for the line.',
          glyph: { keyboard: '↑ W / SPACE', touch: 'PUSH / MATCH' },
        },
      ],
      goal: 'Finish this lap in the top three.',
      hint: 'Save a match. Push for the line.',
      retry: 'Outside the top three. Try that lap again.',
    },
    graduation: {
      cards: [
        {
          text: 'Put it together. Race your race.',
          glyph: { keyboard: '← / ↑ / → / SPACE', touch: 'SWIPE TO STEER / PUSH / MATCH' },
        },
      ],
      goal: 'Graduation race. Three laps.',
      hint: 'Race your race. Your finish counts.',
      retry: 'Race unfinished. Try again.',
    },
    'move-up': {
      cards: [
        {
          text: 'Steer around the group and Push. Reach the front three before the bend.',
          glyph: { keyboard: '← / ↑ / →', touch: 'PUSH' },
        },
      ],
      goal: 'Reach the front three before the corner.',
      hint: 'Steer around the group. Hold Push to move up.',
    },
  },
} as const;

/** DRAFT: discovery badge placeholders; wording awaits owner approval. */
export const TRAINING_DISCOVERY_COPY = {
  cardBadge: 'START HERE',
  menuBadge: 'NEW: TRAINING',
} as const;

/** DRAFT: sit-in experiment placeholders, awaiting Stuart's wording review. */
export const SIT_IN_COPY = {
  brake: 'BRAKE',
  brakeLabel: 'Brake: hold to slow down',
  touchHint: 'Hold PUSH; release to ride tempo. Hold BRAKE to slow down.',
  draft: 'IN THE DRAFT',
  coasting: 'COASTING',
  wind: 'IN THE WIND',
} as const;
