import { drawAt } from './chance';
import type { CourseDefinition } from '../track/course';
import {
  ROSTER,
  rosterFor,
  type Abilities,
  type RiderPlan,
  type RiderProfile,
  type Tactics,
} from './roster';

/**
 * The size of the field. The shipped game is twelve riders: the six of `ROSTER` and six from
 * `RESERVES` behind them, added two at a time (each pair is an alliance in one jersey). `?field=6`
 * is the six alone and `?field=20` the biggest field. Nothing here changes the six:
 * `fieldPlan(6)` is `ROSTER` itself.
 */
export const MIN_FIELD = ROSTER.length;
export const DEFAULT_FIELD = 12;
export const MAX_FIELD = 20;
/** The sizes `?field=` offers. */
export const FIELD_SIZES = [MIN_FIELD, DEFAULT_FIELD, MAX_FIELD] as const;

type Reserve = Omit<RiderPlan, 'slot'>;

const ab = (climb: number, flat: number, sprint: number, endurance: number): Abilities => ({
  climb,
  flat,
  sprint,
  endurance,
});

const reserve = (
  id: string,
  name: string,
  ally: string,
  strength: number,
  abilities: Abilities,
  lane: number,
  attacks: readonly (readonly ['kom' | 'line', number])[],
  tactics: Tactics,
  traits: { drafts?: boolean; takesBottle?: boolean; timid?: boolean } = {},
): Reserve => ({
  id,
  name,
  strength,
  abilities,
  lane,
  drafts: traits.drafts ?? true,
  attackFrom: attacks.map(([from]) => from),
  attackBy: attacks.map(([, by]) => by),
  takesBottle: traits.takesBottle ?? true,
  ...(traits.timid && { timid: true }),
  ally,
  tactics,
});

/*
 * The riders a bigger field adds, in the order they are added. Invented, like the six: a quirk for a
 * name, nobody real. Seven pairs, each an alliance named for its jersey (`render/kits.ts` dresses
 * them). Strengths stay inside the six's range (1.019 to 1.097), and every kind of rider the six
 * have is here again: engines who do not draft, climbers who go on the hill, sitters who save it for
 * the sprint, and the eager who go too early. Balance has not been run on these: the numbers are a
 * first field to race against, for the league to tune.
 */
export const RESERVES: readonly Reserve[] = [
  reserve(
    'anvil',
    'The Anvil',
    'cobalt',
    1.09,
    ab(0.95, 1.07, 0.97, 1.01),
    1.4,
    [['line', -150]],
    { care: 1.5, willing: 0.65, bridges: false, pull: 13, floor: 0.4 },
    { drafts: false },
  ),
  reserve(
    'switchback',
    'Switchback',
    'cobalt',
    1.05,
    ab(1.09, 0.95, 0.97, 0.99),
    2.1,
    [
      ['kom', -420],
      ['kom', -110],
      ['line', -128],
    ],
    { care: 3, willing: 0.35, bridges: true, pull: 8, floor: 0.5 },
  ),
  reserve(
    'tempo',
    'Tempo',
    'lime',
    1.06,
    ab(1.0, 1.03, 0.95, 1.01),
    1.7,
    [
      ['kom', -240],
      ['line', -145],
    ],
    { care: 2, willing: 0.7, bridges: false, pull: 14, floor: 0.35 },
  ),
  reserve(
    'yoyo',
    'Yo-Yo',
    'lime',
    1.03,
    ab(1.04, 0.99, 0.99, 0.98),
    2.5,
    [
      ['kom', -620],
      ['kom', -330],
      ['line', -120],
    ],
    { care: 3, willing: 0.3, bridges: true, pull: 5, floor: 0.5 },
    { takesBottle: false, timid: true },
  ),
  reserve(
    'sprocket',
    'Sprocket',
    'cream',
    1.055,
    ab(0.95, 0.97, 1.08, 0.99),
    1.5,
    [
      ['kom', -60],
      ['line', -160],
      ['line', -132],
    ],
    { care: 4, willing: 0.2, bridges: false, pull: 6, floor: 0.6 },
    { timid: true },
  ),
  reserve(
    'latebloomer',
    'Late Bloomer',
    'cream',
    1.07,
    ab(0.97, 0.99, 1.04, 1.02),
    2.0,
    [
      ['line', -175],
      ['line', -138],
    ],
    { care: 2.5, willing: 0.5, bridges: true, pull: 10, floor: 0.45 },
  ),
  reserve(
    'kettle',
    'The Kettle',
    'maroon',
    1.08,
    ab(0.95, 1.09, 0.97, 1.0),
    1.2,
    [['line', -142]],
    { care: 1.5, willing: 0.6, bridges: true, pull: 12, floor: 0.4 },
    { drafts: false },
  ),
  reserve(
    'halfwheel',
    'Half-Wheel',
    'maroon',
    1.04,
    ab(1.02, 1.01, 0.98, 1.03),
    2.3,
    [
      ['kom', -300],
      ['line', -126],
    ],
    { care: 2, willing: 0.55, bridges: false, pull: 9, floor: 0.45 },
  ),
  reserve(
    'crosswind',
    'Crosswind',
    'orchid',
    1.065,
    ab(0.99, 1.03, 0.98, 1.04),
    1.9,
    [
      ['kom', -180],
      ['line', -148],
    ],
    { care: 2, willing: 0.6, bridges: true, pull: 11, floor: 0.4 },
  ),
  reserve(
    'barnacle',
    'The Barnacle',
    'orchid',
    1.06,
    ab(0.96, 0.96, 1.09, 0.99),
    1.7,
    [
      ['kom', -30],
      ['line', -168],
      ['line', -137],
      ['line', -112],
    ],
    { care: 4, willing: 0.15, bridges: false, pull: 6, floor: 0.6 },
    { timid: true },
  ),
  reserve(
    'tailwind',
    'Tailwind',
    'lilac',
    1.045,
    ab(1.06, 0.98, 0.98, 0.98),
    2.6,
    [
      ['kom', -520],
      ['kom', -140],
      ['line', -133],
    ],
    { care: 3, willing: 0.4, bridges: true, pull: 7, floor: 0.5 },
  ),
  reserve(
    'elbows',
    'Elbows',
    'lilac',
    1.075,
    ab(0.97, 0.97, 1.05, 0.98),
    1.6,
    [
      ['line', -190],
      ['line', -140],
    ],
    { care: 2.5, willing: 0.45, bridges: false, pull: 9, floor: 0.45 },
  ),
  reserve(
    'hinge',
    'The Hinge',
    'olive',
    1.05,
    ab(1.04, 0.97, 0.97, 1.01),
    2.2,
    [
      ['kom', -360],
      ['line', -130],
    ],
    { care: 2.5, willing: 0.5, bridges: true, pull: 10, floor: 0.45 },
  ),
  reserve(
    'coaster',
    'Coaster',
    'olive',
    1.025,
    ab(1.01, 0.99, 0.98, 0.95),
    2.4,
    [
      ['kom', -700],
      ['kom', -380],
      ['line', -122],
    ],
    { care: 3, willing: 0.3, bridges: true, pull: 5, floor: 0.5 },
    { takesBottle: false, timid: true },
  ),
];

/**
 * How far back the six start in a bigger field, as a share of the grid: they keep their order and
 * spread through the front three quarters, which leaves the player just behind the middle.
 */
const SIX_REACH = 0.75;

/**
 * The field of `size` riders: the six, then the reserves, with start slots dealt through the whole
 * grid (the six keep their own order among themselves, the reserves theirs). Sizes are even, from
 * six to twenty, twelve by default; six is `ROSTER` itself, not a copy.
 */
export function fieldPlan(
  size: number = DEFAULT_FIELD,
  experiment?: { readonly megaPack: true },
): readonly RiderPlan[] {
  if (experiment?.megaPack && (size === 30 || size === 40)) {
    const base = fieldPlan(MAX_FIELD);
    const extra = Array.from({ length: size - MAX_FIELD }, (_, i): RiderPlan => {
      const source = base[1 + (i % (base.length - 1))]!;
      const jitter = (channel: number, amount: number): number =>
        (drawAt(0x4d454741, channel, i) * 2 - 1) * amount;
      const bound = (value: number, lo: number, hi: number): number =>
        Math.min(hi, Math.max(lo, value));
      return {
        ...source,
        id: `mega-${i + 21}`,
        name: `Rider ${i + 21}`,
        placeholder: true,
        strength: bound(source.strength + jitter(1, 0.008), 1.019, 1.097),
        ...(source.tactics && {
          tactics: {
            ...source.tactics,
            willing: bound(source.tactics.willing + jitter(2, 0.05), 0.15, 0.7),
          },
        }),
        ...(source.abilities && {
          abilities: {
            ...source.abilities,
            flat: bound(source.abilities.flat + jitter(3, 0.01), 0.95, 1.09),
            sprint: bound(source.abilities.sprint + jitter(4, 0.01), 0.95, 1.09),
          },
        }),
      };
    });
    // Preserve identities/kit order; spread the original six through the larger grid.
    const all = [...base, ...extra];
    const keys = new Map(
      all.map((r, i) => [
        r,
        i < MAX_FIELD ? (r.slot + 0.5) / MAX_FIELD : (i - MAX_FIELD + 0.5) / extra.length,
      ]),
    );
    const grid = [...all].sort((a, b) => keys.get(a)! - keys.get(b)!);
    return all.map((r, i) => ({ ...r, slot: grid.indexOf(r), lane: 0.3 + (i % 6) * 0.58 }));
  }
  if (!Number.isInteger(size) || size % 2 !== 0 || size < MIN_FIELD || size > MAX_FIELD) {
    throw new RangeError(
      `field: ${size} riders is not a field (even, ${MIN_FIELD} to ${MAX_FIELD})`,
    );
  }
  if (size === MIN_FIELD) return ROSTER;
  const added = RESERVES.slice(0, size - MIN_FIELD);
  const keyed = [
    ...ROSTER.map((rider) => ({ rider, key: ((rider.slot + 0.5) / ROSTER.length) * SIX_REACH })),
    ...added.map((rider, j) => ({ rider, key: (j + 0.5) / added.length })),
  ];
  const grid = [...keyed].sort((a, b) => a.key - b.key);
  return keyed.map((entry) => ({ ...entry.rider, slot: grid.indexOf(entry) }));
}

/** `?field=6`, `=12` or `=20`: the size asked for, or the nearest on offer; twelve without it. */
export function parseField(params: URLSearchParams): number {
  const asked = Number(params.get('field') ?? '');
  if (!Number.isFinite(asked) || asked <= 0) return DEFAULT_FIELD;
  return FIELD_SIZES.reduce((best, size) =>
    Math.abs(size - asked) < Math.abs(best - asked) ? size : best,
  );
}

/** The field the game ships, ridden on `course`: `DEFAULT_FIELD` riders with their attacks placed. */
export function shippedRoster(course: CourseDefinition): RiderProfile[] {
  return rosterFor(course, fieldPlan());
}

/** Where the best times of a field of `size` are kept: the six's keep their old store. */
export function bestsKey(size: number): string {
  return size === MIN_FIELD ? 'winters-arcade.bests' : `winters-arcade.bests.field${size}`;
}

const COUNTS = ['Six', 'Eight', 'Ten', 'Twelve', 'Fourteen', 'Sixteen', 'Eighteen', 'Twenty'];

/** A course's blurb for a field of `size`: its `{riders}` is the count in words ("Twelve riders."). */
export function riderCount(blurb: string, size: number): string {
  return blurb.replace('{riders}', COUNTS[(size - MIN_FIELD) / 2] ?? String(size));
}
