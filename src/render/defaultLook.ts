import { lapLength, type CourseDefinition, type Lake } from '../track/course';
import { lookForCourse, type CourseLook, type LookStretch } from './courseLook';
import { makeTable, type SceneryTable, type ZoneRecipe } from './sceneryZones';

const handmade = new Set(['winters', 'slice', 'berkeley', 'pescadero']);
const looks = new Map<string, CourseLook>();
const corners = new Map<string, readonly import('./urbanPlan').StreetCorner[]>();
export const urbanCorners = (id: string) => corners.get(id) ?? [];
export function registerUrbanCorners(
  id: string,
  data: readonly import('./urbanPlan').StreetCorner[],
): void {
  if (!handmade.has(id)) corners.set(id, data);
}
/** Variant choices explicitly requested for these compiled course identities; no landmark claims. */
const business = new Set([
  'golden-state-criterium',
  'golden-state-circuit-race',
  'dash-for-cash',
  'shea-center-criterium',
]);
export type UrbanStyle = 'city-streets' | 'business-park' | 'airport-flat-open';
export function urbanStyle(course: CourseDefinition): UrbanStyle | undefined {
  const look = registeredLook(course.id);
  if (!look) return undefined;
  if (course.id === 'uc-davis-flatlands-circuit') return 'airport-flat-open';
  if (business.has(course.id)) return 'business-park';
  return ['city-streets', 'business-park', 'airport-flat-open'].includes(look.biome)
    ? (look.biome as 'city-streets' | 'business-park' | 'airport-flat-open')
    : undefined;
}

/** Call from the application/registry composition boundary BEFORE loading/rendering the track.
 * Never call from src/track: the simulation's dependency graph must stay render-free.
 * Registration is startup-only: existing terrain/lake caches are not hot-reloaded.
 */
export function registerCourseLook(
  id: string,
  ...data: [look: CourseLook] | [sheet: unknown, courseJson: unknown]
): void {
  if (!handmade.has(id)) {
    const look = data.length === 1 ? data[0] : lookForCourse(id, data[0], data[1]);
    looks.set(
      id,
      id === 'nevada-city'
        ? {
            ...look,
            season: 'green',
            crowd: { beforeM: 60, afterM: 40 },
            sky: { ...look.sky, haze: 0.05, sun: 1 },
          }
        : look,
    );
  }
}
export function registeredLook(id: string): CourseLook | undefined {
  return handmade.has(id) ? undefined : looks.get(id);
}

/** The compiler compresses sectors independently. Clamp outside its sampled route. */
export function gameAt(course: CourseDefinition, real: number): number {
  const sectors = course.sectors;
  const z = sectors.find((s) => real < s.realEndM) ?? sectors[sectors.length - 1]!;
  const k = Math.min(
    1,
    Math.max(0, (real - z.realStartM) / Math.max(1, z.realEndM - z.realStartM)),
  );
  return z.gameStart + k * (z.gameEnd - z.gameStart);
}

function zoneRecipe(look: CourseLook, stretch: LookStretch): ZoneRecipe {
  if (look.id === 'nevada-city')
    return {
      id: 'nevada-city-hill-town',
      ground: 'redwoodFloor',
      trees: { density: 1.6, mix: { sierraConifer: 1 } },
      shoulder: { color: 0x56624a, out: 4.25 },
      scrub: 0.5,
      rows: {},
      roadside: [],
      backdrop: 'hills',
      relief: { mult: 1.4, reach: 85 },
    };
  const b =
    look.id === 'uc-davis-flatlands-circuit'
      ? 'airport-flat-open'
      : business.has(look.id)
        ? 'business-park'
        : stretch.biome;
  const urban = b === 'city-streets' || b === 'business-park' || b === 'airport-flat-open';
  const flat = urban || b === 'valley-farmland';
  const forest = b === 'redwood' || b === 'wooded-foothill-pine';
  const green = look.season === 'green';
  const ground = urban
    ? b === 'city-streets'
      ? 'cityPaving'
      : look.season === 'gold'
        ? 'dryPasture'
        : 'springGrass'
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
    ? []
    : b === 'valley-farmland'
      ? [
          { id: 'barn', every: 600, side: 1, lateral: 45 },
          { id: 'wire-fence', every: 36, side: 0, lateral: 12 },
        ]
      : [{ id: 'paddle-post', every: 100, side: 1, lateral: 10 }];
  return {
    id: `default-${b}`,
    ground,
    ...(b === 'business-park' ? { mown: true } : {}),
    trees: {
      density: urban ? 0 : Math.min(1.2, stretch.density),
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
    ...(flat ? { relief: { mult: urban ? 0 : 0.12, reach: 400 } } : {}),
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
    return to > from ? [{ from, to, recipe: zoneRecipe(look, s) }] : [];
  });
  if (!zones.length)
    return makeTable([
      {
        from: 0,
        to: lapLength(course),
        recipe: zoneRecipe(look, look.stretches[0]!),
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
