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
  rows: { orchard: 1 },
  roadside: [],
  backdrop: 'foothills',
});

const FARMLAND: ZoneRecipe = recipe({
  id: 'valley-floor-farmland',
  ground: 'plowed',
  trees: { density: 0.35, mix: { valleyOak: 1 } },
  rows: { windbreak: 0.3 },
  roadside: ['irrigation-ditch'],
  backdrop: 'flat-east',
});

const ORCHARD: ZoneRecipe = recipe({
  id: 'orchard',
  ground: 'orchardFloor',
  trees: { density: 0.3, mix: { valleyOak: 1 } },
  rows: { orchard: 1, windbreak: 0.2 },
  roadside: ['orchard-gate'],
  backdrop: 'foothills',
});

const FOOTHILL: ZoneRecipe = recipe({
  id: 'dry-foothill',
  ground: 'dryGold',
  trees: { density: 0.9, mix: { foothillOak: 3, valleyOak: 1 } },
  rows: {},
  roadside: [],
  backdrop: 'foothills',
});

const DESCENT: ZoneRecipe = recipe({
  id: 'descent',
  ground: 'hillGrass',
  trees: { density: 1.1, mix: { valleyOak: 2, foothillOak: 2 } },
  rows: {},
  roadside: [],
  backdrop: 'ridges',
});

const VALLEY: ZoneRecipe = recipe({
  id: 'valley',
  ground: 'hillGrass',
  trees: { density: 0.8, mix: { valleyOak: 3, foothillOak: 1, riparian: 1 } },
  rows: { windbreak: 0.15 },
  roadside: [],
  backdrop: 'ridges',
});

const CREEK: ZoneRecipe = recipe({
  id: 'creek-corridor',
  ground: 'dryGold',
  trees: { density: 1.2, mix: { riparian: 3, valleyOak: 2 } },
  rows: {},
  roadside: ['creek-bank'],
  backdrop: 'flat-east',
});

/** The full lap, one recipe to a sector in road order: farmland (three), orchard (two), climb, descent, valley, creek. */
const WINTERS: readonly ZoneRecipe[] = [
  FARMLAND,
  FARMLAND,
  recipe({ ...FARMLAND, id: 'valley-floor-windbreaks', rows: { windbreak: 0.8 } }),
  ORCHARD,
  ORCHARD,
  FOOTHILL,
  DESCENT,
  VALLEY,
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
