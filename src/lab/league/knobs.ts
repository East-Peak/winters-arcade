import { applyOverrides, type OverrideRoots } from '../overrides';

/**
 * A number of the game the league may propose to change: where it lives (the path `--set` takes),
 * the range it is safe to try, and the step it is tried in. The shipped value is read from the
 * game, never written here, so the list cannot drift from the code.
 */
export interface Knob {
  readonly path: string;
  readonly lo: number;
  readonly hi: number;
  readonly step: number;
  /** What it does, for the person reading a proposal. */
  readonly what: string;
}

/** A setting of some knobs, by path. A candidate holds only the ones it changes. */
export type KnobValues = Readonly<Record<string, number>>;

/**
 * The knobs a search may move. Ranges are deliberately narrow: a proposal should read as a
 * retune, not a new game. Not here by owner ruling: `attackMatchCost` (a boost costs no Legs).
 */
export const KNOBS: readonly Knob[] = [
  {
    path: 'GAME.chase.bonus',
    lo: 0.7,
    hi: 1.5,
    step: 0.05,
    what: 'catch-up help: extra power for a rider who has lost the wheel, at its fullest',
  },
  {
    path: 'GAME.chase.from',
    lo: 0.4,
    hi: 1.2,
    step: 0.05,
    what: 'catch-up help: seconds off the wheel before any help arrives',
  },
  {
    path: 'GAME.chase.full',
    lo: 1,
    hi: 2.2,
    step: 0.1,
    what: 'catch-up help: seconds off the wheel at which the help is full',
  },
  {
    path: 'GAME.hesitate.share',
    lo: 1,
    hi: 1.1,
    step: 0.01,
    what: 'bunch hesitation: how far over clear-air pace the front rides while a move is away (tactics courses)',
  },
  {
    path: 'GAME.block.floor',
    lo: 0.75,
    hi: 0.95,
    step: 0.025,
    what: 'block strength: the share of the field’s pace a blocker holding the front slows to (tactics courses)',
  },
  {
    path: 'LAB.reserve',
    lo: 0.08,
    hi: 0.5,
    step: 0.06,
    what: 'not a game number: the Legs the lab’s skilled riders keep back on a ramp (how a rider who knows the rule rides)',
  },
  {
    path: 'LAB.slice.care',
    lo: 0.25,
    hi: 1.5,
    step: 0.25,
    what: 'slice-with-tactics what-if: scales the gap (seconds) at which each computer rider starts to care about a move',
  },
  {
    path: 'LAB.slice.willing',
    lo: 0.5,
    hi: 2.5,
    step: 0.25,
    what: 'slice-with-tactics what-if: scales each computer rider’s chance, each second, of stepping up to work (never above 1)',
  },
  {
    path: 'LAB.attackerReserve',
    lo: 0.1,
    hi: 0.5,
    step: 0.1,
    what: 'not a game number: the Legs the attacker style keeps back (an attacker search’s knob)',
  },
  {
    path: 'LAB.attackFirst',
    lo: 10,
    hi: 50,
    step: 10,
    what: 'not a game number: seconds before the attacker style’s first boost',
  },
  {
    path: 'LAB.attackGap',
    lo: 4,
    hi: 20,
    step: 4,
    what: 'not a game number: seconds between the attacker style’s boosts',
  },
  {
    path: 'LAB.attackSitUntil',
    lo: 0,
    hi: 1400,
    step: 200,
    what: 'not a game number: metres from the line until which the attacker style sits on the wheels',
  },
  {
    path: 'LAB.attackSave',
    lo: 0,
    hi: 3,
    step: 1,
    what: 'not a game number: boosts the attacker style keeps for the sprint',
  },
  {
    path: 'GAME.pickups.respawn',
    lo: 2,
    hi: 12,
    step: 2,
    what: 'seconds before a cup someone took is back on the road',
  },
  {
    path: 'GAME.abilities.on',
    lo: 0,
    hi: 1,
    step: 1,
    what: 'riders with character: 1 gives each computer rider its climb, flat, sprint and endurance abilities (shipped off)',
  },
  {
    path: 'GAME.abilities.spread',
    lo: 0,
    hi: 2,
    step: 0.25,
    what: 'riders with character: how far each ability sits from 1 (0 is the same as off, 2 doubles it; only counts with the switch on)',
  },
  {
    path: 'GAME.abilities.shift',
    lo: -0.12,
    hi: 0.04,
    step: 0.02,
    what: 'riders with character: added to every ability after the spread (negative makes a specialist weaker everywhere it is not special; only counts with the switch on)',
  },
  {
    path: 'GAME.aiAttackShare',
    lo: 0.9,
    hi: 1.3,
    step: 0.05,
    what: 'how much of the player’s boost a computer rider’s attack carries',
  },
  {
    path: 'GAME.push.bonus',
    lo: 0.25,
    hi: 0.45,
    step: 0.025,
    what: 'extra power while pushing on',
  },
  {
    path: 'TUNING.effort.attackPower',
    lo: 1.35,
    hi: 1.75,
    step: 0.05,
    what: 'power multiplier while a boost burns',
  },
  {
    path: 'TUNING.effort.attackDuration',
    lo: 2.5,
    hi: 5,
    step: 0.25,
    what: 'seconds a boost burns',
  },
  {
    path: 'TUNING.effort.pushDrain',
    lo: 0.06,
    hi: 0.11,
    step: 0.005,
    what: 'Legs per second spent pushing on in the wind',
  },
  {
    path: 'TUNING.effort.cruiseRecovery',
    lo: 0.004,
    hi: 0.014,
    step: 0.001,
    what: 'recovery: Legs per second that come back just riding along',
  },
  {
    path: 'TUNING.effort.fatigueFloor',
    lo: 0.75,
    hi: 1,
    step: 0.025,
    what: 'power left on empty Legs (shipped at 1: riding empty costs nothing but the push)',
  },
  {
    path: 'TUNING.effort.fatigueThreshold',
    lo: 0.15,
    hi: 0.45,
    step: 0.05,
    what: 'Legs below which power starts to fade toward the fatigue floor',
  },
];

/** The number at a `--set` path. Throws on a path that is missing or does not end on a number. */
export function readKnob(path: string, roots: OverrideRoots): number {
  const [rootName, ...rest] = path.split('.') as [string, ...string[]];
  if (!(rootName in roots) || rest.length === 0) {
    throw new Error(`knob ${path}: unknown root "${rootName}"`);
  }
  let node: unknown = roots[rootName as keyof OverrideRoots];
  for (const key of rest) {
    if (typeof node !== 'object' || node === null || !(key in node)) {
      throw new Error(`knob ${path}: unknown path segment "${key}"`);
    }
    node = (node as Record<string, unknown>)[key];
  }
  if (typeof node !== 'number') throw new Error(`knob ${path}: does not end on a number`);
  return node;
}

/** The shipped value of every knob: where a search starts and what a proposal is a diff against. */
export function baseValues(knobs: readonly Knob[], roots: OverrideRoots): Record<string, number> {
  return Object.fromEntries(knobs.map((k) => [k.path, readKnob(k.path, roots)]));
}

/** Every value a knob is tried at, low to high. */
export function grid(knob: Knob): number[] {
  const steps = Math.round((knob.hi - knob.lo) / knob.step);
  return Array.from({ length: steps + 1 }, (_, i) => Number((knob.lo + i * knob.step).toFixed(6)));
}

/** A setting as `--set` specs, sorted by path: the candidate's name and what a worker applies. */
export function toSpecs(values: KnobValues): string[] {
  return Object.keys(values)
    .sort()
    .map((path) => `${path}=${values[path] as number}`);
}

/** The help must start at least this long before it is full, seconds. */
const CHASE_RAMP = 0.2;

/** Rules between knobs, checked on a whole setting (shipped values merged with a candidate's). */
export function feasible(values: KnobValues): boolean {
  const from = values['GAME.chase.from'];
  const full = values['GAME.chase.full'];
  return from === undefined || full === undefined || from + CHASE_RAMP <= full + 1e-9;
}

/** How far a candidate is from the shipped game: each changed knob's move as a share of its range, summed. */
export function distance(knobs: readonly Knob[], base: KnobValues, values: KnobValues): number {
  return knobs.reduce((sum, k) => {
    const v = values[k.path];
    if (v === undefined) return sum;
    return sum + Math.abs(v - (base[k.path] as number)) / (k.hi - k.lo);
  }, 0);
}

/**
 * Runs `ride` with the specs in force and puts every number back afterwards, whatever happens.
 * The game's config objects are shared by every race in a thread; this is what lets one thread
 * ride candidate after candidate.
 */
export function withOverrides<T>(specs: readonly string[], roots: OverrideRoots, ride: () => T): T {
  if (specs.length === 0) return ride();
  const restore = specs.map((spec) => {
    const path = spec.slice(0, Math.max(0, spec.indexOf('=')));
    return `${path}=${readKnob(path, roots)}`;
  });
  applyOverrides(specs, roots);
  try {
    return ride();
  } finally {
    applyOverrides(restore, roots);
  }
}
