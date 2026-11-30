import { lapLength, type CourseDefinition } from '../track/course';
import { makeTable, type SceneryTable, type ZoneRecipe } from './sceneryZones';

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

/*
 * The full lap, from the real-course study (late August). One recipe to a sector, in road order.
 * Items marked (guess) were not confirmed; retune them here.
 */

/** Winters Rd: the dead-flat valley floor, a patchwork of fields with orchard blocks and farmsteads. */
const VALLEY_FLOOR: ZoneRecipe = recipe({
  id: 'valley-floor',
  ground: 'fieldPatchwork',
  trees: { density: 0.12, mix: { valleyOak: 1 } },
  rows: { orchard: 0.15, almond: 0.06, windbreak: 0.2 },
  shoulder: { color: 0xb9aa98, out: 8.5 },
  relief: { mult: 0.12, reach: 400 },
  roadside: [
    // The start: gantry at the line, two town blocks, lamp posts, a truss bridge, a crowd behind barriers.
    { id: 'start-gantry', every: 0, side: 1, lateral: 0, at: [40] },
    { id: 'town-block', every: 0, side: 0, lateral: 20, at: [16, 46] },
    { id: 'lamp-post', every: 14, side: 0, lateral: 10.5, span: [2, 62] },
    { id: 'truss-bridge', every: 0, side: 1, lateral: 55, at: [120] },
    { id: 'crowd', every: 4.4, side: 0, lateral: 12, span: [6, 64] },
    // Then the farm country.
    { id: 'wire-fence', every: 9, side: 0, lateral: 10.5, span: [80, 1100] },
    { id: 'utility-pole', every: 35.4, side: -1, lateral: 13, span: [80, 1100] },
    { id: 'farmstead', every: 350, side: 1, lateral: 42, span: [150, 1100] },
    { id: 'standpipe', every: 220, side: 1, lateral: 11, span: [80, 1100] },
    { id: 'haul-truck', every: 0, side: 1, lateral: 26, at: [640] },
    { id: 'embankment', every: 0, side: -1, lateral: 105, span: [80, 1100], count: 3 },
    { id: 'lattice-tower', every: 220, side: -1, lateral: 150, span: [80, 1100] },
  ],
  backdrop: 'valley',
});

/** Allendale: the interchange, fields to the road and an overpass. */
const INTERCHANGE: ZoneRecipe = recipe({
  id: 'interchange',
  ground: 'fieldPatchwork',
  trees: { density: 0.08, mix: { valleyOak: 1 } },
  rows: { orchard: 0.2 },
  shoulder: { color: 0xb9aa98, out: 8.5 },
  relief: { mult: 0.12, reach: 400 },
  roadside: [
    { id: 'wire-fence', every: 9, side: 0, lateral: 10.5 },
    { id: 'embankment', every: 0, side: -1, lateral: 105, count: 1 },
    { id: 'overpass', every: 0, side: -1, lateral: 105, at: [1170] },
    { id: 'highway-sign', every: 0, side: 1, lateral: 13, at: [1180] },
    { id: 'stop-sign', every: 0, side: 1, lateral: 10, count: 1 },
    { id: 'ditch', every: 0, side: 1, lateral: 12, at: [1160] },
    { id: 'culvert-headwall', every: 0, side: 1, lateral: 12, at: [1200] },
  ],
  backdrop: 'valley',
});

/** Timm: walnut walls both sides, a block of almonds, hulls on the shoulder. */
const ORCHARD_WALLS: ZoneRecipe = recipe({
  id: 'orchard-walls',
  ground: 'orchardFloor',
  trees: { density: 0.04, mix: { valleyOak: 1 } },
  rows: { orchard: 1, almond: 0.25 },
  // Walnut walls: 9 to 11 m, crowns nearly touching across the 9 m rows, 9 m off the road edge.
  rowSize: { width: 1.3, height: 1.9 },
  rowFirst: 12.5,
  shoulder: { color: 0xb2a28f, out: 6 },
  relief: { mult: 0.12, reach: 400 },
  roadside: [
    { id: 'pipe-gate', every: 250, side: 1, lateral: 9 },
    { id: 'standpipe', every: 200, side: -1, lateral: 9.5 },
    { id: 'orchard-tractor', every: 0, side: 1, lateral: 9, at: [1700] },
    { id: 'stop-sign', every: 0, side: 1, lateral: 9, at: [1975] },
  ],
  backdrop: 'valley',
});

/** The foothill toe: orchards thin out over the first stretch, valley oaks come in. */
const FOOTHILL_TOE: ZoneRecipe = recipe({
  id: 'foothill-toe',
  ground: 'dryGold',
  trees: { density: 1.3, mix: { valleyOak: 1 } },
  // The orchard thins out over 150 m into the hill.
  rows: { orchard: 1 },
  rowsEnd: { orchard: 0 },
  rowsFade: 150,
  shoulder: { color: 0xc9ad7a, out: 7.5 },
  roadside: [
    { id: 'rail-fence', every: 7.2, side: 0, lateral: 10 },
    { id: 'pipe-gate', every: 0, side: 1, lateral: 10, at: [2150] },
    { id: 'weathered-barn', every: 0, side: -1, lateral: 45, at: [2200] },
    { id: 'hay-stack', every: 0, side: -1, lateral: 36, at: [2222] },
    { id: 'culvert-headwall', every: 0, side: 1, lateral: 11, at: [2120] },
  ],
  backdrop: 'hills',
});

/** The feed zone's stretch: gold grass and broad oaks, a fence, a barn. */
const FEED_REACH: ZoneRecipe = recipe({
  id: 'feed-reach',
  ground: 'dryGold',
  trees: { density: 1.3, mix: { valleyOak: 1 } },
  rows: {},
  shoulder: { color: 0xcaa872, out: 8.5 },
  roadside: [{ id: 'rail-fence', every: 7.2, side: -1, lateral: 10 }],
  backdrop: 'hills',
});

/** The climb: sparse blue oaks, gray pines, scrub, rock cuts; a wide hazy valley at the top. */
const CLIMB: ZoneRecipe = recipe({
  id: 'climb',
  ground: 'hillGrass',
  trees: { density: 0.85, mix: { foothillOak: 3, grayPine: 2, valleyOak: 0.3, burntSnag: 0.28 } },
  rows: {},
  scrub: 0.5,
  shoulder: { color: 0xc4a066, out: 8.5 },
  roadside: [
    { id: 'curve-sign', every: 0, side: 1, lateral: 9.5, count: 3 },
    { id: 'road-cut', every: 0, side: 1, lateral: 13 },
    { id: 'pipe-gate', every: 0, side: 1, lateral: 10, at: [2760] },
    { id: 'rock-outcrop', every: 140, side: 1, lateral: 11 },
    { id: 'vulture', every: 0, side: 1, lateral: 30, at: [3320, 3395] },
    { id: 'crowd', every: 4.5, side: 0, lateral: 10.5, span: [3388, 3416] },
  ],
  backdrop: 'hills',
});

/** The descent: oak canopy in the dips, guardrail, chevrons on the bends. */
const DESCENT: ZoneRecipe = recipe({
  id: 'descent',
  ground: 'hillGrass',
  trees: { density: 1.2, mix: { valleyOak: 3, foothillOak: 2, grayPine: 1 } },
  rows: {},
  scrub: 0.4,
  shoulder: { color: 0xc09b60, out: 8 },
  roadside: [
    { id: 'guardrail', every: 0, side: 1, lateral: 9.2, count: 3 },
    { id: 'chevron-board', every: 0, side: 1, lateral: 9.2 },
    { id: 'rock-outcrop', every: 130, side: 1, lateral: 11 },
  ],
  backdrop: 'hills',
});

/** Pleasants Valley: walnut and cherry blocks, ranchettes, narrow bridges, low gold hills. */
const SMALL_VALLEY: ZoneRecipe = recipe({
  id: 'small-valley',
  ground: 'orchardFloor',
  trees: { density: 0.3, mix: { valleyOak: 2, foothillOak: 1 } },
  rows: { orchard: 0.7, almond: 0.1 },
  shoulder: { color: 0xb8a88f, out: 6.5 },
  relief: { mult: 0.5, reach: 150 },
  roadside: [
    { id: 'narrow-bridge', every: 0, side: 1, lateral: 9.5, count: 2 },
    { id: 'utility-pole', every: 35.4, side: -1, lateral: 12.5 },
    { id: 'ranchette', every: 0, side: -1, lateral: 36, at: [4480, 4780, 5060] },
    { id: 'produce-stand', every: 0, side: 1, lateral: 14.5, at: [4600] },
    { id: 'mailbox-cluster', every: 250, side: 1, lateral: 10 },
    { id: 'tank-house', every: 0, side: 1, lateral: 28, at: [4900] },
  ],
  backdrop: 'hills',
});

/** Putah Creek Rd: a cottonwood and oak corridor on the left, orchard blocks on the right. */
const CREEK: ZoneRecipe = recipe({
  id: 'creek-corridor',
  ground: 'dryGold',
  trees: {
    density: 1.1,
    mix: { riparian: 3, valleyOak: 2, silverSnag: 0.45 },
    sideOnly: { riparian: -1, valleyOak: -1, silverSnag: -1 },
  },
  rows: { orchard: 0.8 },
  rowSide: { orchard: 1 },
  shoulder: { color: 0xc6a770, out: 8 },
  relief: { mult: 0.35, reach: 400 },
  roadside: [
    { id: 'mile-marker', every: 160, side: 1, lateral: 10 },
    { id: 'school', every: 0, side: 1, lateral: 35, at: [5700] },
    { id: 'sheep-flock', every: 0, side: 1, lateral: 28, at: [5480] },
    { id: 'canal', every: 0, side: 0, lateral: 0, at: [5865] },
    { id: 'crowd', every: 5.5, side: 0, lateral: 11, span: [5880, 5984] },
  ],
  backdrop: 'valley',
});

/** Per sector, in road order. */
const WINTERS: readonly ZoneRecipe[] = [
  VALLEY_FLOOR,
  INTERCHANGE,
  ORCHARD_WALLS,
  FOOTHILL_TOE,
  FEED_REACH,
  CLIMB,
  DESCENT,
  SMALL_VALLEY,
  CREEK,
];

/** Per sector, in road order; a course with no entry here is one zone of today's look. */
const PER_SECTOR: Readonly<Record<string, readonly ZoneRecipe[]>> = { winters: WINTERS };

/** The scenery table of a course: its sectors' ranges, read from the course, with a recipe each. */
export function sceneryFor(course: CourseDefinition): SceneryTable {
  const recipes = PER_SECTOR[course.id];
  if (!recipes) return makeTable([{ from: 0, to: lapLength(course), recipe: ROLLING }]);
  if (recipes.length !== course.sectors.length) {
    throw new RangeError(
      `${course.id}: ${recipes.length} recipes for ${course.sectors.length} sectors`,
    );
  }
  return makeTable(
    course.sectors.map((sector, i) => ({
      from: sector.gameStart,
      to: sector.gameEnd,
      recipe: recipes[i] as ZoneRecipe,
    })),
  );
}
