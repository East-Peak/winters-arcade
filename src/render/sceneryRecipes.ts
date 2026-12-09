import { defaultScenery } from './defaultLook';
import { lapLength, type CourseDefinition } from '../track/course';
import {
  makeTable,
  type RoadsideSet,
  type SceneryTable,
  type Side,
  type ZoneRecipe,
} from './sceneryZones';

/*
 * What grows along each course, as data. The scenery asks a course for its table; nothing here is
 * read by the track or the sim. Placeholder recipes: central-California late-summer defaults,
 * easy to retune one line at a time.
 */

const recipe = (r: ZoneRecipe): ZoneRecipe => r;

/** Today's look: scattered oaks on dry gold hills. The slice's one zone. */
const ROLLING: ZoneRecipe = recipe({
  id: 'rolling-oaks',
  ground: 'dryGold',
  trees: { density: 1, mix: { valleyOak: 1 } },
  rows: {},
  roadside: [],
  backdrop: 'hills',
});

/**
 * Berkeley Hills in spring, when the race is run: the East Bay hills green, with darker folds,
 * foothill and valley oaks in fresh leaf scattered thin, a few pines. One zone for the whole lap.
 * The reservoirs are the course's own water (`course.water`), not part of the zone.
 */
const EAST_BAY_OAKS: ZoneRecipe = recipe({
  id: 'east-bay-oaks',
  ground: 'springGrass',
  trees: { density: 0.8, mix: { foothillOak: 3, valleyOak: 2, grayPine: 0.2 }, spring: true },
  rows: {},
  scrub: 0.4,
  shoulder: { color: 0xc09b60, out: 8 },
  roadside: [],
  backdrop: 'hills',
});

/** Cool, shaded redwood groves on the climbs and inland descents. */
const PESCADERO_FOREST: ZoneRecipe = recipe({
  id: 'pescadero-forest',
  ground: 'redwoodFloor',
  trees: { density: 1.6, mix: { redwood: 12, riparian: 1 } },
  rows: {},
  scrub: 0.5,
  shoulder: { color: 0xb8a88f, out: 6.5 },
  roadside: [],
  backdrop: 'hills',
});

/** Green coastal farms; the ocean is drawn by the water pass. */
const PESCADERO_FARMLAND: ZoneRecipe = recipe({
  id: 'pescadero-farmland',
  ground: 'coastalFields',
  trees: { density: 0.15, mix: { riparian: 2, valleyOak: 1 }, spring: true },
  rows: {},
  relief: { mult: 0.35, reach: 250 },
  shoulder: { color: 0xb9aa98, out: 8.5 },
  roadside: [
    { id: 'wire-fence', every: 18, side: 0, lateral: 11 },
    { id: 'home', every: 0, side: -1, lateral: 25, at: [18, 70, 130] },
    { id: 'home', every: 0, side: 1, lateral: 27, at: [42, 105, 175] },
    { id: 'barn', every: 0, side: 1, lateral: 44, at: [250] },
  ],
  backdrop: 'valley',
});

const PESCADERO_WOODED = new Set([
  'stage-road-first-climb',
  'stage-road-descent',
  'stage-road-second-climb',
  'pescadero-road',
  'haskins-hill',
  'loma-mar-descent',
]);

/*
 * The full lap, from the open-map study of the real roads (OpenStreetMap and the USDA cropland
 * layer, late August). Zones are cut at game meters, read from the study's row-per-100-m data; a
 * zone's recipe says what grows there and what stands beside the road. Retune a line at a time.
 */

const VALLEY_SHOULDER = { color: 0xb9aa98, out: 8.5 } as const;
const FLAT = { mult: 0.12, reach: 400 } as const;

/** Rural homes (a house, a shed, a yard oak, a drive and a mailbox) on one side at the given laps. */
const homes = (side: Side, lateral: number, at: readonly number[]): RoadsideSet => ({
  id: 'home',
  every: 0,
  side,
  lateral,
  at,
});

/** A wire fence along both sides of the road, between two laps. */
const wireFence = (from: number, to: number): RoadsideSet => ({
  id: 'wire-fence',
  every: 9,
  side: 0,
  lateral: 10.5,
  span: [from, to],
});

/** Pleasants Creek: a shallow channel and a line of trees on the left, between two laps. */
const creek = (from: number, to: number): RoadsideSet[] => [
  { id: 'creek-bed', every: 0, side: -1, lateral: 20, span: [from, to] },
  { id: 'creek-trees', every: 0, side: -1, lateral: 20, span: [from, to] },
];

/** The start downtown: brick blocks, lamp posts, awnings, the gantry, barriers and a crowd, a few street trees. */
const TOWN: ZoneRecipe = {
  id: 'start-town',
  ground: 'townLot',
  trees: { density: 0.5, mix: { valleyOak: 1 } },
  rows: {},
  shoulder: VALLEY_SHOULDER,
  relief: FLAT,
  roadside: [
    { id: 'start-gantry', every: 0, side: 1, lateral: 0, at: [40] },
    { id: 'town-block', every: 0, side: 0, lateral: 20, at: [16, 46] },
    { id: 'lamp-post', every: 14, side: 0, lateral: 9.6, span: [2, 62] },
    { id: 'crowd', every: 6.6, side: 0, lateral: 12, span: [6, 64] },
    // The paved lot ends square just past the last building and the crowd; a short dirt fade follows.
    { id: 'apron', every: 0, side: 0, lateral: 34, span: [0, 66] },
    { id: 'apron-fade', every: 0, side: 0, lateral: 34, span: [66, 80] },
  ],
  backdrop: 'valley',
};

/** The town gives way to the country: the orchard rows come in. */
const TOWN_EDGE: ZoneRecipe = {
  id: 'town-edge',
  ground: 'orchardFloor',
  trees: { density: 0.3, mix: { valleyOak: 1 } },
  rows: { orchard: 0 },
  rowsEnd: { orchard: 1 },
  rowsFade: 70,
  rowSideShare: { [-1]: 1.6, 1: 0.4 },
  shoulder: VALLEY_SHOULDER,
  relief: FLAT,
  roadside: [],
  backdrop: 'valley',
};

/** Orchard at the road edge: the left continuous, the right in parts, to the end of the orchard. */
const START: ZoneRecipe = {
  id: 'start-orchard',
  ground: 'orchardFloor',
  trees: { density: 0.1, mix: { valleyOak: 1 } },
  rows: { orchard: 1 },
  // The left is continuous (a share above one rides over the blend at the end); the right comes in parts.
  rowSideShare: { [-1]: 1.6, 1: 0.4 },
  shoulder: VALLEY_SHOULDER,
  relief: FLAT,
  roadside: [],
  backdrop: 'valley',
};

/** The straight beside the interstate: open dry grass and bare ground on the right, the interstate on the left. */
const STRAIGHT: ZoneRecipe = {
  id: 'open-straight',
  ground: 'dryPasture',
  trees: { density: 0.12, mix: { valleyOak: 1 } },
  rows: {},
  shoulder: VALLEY_SHOULDER,
  relief: FLAT,
  roadside: [
    wireFence(480, 1100),
    homes(1, 40, [640]),
    { id: 'barn', every: 0, side: 1, lateral: 54, at: [840] },
    { id: 'hay-stack', every: 0, side: 1, lateral: 38, at: [866] },
    {
      id: 'interstate',
      every: 0,
      side: -1,
      lateral: 22,
      profile: [
        [293, 460],
        [469, 105],
        [528, 54],
        [572, 22],
        [1000, 22],
      ],
    },
    { id: 'overpass', every: 0, side: -1, lateral: 62, at: [1098] },
    // The road that would have gone straight on where the race road turns: a short dead end with a barrier.
    { id: 'dead-end', every: 0, side: 0, lateral: 0, at: [1058] },
    { id: 'highway-sign', every: 0, side: 1, lateral: 13, at: [1050] },
  ],
  backdrop: 'valley',
};

/** The first cross road: open pasture, a string of houses set back on the left, a canal under the road. */
const PASTURE_ROW: ZoneRecipe = {
  id: 'pasture-houses',
  ground: 'dryPasture',
  trees: { density: 0.15, mix: { valleyOak: 1 } },
  rows: {},
  shoulder: VALLEY_SHOULDER,
  relief: FLAT,
  roadside: [
    wireFence(1100, 1400),
    homes(-1, 26, [1147, 1185, 1226, 1272, 1318, 1355, 1392]),
    { id: 'canal', every: 0, side: 0, lateral: 0, at: [1244] },
    { id: 'stop-sign', every: 0, side: 1, lateral: 10, count: 1 },
  ],
  backdrop: 'valley',
};

/** Hay and grain: stubble gold and a few green hay fields, the densest rural homes on the lap, little orchard. */
const HAY_HOMES: ZoneRecipe = {
  id: 'hay-homes',
  ground: 'hayGrain',
  trees: { density: 0.1, mix: { valleyOak: 1 } },
  rows: { orchard: 0.09, almond: 0.02 },
  shoulder: VALLEY_SHOULDER,
  relief: FLAT,
  roadside: [
    wireFence(1400, 1995),
    homes(-1, 24, [1438, 1526, 1589, 1745, 1809]),
    homes(-1, 34, [1610, 1758]),
    homes(1, 28, [1636, 1800, 1979]),
    homes(1, 36, [1620, 1655, 1735]),
    { id: 'utility-pole', every: 35.4, side: -1, lateral: 12, span: [1620, 1752] },
    { id: 'bridge', every: 0, side: 1, lateral: 0, at: [1500, 1660] },
    { id: 'stop-sign', every: 0, side: 1, lateral: 10, at: [1975] },
  ],
  backdrop: 'valley',
};

/** The foot of the climb and the feed zone: dry grass and homes, a transmission line over the road. */
const FOOT: ZoneRecipe = {
  id: 'grass-homes',
  ground: 'dryPasture',
  trees: { density: 0.5, mix: { valleyOak: 1 } },
  rows: {},
  shoulder: { color: 0xc9ad7a, out: 8 },
  roadside: [
    { id: 'rail-fence', every: 7.2, side: 0, lateral: 10, span: [2005, 2600] },
    homes(1, 30, [2060, 2160]),
    homes(-1, 24, [2352, 2470]),
    homes(-1, 40, [2405, 2543]),
    { id: 'pipe-gate', every: 0, side: 1, lateral: 10, at: [2150] },
    { id: 'power-crossing', every: 0, side: 0, lateral: 0, at: [2568] },
  ],
  backdrop: 'hills',
};

/** The climb, mostly open grass: a few scattered oaks, a few gray pines, scrub, rock cuts. */
const climb = (
  id: string,
  density: number,
  mix: ZoneRecipe['trees']['mix'],
  roadside: readonly RoadsideSet[],
  sideOnly?: ZoneRecipe['trees']['sideOnly'],
): ZoneRecipe => ({
  id,
  ground: 'hillGrass',
  trees: { density, mix, ...(sideOnly ? { sideOnly } : {}) },
  rows: {},
  scrub: 0.5,
  shoulder: { color: 0xc4a066, out: 8.5 },
  roadside: [
    { id: 'rock-outcrop', every: 140, side: 1, lateral: 11 },
    // A county road's furniture: a mile post every 300 m on the right, a white paddle post every 48 m on the left.
    { id: 'mile-marker', every: 300, side: 1, lateral: 9.7 },
    { id: 'paddle-post', every: 48, side: -1, lateral: 9.7 },
    ...roadside,
  ],
  backdrop: 'hills',
});
const OPEN_OAKS = { foothillOak: 3, valleyOak: 1, grayPine: 0.2 } as const;
const CLIMB_OPEN_A = climb('climb-open-a', 0.18, OPEN_OAKS, [
  homes(1, 30, [2722]),
  { id: 'curve-sign', every: 0, side: 1, lateral: 9.5, count: 1 },
  { id: 'county-shield', every: 0, side: 1, lateral: 9.8, at: [2735] },
  { id: 'cattle-crossing', every: 0, side: 1, lateral: 9.8, at: [2650] },
  wireFence(2612, 2760),
  { id: 'boulder-cluster', every: 95, side: 0, lateral: 14 },
  { id: 'dry-wash', every: 0, side: 1, lateral: 0, at: [2735] },
  { id: 'oak-grove', every: 0, side: -1, lateral: 34, at: [2740] },
  // The ranch: a gate, a cattle guard and a dirt drive, a trough and a stock tank, the herd by the fence.
  { id: 'ranch-entrance', every: 0, side: -1, lateral: 10.5, at: [2685] },
]);
/** The oak woodland patch, denser on the left (the blue oaks are left-only). */
const CLIMB_WOODS = climb(
  'climb-woodland',
  3,
  { valleyOak: 3, foothillOak: 5, grayPine: 0.25 },
  [
    homes(1, 34, [2833]),
    { id: 'side-road', every: 0, side: 1, lateral: 0, at: [2872, 2932] },
    { id: 'side-road', every: 0, side: -1, lateral: 0, at: [2896] },
    { id: 'curve-sign', every: 0, side: 1, lateral: 9.5, count: 1 },
  ],
  { foothillOak: -1 },
);
const CLIMB_OPEN_B = climb('climb-open-b', 0.2, OPEN_OAKS, [
  wireFence(3030, 3100),
  { id: 'boulder-cluster', every: 95, side: 0, lateral: 14 },
  { id: 'oak-grove', every: 0, side: -1, lateral: 30, at: [3065] },
  { id: 'side-road', every: 0, side: -1, lateral: 0, at: [3077] },
]);
const CLIMB_COPSE = climb('climb-copse', 1.9, { valleyOak: 3, foothillOak: 1 }, []);
const CLIMB_OPEN_C = climb('climb-open-c', 0.2, OPEN_OAKS, [
  homes(-1, 26, [3179]),
  homes(-1, 46, [3190]),
  wireFence(3160, 3400),
  { id: 'boulder-cluster', every: 95, side: 0, lateral: 14 },
  { id: 'oak-grove', every: 0, side: -1, lateral: 40, at: [3350] },
  // The hilltop radio mast, on the uphill side, a blinking red light at its top.
  { id: 'radio-mast', every: 0, side: 1, lateral: 48, at: [3232] },
  { id: 'ranch-entrance', every: 0, side: 1, lateral: 10.5, at: [3275] },
  { id: 'curve-sign', every: 0, side: 1, lateral: 9.5, count: 1 },
  { id: 'advisory-curve', every: 0, side: 1, lateral: 9.8, count: 1 },
  { id: 'vulture', every: 0, side: 1, lateral: 30, at: [3320, 3395] },
  { id: 'crowd', every: 6.75, side: 0, lateral: 10.5, span: [3388, 3416] },
]);

/** The descent: an open oak-grass hillside, a barn at the bottom, guardrail and chevrons on the bends. */
const DESCENT: ZoneRecipe = {
  id: 'descent',
  ground: 'hillGrass',
  trees: { density: 0.55, mix: { valleyOak: 3, foothillOak: 2, grayPine: 0.2 } },
  rows: {},
  scrub: 0.4,
  shoulder: { color: 0xc09b60, out: 8 },
  roadside: [
    { id: 'guardrail', every: 0, side: 1, lateral: 9.2, count: 3 },
    { id: 'chevron-board', every: 0, side: 1, lateral: 9.2 },
    { id: 'rock-outcrop', every: 130, side: 1, lateral: 11 },
    { id: 'mile-marker', every: 300, side: 1, lateral: 9.7 },
    { id: 'paddle-post', every: 48, side: -1, lateral: 9.7 },
    { id: 'county-shield', every: 0, side: -1, lateral: 9.8, at: [3870] },
    { id: 'advisory-curve', every: 0, side: 1, lateral: 9.8, count: 2 },
    { id: 'barn', every: 0, side: 1, lateral: 62, at: [4228] },
    // The descent's two landmarks: a fruit stand pulled off the road, a hay barn with a rusted roof on the hill.
    { id: 'fruit-stand', every: 0, side: -1, lateral: 15, at: [3893] },
    { id: 'oak-grove', every: 0, side: 1, lateral: 32, at: [3520, 4160] },
    { id: 'boulder-cluster', every: 75, side: 0, lateral: 14 },
    { id: 'dry-wash', every: 0, side: 1, lateral: 0, at: [3615] },
    { id: 'oak-grove', every: 0, side: -1, lateral: 34, at: [3700] },
    { id: 'hay-barn', every: 0, side: 1, lateral: 42, at: [4095] },
  ],
  backdrop: 'hills',
};

/** Grass and hay, few buildings; Pleasants Creek runs beside the road with its bridges. */
const valley = (
  id: string,
  ground: ZoneRecipe['ground'],
  roadside: readonly RoadsideSet[],
  over: Partial<ZoneRecipe> = {},
): ZoneRecipe => ({
  id,
  ground,
  trees: { density: 0.4, mix: { valleyOak: 1, foothillOak: 2 } },
  rows: {},
  shoulder: { color: 0xb8a88f, out: 6.5 },
  relief: { mult: 0.5, reach: 150 },
  roadside,
  backdrop: 'hills',
  ...over,
});
/** The pole line of the small valley: from the house at 4480 to the last bridge. */
const POLES: RoadsideSet = {
  id: 'utility-pole',
  every: 35.4,
  side: -1,
  lateral: 12.5,
  span: [4450, 5225],
};
/** A line of power poles on the right, for the finale (the small valley's own line is on the left). */
const POLES_RIGHT = (from: number, to: number): RoadsideSet => ({
  id: 'utility-pole',
  every: 35.4,
  side: 1,
  lateral: 13,
  span: [from, to],
});
const PV_GRASS = valley(
  'hay-grass',
  'hayGrain',
  [
    POLES,
    homes(-1, 36, [4480]),
    // Irrigation: a pump house, a ditch in front of a farm lane with its gate, and a wheel line across the field.
    { id: 'pump-house', every: 0, side: 1, lateral: 24, at: [4350] },
    { id: 'ditch', every: 8, side: 1, lateral: 15, span: [4330, 4426] },
    { id: 'pipe-gate', every: 0, side: 1, lateral: 10.5, at: [4380] },
    { id: 'culvert-headwall', every: 0, side: 1, lateral: 15, at: [4380] },
    { id: 'wheel-line', every: 0, side: -1, lateral: 45, at: [4430] },
    { id: 'hay-stack', every: 0, side: -1, lateral: 36, at: [4560] },
  ],
  { rows: { windbreak: 0.8 } },
);
const PV_ORCHARD = valley(
  'creek-orchard',
  'hayGrain',
  [
    POLES,
    ...creek(4655, 5219),
    { id: 'narrow-bridge', every: 0, side: 1, lateral: 9.5, at: [4655] },
  ],
  { rows: { orchard: 1 }, rowSide: { orchard: 1 } },
);
const PV_CREEK = valley('creek-hay', 'hayGrain', [
  POLES,
  ...creek(4655, 5219),
  { id: 'wheel-line', every: 0, side: 1, lateral: 42, at: [4790] },
  { id: 'standpipe', every: 0, side: 1, lateral: 20, at: [4760, 5060] },
  { id: 'hay-stack', every: 0, side: 1, lateral: 38, at: [5000] },
  { id: 'bridge', every: 0, side: 1, lateral: 0, at: [4888, 4973, 5010, 5110, 5219] },
]);

/** The last road: grass, the creek's tall trees on the left, then orchard on both sides and the canal. */
const finale = (
  id: string,
  ground: ZoneRecipe['ground'],
  roadside: readonly RoadsideSet[],
  over: Partial<ZoneRecipe> = {},
): ZoneRecipe => ({
  id,
  ground,
  trees: { density: 0.2, mix: { valleyOak: 1 } },
  rows: {},
  shoulder: { color: 0xc6a770, out: 8 },
  relief: { mult: 0.35, reach: 400 },
  roadside,
  backdrop: 'valley',
  ...over,
});
const FIN_OPEN = finale(
  'open-grass',
  'dryPasture',
  [
    POLES_RIGHT(5240, 5540),
    { id: 'wheel-line', every: 0, side: 1, lateral: 44, at: [5290] },
    { id: 'pipe-gate', every: 0, side: -1, lateral: 10.5, at: [5320] },
  ],
  { rows: { windbreak: 0.6 } },
);
const FIN_CREEK = finale(
  'creek-trees',
  'dryPasture',
  [
    POLES_RIGHT(5240, 5540),
    { id: 'water-tower', every: 0, side: 1, lateral: 90, at: [5440] },
    // The creek's tall trees stand on the left, the creek 20 m away, up to the dam.
    { id: 'creek-trees', every: 0, side: -1, lateral: 20, span: [5380, 5478] },
    // The Putah South Canal crosses under the road at 5490, the diversion dam 44 m to the left of the bridge.
    { id: 'canal', every: 0, side: 0, lateral: 0, at: [5490] },
    { id: 'diversion-dam', every: 0, side: -1, lateral: 44, at: [5491] },
  ],
  {
    rows: { windbreak: 0.5 },
    // No water runs here (the creek ends at its last bridge, 5219): a few trees on the left, scattered.
    trees: {
      density: 0.15,
      mix: { riparian: 3, valleyOak: 2 },
      sideOnly: { riparian: -1, valleyOak: -1 },
    },
  },
);
/**
 * The line, 50 m past the canal bridge, at the school: the crowd and the course tape on both sides
 * up to it, the tents and a field lot on the right behind them, the barriers on for 80 m beyond.
 */
const FIN_LINE = finale(
  'school-line',
  'dryPasture',
  [
    { id: 'school', every: 0, side: -1, lateral: 39, at: [5545] },
    { id: 'crowd', every: 4, side: 0, lateral: 11, span: [5505, 5540] },
    { id: 'barrier-run', every: 0, side: 0, lateral: 11, span: [5540, 5620] },
    { id: 'course-tape', every: 0, side: 0, lateral: 13.5, span: [5505, 5540] },
    { id: 'finish-tents', every: 0, side: 1, lateral: 16, at: [5508] },
    { id: 'toilets', every: 0, side: 1, lateral: 16, at: [5538] },
    // The school's field lot: parked cars on a dirt lot, to the right behind the tents.
    { id: 'field-lot', every: 0, side: 1, lateral: 26, at: [5546] },
  ],
  { trees: { density: 0.05, mix: { valleyOak: 1 } } },
);
/** Orchard on both sides from the line to the town's edge, under the 115 kV line (5567). */
const FIN_ORCHARD = finale(
  'canal-orchard',
  'orchardFloor',
  [{ id: 'power-crossing', every: 0, side: 0, lateral: 0, at: [5567] }],
  { rows: { orchard: 1 }, trees: { density: 0.05, mix: { valleyOak: 1 } } },
);
/** The orchard thins as the road comes back into town: the lap's end joins its start (TOWN_EDGE, run the other way). */
const FIN_TOWN = finale('town-approach', 'orchardFloor', [], {
  rows: { orchard: 1 },
  rowsEnd: { orchard: 0.4 },
  rowsFade: 74,
  trees: { density: 0.1, mix: { valleyOak: 1 } },
});

/** The lap in game meters, in road order. */
const WINTERS: readonly { readonly to: number; readonly recipe: ZoneRecipe }[] = [
  { to: 80, recipe: TOWN },
  { to: 150, recipe: TOWN_EDGE },
  { to: 460, recipe: START },
  { to: 1100, recipe: STRAIGHT },
  { to: 1400, recipe: PASTURE_ROW },
  { to: 2000, recipe: HAY_HOMES },
  { to: 2600, recipe: FOOT },
  { to: 2760, recipe: CLIMB_OPEN_A },
  { to: 3030, recipe: CLIMB_WOODS },
  { to: 3100, recipe: CLIMB_OPEN_B },
  { to: 3160, recipe: CLIMB_COPSE },
  { to: 3400, recipe: CLIMB_OPEN_C },
  { to: 4300, recipe: DESCENT },
  { to: 4629, recipe: PV_GRASS },
  { to: 4716, recipe: PV_ORCHARD },
  { to: 5234, recipe: PV_CREEK },
  { to: 5368, recipe: FIN_OPEN },
  { to: 5505, recipe: FIN_CREEK },
  { to: 5547, recipe: FIN_LINE },
  { to: 5926, recipe: FIN_ORCHARD },
  { to: 6000, recipe: FIN_TOWN },
];

/** The scenery table of a course; a course with no table here is one zone of today's look. */
export function sceneryFor(course: CourseDefinition): SceneryTable {
  const compiled = defaultScenery(course);
  if (compiled) return compiled;
  if (course.id === 'pescadero') {
    return makeTable(
      course.sectors.map((sector) => ({
        from: sector.gameStart,
        to: sector.gameEnd,
        recipe: PESCADERO_WOODED.has(sector.name) ? PESCADERO_FOREST : PESCADERO_FARMLAND,
      })),
      undefined,
      course.loop !== undefined,
    );
  }
  if (course.id === 'berkeley') {
    return makeTable(
      [{ from: 0, to: lapLength(course), recipe: EAST_BAY_OAKS }],
      undefined,
      course.loop !== undefined,
    );
  }
  if (course.id !== 'winters') {
    return makeTable([{ from: 0, to: lapLength(course), recipe: ROLLING }]);
  }
  const length = lapLength(course);
  const last = WINTERS[WINTERS.length - 1]!;
  if (last.to !== length) {
    throw new RangeError(`${course.id}: the zones end at ${last.to}, the lap at ${length}`);
  }
  return makeTable(
    WINTERS.map((z, i) => ({ from: WINTERS[i - 1]?.to ?? 0, to: z.to, recipe: z.recipe })),
    undefined,
    course.loop !== undefined,
  );
}
