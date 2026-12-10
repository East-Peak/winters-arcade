/**
 * The course sheet: conditions and landmarks for one course, gathered from free public data.
 * Every network read goes through the fetcher, so a rebuild can run from the cache alone.
 * A part that cannot be gathered is marked `unavailable` with the reason; the rest still builds.
 */
import { buildCharacter, parseLocalBuilt } from './character';
import { routePoints, queryCacheKey, type ExtractSource } from './extract';
import type { Fetcher } from './fetchCache';
import {
  aroundLine,
  OVERPASS_MIRRORS,
  overpassBody,
  parseReduced,
  reduceOverpass,
  type ReducedElement,
} from './overpass';
import {
  makePlane,
  makeRoute,
  pointAt,
  resampleRoute,
  samplePoints,
  locateOnRoute,
  type LatLon,
  type Plane,
  type RouteLine,
} from './geo';
import {
  buildLandmarks,
  farQuery,
  nearQuery,
  railQuery,
  reduceWikidata,
  wikidataUrl,
  type CommonsPhoto,
  type LandmarkList,
  type WikidataRow,
} from './landmarks';
import {
  commonsGeosearchUrl,
  commonsInfoUrl,
  commonsPageUrl,
  isFreeLicense,
  reduceGeosearch,
  reduceImageInfo,
} from './commons';
import { buildRoads, roadsQuery, type Stretch } from './roads';
import { sunFacts, twilightHours, type SunFacts } from './sun';
import {
  LANDCOVER_LAYER,
  mrlcUrl,
  planStretches,
  reduceRaster,
  sampleSites,
  summarizeSide,
  treeCacheIdentity,
  TCC_LAYER,
  SITES_PER_SIDE,
  type SideSummary,
} from './trees';
import {
  archiveUrl,
  classifyWind,
  dayRecords,
  localizeHourly,
  windowDays,
  meanHeadwindMph,
  reduceArchive,
  summarizeWeather,
  windowHours,
  type DayRecord,
  type Hourly,
  type WeatherSummary,
  type WindAgainstHeading,
} from './weather';
import { buildSea, seaQuery, type SeaPart } from './sea';
import { buildWater, waterQuery, type WaterRow } from './water';

export const POINT_SPACING_M = 500;
export const AERIAL_STRETCH_M = 2000;

import type { Race } from './raceMetadata';
export { raceFromCourse, type Race } from './raceMetadata';

export interface ByHand {
  start: unknown;
  finish: unknown;
  climbs: unknown[];
  notes: unknown[];
  easterEggs: unknown[];
  [key: string]: unknown;
}

/** What a person has written in the sheet stays; empty places are added for what is missing. */
export function preserveByHand(previous: unknown): ByHand {
  const old = (previous as { byHand?: unknown } | null | undefined)?.byHand;
  const kept =
    old && typeof old === 'object' && !Array.isArray(old) ? (old as Record<string, unknown>) : {};
  return {
    start: null,
    finish: null,
    climbs: [],
    notes: [],
    easterEggs: [],
    ...kept,
  };
}

export interface Box {
  readonly west: number;
  readonly east: number;
  readonly south: number;
  readonly north: number;
}

/** A public-domain aerial photo of a box, from the USGS National Map (NAIP). */
export function naipUrl(b: Box): string {
  const mid = (b.south + b.north) / 2;
  const w = (b.east - b.west) * 111320 * Math.cos((mid * Math.PI) / 180);
  const h = (b.north - b.south) * 110574;
  const height = Math.max(300, Math.min(1400, Math.round((1000 * h) / w)));
  const q = new URLSearchParams({
    bbox: [b.west, b.south, b.east, b.north].map((v) => v.toFixed(5)).join(','),
    bboxSR: '4326',
    imageSR: '4326',
    size: `1000,${height}`,
    format: 'jpg',
    f: 'image',
  });
  return `https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer/exportImage?${q.toString().replace(/%2C/g, ',')}`;
}

export interface AerialRow {
  readonly fromM: number;
  readonly toM: number;
  readonly url: string;
}

/** One link per stretch; the pictures themselves are never stored. */
export function aerialStretches(pts: readonly LatLon[], stretchM: number): AerialRow[] {
  const route = makeRoute(pts);
  const rows: AerialRow[] = [];
  for (let from = 0; from < route.length; from += stretchM) {
    const to = Math.min(route.length, from + stretchM);
    const here: LatLon[] = [];
    for (let s = from; s < to; s += 100) here.push(pointAt(route, s));
    here.push(pointAt(route, to));
    const mid = here.reduce((a, p) => a + p.lat, 0) / here.length;
    const dLat = 150 / 110574;
    const dLon = 150 / (111320 * Math.cos((mid * Math.PI) / 180));
    let box: Box = {
      west: Math.min(...here.map((p) => p.lon)) - dLon,
      east: Math.max(...here.map((p) => p.lon)) + dLon,
      south: Math.min(...here.map((p) => p.lat)) - dLat,
      north: Math.max(...here.map((p) => p.lat)) + dLat,
    };
    const minLon = 1000 / (111320 * Math.cos((mid * Math.PI) / 180));
    const minLat = 1000 / 110574;
    if (box.east - box.west < minLon) {
      const c = (box.east + box.west) / 2;
      box = { ...box, west: c - minLon / 2, east: c + minLon / 2 };
    }
    if (box.north - box.south < minLat) {
      const c = (box.north + box.south) / 2;
      box = { ...box, south: c - minLat / 2, north: c + minLat / 2 };
    }
    rows.push({ fromM: Math.round(from), toM: Math.round(to), url: naipUrl(box) });
  }
  return rows;
}

export interface Credit {
  readonly source: string;
  readonly license: string;
  readonly credit: string;
  readonly url: string;
  readonly usedFor: string;
}

export const CREDITS: readonly Credit[] = [
  {
    source: 'Open-Meteo',
    license: 'CC BY 4.0; the free API is for non-commercial use',
    credit: 'Weather data by Open-Meteo.com',
    url: 'https://open-meteo.com/',
    usedFor: 'ten years of hourly wind, temperature and rain',
  },
  {
    source: 'NLCD',
    license: 'Public domain',
    credit: 'USGS / MRLC NLCD 2021',
    url: 'https://www.mrlc.gov/',
    usedFor: 'tree canopy and land cover beside the road',
  },
  {
    source: 'NAIP',
    license: 'Public domain',
    credit: 'USGS, USDA, The National Map: Orthoimagery',
    url: 'https://www.usgs.gov/the-national-map-data-delivery',
    usedFor: 'aerial photo links (not stored)',
  },
  {
    source: 'OpenStreetMap',
    license: 'Open Database License 1.0',
    credit: 'Map data © OpenStreetMap contributors',
    url: 'https://www.openstreetmap.org/copyright',
    usedFor: 'water, roads, landmarks',
  },
  {
    source: 'Wikidata',
    license: 'CC0',
    credit: 'Wikidata',
    url: 'https://www.wikidata.org/',
    usedFor: 'landmark names and links',
  },
  {
    source: 'Wikimedia Commons',
    license: "Each photo's own license",
    credit: 'Links only; the author and the license are on the linked page',
    url: 'https://commons.wikimedia.org/',
    usedFor: 'photo references (links only; photos are not stored or shipped)',
  },
];

export const LAYER_NAMES = ['weather', 'trees', 'water', 'sea', 'roads', 'landmarks'] as const;
type LayerName = (typeof LAYER_NAMES)[number];

type Part<T> = T | { unavailable: string };
const unavailable = (e: unknown): { unavailable: string } => ({
  unavailable: e instanceof Error ? e.message : String(e),
});
async function part<T>(fn: () => Promise<T>): Promise<Part<T>> {
  try {
    return await fn();
  } catch (e) {
    return unavailable(e);
  }
}
const ok = <T>(p: Part<T>): p is T => !(p && typeof p === 'object' && 'unavailable' in p);

const r5 = (v: number): number => Math.round(v * 1e5) / 1e5;

interface WeatherPart extends WeatherSummary {
  readonly source: string;
  readonly location: LatLon;
  readonly years: readonly number[];
  readonly window: string;
  readonly rainDayThresholdMm: number;
}
interface WindPoint {
  readonly race: WindAgainstHeading & { headwindMph: number | null };
  readonly afternoon: WindAgainstHeading & { headwindMph: number | null };
}
interface TreePoint {
  readonly left: SideSummary;
  readonly right: SideSummary;
}
export interface SheetPoint {
  readonly i: number;
  readonly atM: number;
  readonly lat: number;
  readonly lon: number;
  readonly headingDeg: number;
  wind?: WindPoint;
  trees?: TreePoint;
  /** Meters to the nearest coastline, null beyond 5 km; absent when the course has no sea. */
  seaM?: number | null;
}

export interface Sheet {
  readonly character?: import('./character').CourseCharacter;
  readonly hoursAssumed?: boolean;
  readonly seasonAssumed?: boolean;
  readonly extractSources?: readonly ExtractSource[];
  readonly schema: 1;
  /** Retained even when weather fails, so recovery uses the same cache keys. */
  readonly throughYear?: number;
  readonly course: string;
  /** The race's display name from course.json, when it has one. */
  readonly name: string | null;
  readonly race: Race;
  readonly route: {
    readonly lengthM: number;
    readonly spacingM: number;
    readonly points: number;
    readonly centroid: LatLon;
  };
  readonly weather: Part<WeatherPart>;
  readonly sun: SunFacts;
  readonly trees: Part<{ source: string; method: string }>;
  readonly points: SheetPoint[];
  readonly water: Part<WaterRow[]>;
  /** Null when no coastline lies within 5 km of the road. */
  readonly sea: Part<SeaPart | null>;
  readonly roads: Part<Stretch[]>;
  readonly landmarks: Part<LandmarkList>;
  readonly aerial: AerialRow[];
  readonly credits: readonly Credit[];
  readonly byHand: ByHand;
}

/** Missing layers keep the existing { unavailable: reason } representation in sheet.json. */
export function sheetResult(sheet: Sheet, strict: boolean): { lines: string[]; exitCode: number } {
  const lines = LAYER_NAMES.flatMap((name) => {
    const value = sheet[name];
    return !ok(value) ? [`MISSING ${name}: ${value.unavailable.replace(/\s+/g, ' ').trim()}`] : [];
  });
  return { lines, exitCode: strict && lines.length > 0 ? 3 : 0 };
}

export interface BuildInput {
  readonly localBuilt?: string;
  readonly localBuiltSource?: string;
  readonly extractSources?: readonly ExtractSource[];
  readonly courseId: string;
  readonly displayName?: string;
  readonly gpx: string;
  /** The track to read when the file holds several (a rollout and a lap); else the longest. */
  readonly track?: string;
  readonly race: Race;
  /** The last year of the ten read for weather. */
  readonly throughYear: number;
  readonly fetcher: Fetcher;
  /** The sheet as it was, if any, so what a person wrote in byHand stays. */
  readonly previous: unknown;
  readonly onlyMissing?: boolean;
}

export async function buildSheet(input: BuildInput): Promise<Sheet> {
  const { fetcher } = input;
  let race = input.race;
  const previous = input.onlyMissing ? (input.previous as Sheet | undefined) : undefined;
  if (
    input.onlyMissing &&
    (!previous || previous.schema !== 1 || previous.course !== input.courseId)
  ) {
    throw new Error('--only-missing requires a previous sheet for this course');
  }
  const previousYear =
    previous?.throughYear ??
    (previous && ok(previous.weather) ? previous.weather.years.at(-1) : undefined);
  if (previousYear !== undefined && previousYear !== input.throughYear) {
    throw new Error('--only-missing requires the same weather year');
  }
  const pts = routePoints(input.gpx, input.track);
  const route = makeRoute(pts);
  const centroid = {
    lat: pts.reduce((a, p) => a + p.lat, 0) / pts.length,
    lon: pts.reduce((a, p) => a + p.lon, 0) / pts.length,
  };
  if (race.lighting === 'twilight' && race.hoursAssumed) {
    race = {
      ...race,
      hours: twilightHours(
        centroid.lat,
        centroid.lon,
        race.year ?? input.throughYear + 1,
        race.date,
        race.zone,
      ),
    };
  }
  const plane = makePlane(centroid.lat, centroid.lon);
  const samples = samplePoints(route, POINT_SPACING_M);
  const points: SheetPoint[] = samples.map((p, i) => ({
    i,
    atM: Math.round(p.s),
    lat: r5(p.lat),
    lon: r5(p.lon),
    headingDeg: Math.round(p.heading),
  }));

  // Provenance additions do not invalidate cached weather; actual windows and assumptions do.
  const raceSettings = (r: Race) =>
    JSON.stringify([
      r.date,
      r.hours,
      r.afternoon,
      r.zone,
      r.hoursAssumed ?? false,
      r.seasonAssumed ?? false,
      r.lighting ?? null,
    ]);
  if (
    previous &&
    (raceSettings(previous.race) !== raceSettings(race) ||
      previous.points.length !== points.length ||
      points.some((p, i) => {
        const old = previous.points[i]!;
        return (
          p.lat !== old.lat ||
          p.lon !== old.lon ||
          p.atM !== old.atM ||
          p.headingDeg !== old.headingDeg
        );
      }))
  )
    throw new Error('--only-missing requires the same route and race settings');
  const layer = async <K extends LayerName>(
    name: K,
    fn: () => Promise<Sheet[K]>,
  ): Promise<Sheet[K]> => {
    if (previous && ok(previous[name])) return previous[name];
    return fn();
  };
  if (previous) {
    points.forEach((p, i) => {
      const old = previous.points[i]!;
      if (ok(previous.weather) && old.wind) p.wind = old.wind;
      if (ok(previous.trees) && old.trees) p.trees = old.trees;
      if (ok(previous.sea) && old.seaM !== undefined) p.seaM = old.seaM;
    });
  }
  const weatherData = await layer('weather', async () => {
    if (!race.date)
      return { unavailable: 'No scheduled date; neutral season, no seasonal weather claim' };
    const gathered = await part(() => gatherWeather(fetcher, race, centroid, input.throughYear));
    if (ok(gathered)) {
      const { raceHours, afternoonHours, ...summary } = gathered;

      points.forEach((pt, i) => {
        const heading = (samples[i] as { heading: number }).heading;
        const at = (w: typeof summary.windows.race, hours: ReturnType<typeof windowHours>) =>
          w.prevailing
            ? {
                ...classifyWind(heading, w.prevailing.deg),
                headwindMph: ((v) => (v === null ? null : Math.round(v * 10) / 10))(
                  meanHeadwindMph(heading, hours),
                ),
              }
            : null;
        const race_ = at(summary.windows.race, raceHours);
        const aft = at(summary.windows.afternoon, afternoonHours);
        if (race_ && aft) pt.wind = { race: race_, afternoon: aft };
      });
      return summary;
    }
    return gathered;
  });

  const trees = await layer('trees', () =>
    part(async () => {
      const per = await gatherTrees(fetcher, route, samples);
      per.forEach((t, i) => ((points[i] as SheetPoint).trees = t));
      return {
        source:
          'USGS / MRLC NLCD 2021 tree canopy (v2021-4) and land cover, through the MRLC map service',
        method: `Canopy percent read at 40 m and 80 m off each side of the road, at five places within 200 m of each point (${SITES_PER_SIDE} readings per side); the road pixel itself is not used.`,
      };
    }),
  );

  const usedSources = new Map<string, ExtractSource>(
    (previous?.extractSources ?? []).map((s) => [s.key, s]),
  );
  const overpass = async (query: string): Promise<ReducedElement[]> => {
    usedSources.delete(queryCacheKey(query));
    const result = parseReduced(
      await fetcher.request({
        service: 'overpass',
        url: OVERPASS_MIRRORS[0],
        mirrors: OVERPASS_MIRRORS,
        body: overpassBody(query),
        identity: query,
        reduce: reduceOverpass,
      }),
    );
    const source = input.extractSources?.find((s) => s.key === queryCacheKey(query));
    if (source) usedSources.set(source.key, source);
    return result;
  };
  const line500 = aroundLine(resampleRoute(route, 500));
  const line100 = aroundLine(resampleRoute(route, 100));

  const water = await layer('water', () =>
    part(async () => buildWater(route, plane, await overpass(waterQuery(line500)))),
  );
  const sea = await layer('sea', () =>
    part(async () => {
      const built = buildSea(route, plane, await overpass(seaQuery(line500)), POINT_SPACING_M);
      // Without a sea the points stay as they were, so a course far from one keeps its old sheet.
      built.seaM?.forEach((m, i) => ((points[i] as SheetPoint).seaM = m));
      return built.sea;
    }),
  );
  const roads = await layer('roads', () =>
    part(async () => buildRoads(route, plane, await overpass(roadsQuery(line100)))),
  );
  const landmarks = await layer('landmarks', () =>
    part(() => gatherLandmarks(fetcher, overpass, route, plane, line500)),
  );

  const meanLat = centroid.lat;
  const start = race.hours[0];
  const sun = sunFacts(
    meanLat,
    centroid.lon,
    race.year ?? input.throughYear + 1,
    race.date || '03-20',
    start,
    race.zone,
  );

  const characterPlane = makePlane(pts[0]!.lat, pts[0]!.lon);
  const character =
    input.localBuilt !== undefined
      ? buildCharacter(route, parseLocalBuilt(input.localBuilt, characterPlane), characterPlane)
      : previous?.character;
  if (input.localBuilt !== undefined && input.localBuiltSource && character)
    character.source += `; ${input.localBuiltSource}`;
  return {
    ...(character ? { character } : {}),
    ...(usedSources.size ? { extractSources: [...usedSources.values()] } : {}),
    ...(race.hoursAssumed !== undefined ? { hoursAssumed: race.hoursAssumed } : {}),
    ...(race.seasonAssumed !== undefined ? { seasonAssumed: race.seasonAssumed } : {}),
    schema: 1,
    throughYear: input.throughYear,
    course: input.courseId,
    name: input.displayName ?? null,
    race,
    route: {
      lengthM: Math.round(route.length),
      spacingM: POINT_SPACING_M,
      points: points.length,
      centroid: { lat: r5(centroid.lat), lon: r5(centroid.lon) },
    },
    weather: weatherData,
    sun,
    trees,
    points,
    water,
    sea,
    roads,
    landmarks,
    aerial: aerialStretches(pts, AERIAL_STRETCH_M),
    credits: [
      ...CREDITS,
      ...[...usedSources.values()].map((source) => ({
        source: `OpenStreetMap extract: ${source.file}`,
        license: 'ODbL',
        credit: 'OpenStreetMap contributors',
        url: 'https://www.openstreetmap.org/copyright',
        usedFor: `${source.layer}; extract file timestamp ${source.timestamp}`,
      })),
    ],
    byHand: preserveByHand(input.previous),
  };
}

// ---------------------------------------------------------------- the parts

async function gatherWeather(
  fetcher: Fetcher,
  race: Race,
  c: LatLon,
  throughYear: number,
): Promise<
  WeatherPart & {
    raceHours: ReturnType<typeof windowHours>;
    afternoonHours: ReturnType<typeof windowHours>;
  }
> {
  const years = Array.from({ length: 10 }, (_, i) => throughYear - 9 + i);
  const days: DayRecord[] = [];
  for (const y of years) {
    const text = await fetcher.request({
      service: 'weather',
      url: archiveUrl(c.lat, c.lon, y, race.date),
      reduce: reduceArchive,
    });
    const local = dayRecords(localizeHourly(JSON.parse(text) as Hourly, race.zone));
    days.push(...windowDays(local, `${y}-${race.date}`, 3));
  }
  const summary = summarizeWeather(days, { race: race.hours, afternoon: race.afternoon });
  return {
    source:
      'Open-Meteo historical archive (archive-api.open-meteo.com): reanalysis, grid cells of roughly 10 km, so ridge and valley winds are smoothed',
    location: { lat: Math.round(c.lat * 1000) / 1000, lon: Math.round(c.lon * 1000) / 1000 },
    years,
    window: `${race.date} plus or minus 3 days`,
    rainDayThresholdMm: 0.25,
    ...summary,
    raceHours: windowHours(days, race.hours),
    afternoonHours: windowHours(days, race.afternoon),
  };
}

async function gatherTrees(
  fetcher: Fetcher,
  route: RouteLine,
  samples: ReturnType<typeof samplePoints>,
): Promise<TreePoint[]> {
  const out: TreePoint[] = new Array(samples.length);
  for (const st of planStretches(route, POINT_SPACING_M, AERIAL_STRETCH_M)) {
    const groups = st.pointIndexes.map((i) => {
      const p = samples[i] as (typeof samples)[number];
      return sampleSites(route, p.s);
    });
    const read = async (
      layer: string,
      kind: 'canopy' | 'landcover',
    ): Promise<(number | null)[][]> =>
      JSON.parse(
        await fetcher.request({
          service: 'mrlc',
          url: mrlcUrl(layer, st.grid),
          identity: treeCacheIdentity(mrlcUrl(layer, st.grid), groups, kind),
          reduce: (raw) => reduceRaster(raw, st.grid, groups, kind),
        }),
      ) as (number | null)[][];
    const canopy = await read(TCC_LAYER, 'canopy');
    const cover = await read(LANDCOVER_LAYER, 'landcover');
    st.pointIndexes.forEach((pi, k) => {
      const cv = canopy[k] ?? [];
      const lc = cover[k] ?? [];
      out[pi] = {
        left: summarizeSide(cv.slice(0, SITES_PER_SIDE), lc.slice(0, SITES_PER_SIDE)),
        right: summarizeSide(cv.slice(SITES_PER_SIDE), lc.slice(SITES_PER_SIDE)),
      };
    });
  }
  return out;
}

async function gatherLandmarks(
  fetcher: Fetcher,
  overpass: (q: string) => Promise<ReducedElement[]>,
  route: RouteLine,
  plane: Plane,
  line500: string,
): Promise<LandmarkList> {
  const near = await overpass(nearQuery(line500));
  const far = await overpass(farQuery(line500));
  const rail = await overpass(railQuery(line500));
  // A feature seen by both queries keeps its full outline from the near one.
  const byKey = new Map<string, ReducedElement>();
  for (const e of [...far, ...rail, ...near]) byKey.set(`${e.type}/${e.id}`, e);
  const wikidata = JSON.parse(
    await fetcher.request({ service: 'wikidata', url: wikidataUrl(route), reduce: reduceWikidata }),
  ) as WikidataRow[];
  // Photos are reference only: if that service refuses us, the landmarks still stand.
  let photos: CommonsPhoto[] = [];
  let photosUnavailable: string | undefined;
  try {
    photos = await gatherPhotos(fetcher, route, plane);
  } catch (e) {
    photosUnavailable = e instanceof Error ? e.message : String(e);
  }
  const list = buildLandmarks({ route, plane }, [...byKey.values()], wikidata, photos);
  return photosUnavailable === undefined ? list : { ...list, photosUnavailable };
}

async function gatherPhotos(
  fetcher: Fetcher,
  route: RouteLine,
  plane: Plane,
): Promise<CommonsPhoto[]> {
  const found = new Map<number, [number, number]>();
  for (const p of resampleRoute(route, 1500)) {
    const rows = JSON.parse(
      await fetcher.request({
        service: 'commons',
        url: commonsGeosearchUrl(p),
        reduce: reduceGeosearch,
      }),
    ) as [number, number, number][];
    for (const [id, lat, lon] of rows) found.set(id, [lat, lon]);
  }
  const near = [...found]
    .filter(([, [lat, lon]]) => locateOnRoute(route, plane, { lat, lon }).dist <= 300)
    .sort((a, b) => a[0] - b[0]);
  const licenses: Record<string, string> = {};
  for (let i = 0; i < near.length; i += 40) {
    const ids = near.slice(i, i + 40).map((n) => n[0]);
    Object.assign(
      licenses,
      JSON.parse(
        await fetcher.request({
          service: 'commons',
          url: commonsInfoUrl(ids),
          reduce: reduceImageInfo,
        }),
      ),
    );
  }
  return near.map(([id, [lat, lon]]) => {
    const license = licenses[String(id)] ?? '';
    return { lat, lon, page: commonsPageUrl(id), license, free: isFreeLicense(license) };
  });
}
