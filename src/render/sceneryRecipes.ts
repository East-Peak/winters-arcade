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
  rows: { orchard: 0.35, almond: 0.15, windbreak: 0.35 },
  shoulder: { color: 0xb9aa98, out: 8.5 },
  relief: { mult: 0.12, reach: 400 },
  roadside: [
    { id: 'wire-fence', every: 40, side: 0, lateral: 7 },
    { id: 'utility-pole', every: 60, side: 1, lateral: 8.5 },
    { id: 'standpipe', every: 220, side: 1, lateral: 9 },
    { id: 'mailbox-cluster', every: 300, side: 1, lateral: 6 },
    { id: 'barn', every: 400, side: 1, lateral: 45 },
    { id: 'lattice-tower', every: 150, side: -1, lateral: 190 },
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
    { id: 'wire-fence', every: 40, side: 0, lateral: 7 },
    { id: 'overpass', every: 300, side: 0, lateral: 0 },
    { id: 'stop-sign', every: 300, side: 1, lateral: 5 },
    { id: 'diamond-sign', every: 150, side: 1, lateral: 5 },
    { id: 'ditch', every: 100, side: 1, lateral: 8 },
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
    { id: 'hulls', every: 25, side: 0, lateral: 5 },
    { id: 'farm-gate', every: 250, side: 1, lateral: 8 },
    { id: 'orchard-tractor', every: 400, side: 1, lateral: 20 },
    { id: 'standpipe', every: 200, side: -1, lateral: 9 },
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
    { id: 'post-fence', every: 30, side: 0, lateral: 6.5 },
    { id: 'pipe-gate', every: 300, side: 1, lateral: 7 },
    { id: 'hay-stack', every: 250, side: -1, lateral: 22 },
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
  roadside: [
    { id: 'post-fence', every: 30, side: 0, lateral: 6.5 },
    { id: 'weathered-barn', every: 300, side: -1, lateral: 40 },
    { id: 'corral', every: 300, side: -1, lateral: 22 },
    { id: 'culvert-headwall', every: 150, side: 1, lateral: 6 },
  ],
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
    { id: 'curve-sign', every: 100, side: 1, lateral: 5 },
    { id: 'cattle-gate', every: 400, side: 1, lateral: 7 },
    { id: 'rock-outcrop', every: 150, side: -1, lateral: 9 },
    { id: 'snag', every: 120, side: 1, lateral: 14 },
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
    { id: 'guardrail', every: 40, side: 1, lateral: 4.6 },
    { id: 'chevron-board', every: 80, side: 0, lateral: 5 },
    { id: 'rock-outcrop', every: 130, side: -1, lateral: 9 },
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
    { id: 'narrow-bridge', every: 400, side: 0, lateral: 0 },
    { id: 'utility-pole', every: 60, side: -1, lateral: 8 },
    { id: 'ranchette', every: 300, side: -1, lateral: 30 },
    { id: 'mailbox-cluster', every: 250, side: 1, lateral: 6 },
    { id: 'tank-house', every: 500, side: 1, lateral: 25 },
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
    { id: 'mile-marker', every: 160, side: 1, lateral: 5 },
    { id: 'canal-bridge', every: 800, side: 0, lateral: 0 },
    { id: 'check-gate', every: 400, side: 1, lateral: 10 },
    { id: 'school', every: 800, side: 1, lateral: 40 },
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
