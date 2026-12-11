/** Pure compiler-data adapter. Distances in this schema are real route meters, never game meters.
 * Biomes are visual heuristics, not species surveys; missing layers remain conservative defaults.
 */
export type Biome =
  | 'valley-farmland'
  | 'dry-foothill-oak'
  | 'wooded-foothill-pine'
  | 'coast'
  | 'redwood'
  | 'city-streets'
  | 'business-park'
  | 'airport-flat-open';
export interface LookStretch {
  fromM: number;
  toM: number;
  biome: Biome;
  density: number;
  orchard: number;
  crops: boolean;
}
export interface LookWater {
  fromM: number;
  toM: number;
  side: 'left' | 'right';
  kind: 'lake' | 'sea';
}
export interface FinishCrowd {
  /** Game meters relative to the compiled finish line; wraps across a loop seam. */
  beforeM: number;
  afterM: number;
}
export interface CourseLook {
  crowd?: FinishCrowd;
  frontage?: import('./frontageLook').FrontageLook;
  /** Visual assumptions only; never use assumed conditions for player-facing claims. */
  hoursAssumed?: boolean;
  seasonAssumed?: boolean;
  schema: 1;
  id: string;
  biome: Biome;
  season: 'green' | 'gold' | 'transition' | 'unknown';
  lengthM: number;
  stretches: LookStretch[];
  water: LookWater[];
  sky: {
    haze: number;
    sun: number;
    elevationDeg: number | null;
    azimuthDeg: number | null;
    windMph: number | null;
  };
}
const obj = (v: unknown): Record<string, unknown> =>
  v !== null && typeof v === 'object' ? (v as Record<string, unknown>) : {};
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown, fallback = 0): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback;
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function lookForCourse(id: string, sheet: unknown, courseJson: unknown): CourseLook {
  const s = obj(sheet),
    c = obj(courseJson);
  const lengthM = Math.max(1, num(obj(s.route).lengthM, 1));
  const date =
    !s.seasonAssumed && Object.keys(s).length ? str(obj(c.race).date) || str(obj(s.race).date) : '';
  // Without a sheet, keep the season neutral even when course metadata has a date.
  const month = Number(date.match(/^(?:\d{4}-)?(\d{2})-\d{2}$/)?.[1]);
  const season =
    month === 12 || (month >= 1 && month <= 4)
      ? 'green'
      : month >= 6 && month <= 10
        ? 'gold'
        : month === 5 || month === 11
          ? 'transition'
          : 'unknown';
  const roads = list(s.roads).map(obj);
  const kind = str(c.kind) || str(obj(c.race).kind);
  // A majority of both roadside lengths must be measured office frontage. Unknown
  // is not office evidence; race type and road names are only fallback heuristics.
  const officePark =
    c.shape === 'loop' && num(obj(obj(s.character).shares)['commercial/office-park']) > 0.5;
  const crowd = obj(obj(c.dressing).crowd);
  const coastal = num(obj(s.sea).nearestM, Infinity) <= 5000;
  const samples = list(s.points)
    .map(obj)
    .filter((p) => Number.isFinite(p.atM) && num(p.atM) >= 0 && num(p.atM) < lengthM)
    .sort((a, b) => num(a.atM) - num(b.atM));
  const unique = samples.filter((p, i) => i === 0 || p.atM !== samples[i - 1]!.atM);
  if (!unique.length) unique.push({ atM: 0 });
  const stretches = unique.map((p, i): LookStretch => {
    const names = roads
      .filter((r) => num(p.atM) >= num(r.fromM) && num(p.atM) < num(r.toM, lengthM))
      .map((r) => str(r.name))
      .join(' ')
      .toLowerCase();
    const urban: Biome | undefined = officePark
      ? 'business-park'
      : /\b(airport|airfield|runway)\b/.test(names)
        ? 'airport-flat-open'
        : /\b(business|industrial|commerce|corporate)\b/.test(names)
          ? 'business-park'
          : /criterium|crit/i.test(kind)
            ? 'city-streets'
            : undefined;
    const sides = [obj(obj(p.trees).left), obj(obj(p.trees).right)];
    const cover = sides
      .map((x) => str(x.landCover))
      .join(' ')
      .toLowerCase();
    const canopy = sides.reduce((n, x) => n + clamp(num(x.canopyPct), 0, 100), 0) / 2;
    const farm = /cultivated|pasture\/hay/.test(cover);
    const evergreen = /evergreen/.test(cover);
    const biome: Biome =
      urban ??
      (evergreen
        ? coastal
          ? 'redwood'
          : 'wooded-foothill-pine'
        : coastal && num(p.seaM, Infinity) < 3000
          ? 'coast'
          : farm
            ? 'valley-farmland'
            : /forest|shrub|grassland/.test(cover)
              ? 'dry-foothill-oak'
              : /developed, (medium|high)/.test(cover)
                ? 'business-park'
                : 'dry-foothill-oak');
    return {
      fromM: i === 0 ? 0 : num(p.atM),
      toM: num(unique[i + 1]?.atM, lengthM),
      biome,
      density: Math.round(Math.min(1.2, canopy / 55) * 100) / 100,
      crops: /cultivated/.test(cover),
      orchard: farm && /cultivated/.test(cover) && canopy > 15 ? 0.3 : 0,
    };
  });
  const totals = new Map<Biome, number>();
  for (const p of stretches) totals.set(p.biome, (totals.get(p.biome) ?? 0) + p.toM - p.fromM);
  const biome = [...totals].sort((a, b) => b[1] - a[1])[0]![0];
  const water: LookWater[] = [];
  const addWater = (row: Record<string, unknown>, kind: LookWater['kind']) => {
    if (row.side !== 'left' && row.side !== 'right') return;
    for (const span of list(row.spans)) {
      const [a, b] = list(span);
      const fromM = clamp(num(a), 0, lengthM),
        toM = clamp(num(b), 0, lengthM);
      if (toM > fromM) water.push({ fromM, toM, side: row.side, kind });
    }
  };
  for (const r of list(s.water).map(obj)) {
    // Streams/canals lack surveyed widths and are not widened into fictitious reservoirs.
    if (/^(water|reservoir|lake)$/.test(str(r.kind))) addWater(r, 'lake');
  }
  if (coastal) addWater(obj(s.sea), 'sea');
  const weather = obj(s.weather),
    sun = obj(obj(s.sun).atStart);
  const haze = clamp((coastal ? 0.5 : 0.1) + num(weather.rainyDayShare) * 0.4, 0, 0.8);
  return {
    ...(c.shape === 'loop' && num(crowd.beforeM) > 0 && num(crowd.afterM) > 0
      ? { crowd: { beforeM: num(crowd.beforeM), afterM: num(crowd.afterM) } }
      : {}),
    ...(s.hoursAssumed === true ? { hoursAssumed: true } : {}),
    ...(s.seasonAssumed === true ? { seasonAssumed: true } : {}),
    schema: 1,
    id,
    biome,
    season,
    lengthM,
    stretches,
    water,
    sky: {
      haze,
      sun: 1 - haze * 0.45,
      elevationDeg: typeof sun.elevationDeg === 'number' ? num(sun.elevationDeg) : null,
      azimuthDeg: typeof sun.azimuthDeg === 'number' ? num(sun.azimuthDeg) : null,
      windMph:
        !s.hoursAssumed && typeof obj(obj(obj(weather.windows).race).windMph).mean === 'number'
          ? num(obj(obj(obj(weather.windows).race).windMph).mean)
          : null,
    },
  };
}

/** Build-time summary: discard survey detail and coalesce equal neighboring recipes. */
export function summarizeCourseLook(
  id: string,
  sheet: unknown,
  courseJson: unknown,
  routeLengthM: number,
): CourseLook {
  const look = lookForCourse(id, sheet, courseJson);
  if (!Object.keys(obj(sheet)).length) {
    look.lengthM = Math.max(1, routeLengthM);
    look.stretches[0]!.toM = look.lengthM;
  }
  const stretches: LookStretch[] = [];
  for (const stretch of look.stretches) {
    const previous = stretches.at(-1);
    if (
      previous &&
      previous.toM === stretch.fromM &&
      previous.biome === stretch.biome &&
      previous.density === stretch.density &&
      previous.orchard === stretch.orchard &&
      previous.crops === stretch.crops
    )
      previous.toM = stretch.toM;
    else stretches.push({ ...stretch });
  }
  return { ...look, stretches };
}
