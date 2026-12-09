import { lapLength, type CourseDefinition, type Lake } from '../track/course';
import { lookForCourse, type CourseLook, type LookStretch } from './courseLook';
import { makeTable, type SceneryTable, type ZoneRecipe } from './sceneryZones';

const handmade = new Set(['winters', 'slice', 'berkeley', 'pescadero']);
const looks = new Map<string, CourseLook>();

/** Call from the application/registry composition boundary BEFORE loading/rendering the track.
 * Never call from src/track: the simulation's dependency graph must stay render-free.
 * Registration is startup-only: existing terrain/lake caches are not hot-reloaded.
 */
export function registerCourseLook(
  id: string,
  ...data: [look: CourseLook] | [sheet: unknown, courseJson: unknown]
): void {
  if (!handmade.has(id))
    looks.set(id, data.length === 1 ? data[0] : lookForCourse(id, data[0], data[1]));
}
export function registeredLook(id: string): CourseLook | undefined {
  return handmade.has(id) ? undefined : looks.get(id);
}

/** The compiler compresses sectors independently. Clamp outside its sampled route. */
function gameAt(course: CourseDefinition, real: number): number {
  const sectors = course.sectors;
  const z = sectors.find((s) => real < s.realEndM) ?? sectors[sectors.length - 1]!;
  const k = Math.min(
    1,
    Math.max(0, (real - z.realStartM) / Math.max(1, z.realEndM - z.realStartM)),
  );
  return z.gameStart + k * (z.gameEnd - z.gameStart);
}

function zoneRecipe(look: CourseLook, stretch: LookStretch, from: number, to: number): ZoneRecipe {
  const b = stretch.biome;
  const urban = b === 'city-streets' || b === 'business-park';
  const flat = urban || b === 'valley-farmland' || b === 'airport-flat-open';
  const forest = b === 'redwood' || b === 'wooded-foothill-pine';
  const green = look.season === 'green';
  const ground = urban
    ? 'townLot'
    : b === 'redwood'
      ? 'redwoodFloor'
      : green
        ? 'springGrass'
        : look.season === 'transition' || look.season === 'unknown'
          ? 'hayGrain'
          : b === 'valley-farmland' && stretch.crops
            ? 'fieldPatchwork'
            : 'dryGold';
  const roadside: ZoneRecipe['roadside'] = urban
    ? [
        // Sparse existing blocks; the raised concrete apron supplies the pavement edge.
        { id: 'town-block', every: b === 'city-streets' ? 100 : 180, side: 0, lateral: 25 },
        { id: 'apron', every: 0, side: 0, lateral: 31, span: [from, to] },
        { id: 'lamp-post', every: 80, side: 1, lateral: 11 },
        { id: 'barrier-run', every: 0, side: 0, lateral: 9, span: [from, to] },
      ]
    : b === 'valley-farmland'
      ? [
          { id: 'barn', every: 600, side: 1, lateral: 45 },
          { id: 'wire-fence', every: 36, side: 0, lateral: 12 },
        ]
      : [{ id: 'paddle-post', every: 100, side: 1, lateral: 10 }];
  return {
    id: `default-${b}`,
    ground,
    trees: {
      density: Math.min(urban ? 0.15 : 1.2, stretch.density),
      spring: green,
      mix:
        b === 'redwood'
          ? { redwood: 1 }
          : b === 'wooded-foothill-pine'
            ? { grayPine: 3, foothillOak: 1 }
            : b === 'coast'
              ? { riparian: 1 }
              : { foothillOak: 3, valleyOak: 1 },
    },
    rows: b === 'valley-farmland' ? { orchard: stretch.orchard } : {},
    roadside,
    backdrop: flat ? 'valley' : 'hills',
    ...(flat ? { relief: { mult: 0.12, reach: 400 } } : {}),
    crops: b === 'valley-farmland' && stretch.crops,
    scrub: forest ? 0.2 : 0,
  };
}

export function defaultScenery(course: CourseDefinition): SceneryTable | undefined {
  const look = registeredLook(course.id);
  if (!look) return undefined;
  const zones = look.stretches.flatMap((s) => {
    const from = gameAt(course, s.fromM),
      to = gameAt(course, s.toM);
    return to > from ? [{ from, to, recipe: zoneRecipe(look, s, from, to) }] : [];
  });
  if (!zones.length)
    return makeTable([
      {
        from: 0,
        to: lapLength(course),
        recipe: zoneRecipe(look, look.stretches[0]!, 0, lapLength(course)),
      },
    ]);
  zones[0]!.from = 0;
  zones[zones.length - 1]!.to = lapLength(course);
  return makeTable(zones, undefined, course.loop !== undefined);
}

/** Approximate water only: the sheet supplies side/spans, not shore polygons or widths.
 * Narrow at both ends, bounded width, and never bridge disconnected survey spans.
 */
export function defaultWater(course: CourseDefinition): Lake[] {
  const look = registeredLook(course.id);
  if (!look) return [];
  return look.water.flatMap((w, i): Lake[] => {
    const from = gameAt(course, w.fromM),
      to = gameAt(course, w.toM);
    if (to <= from) return [];
    return [
      {
        id: `default-water-${i}`,
        name: '',
        side: w.side,
        from,
        to,
        shore: [
          [from, 60, 68],
          [(from + to) / 2, 40, w.kind === 'sea' ? 440 : 220],
          [to, 60, 68],
        ],
      },
    ];
  });
}
