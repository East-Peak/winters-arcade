/** Ten years of hourly reanalysis (Open-Meteo archive) reduced to race-day conditions. */
export const ROSE_POINTS = [
  'N',
  'NNE',
  'NE',
  'ENE',
  'E',
  'ESE',
  'SE',
  'SSE',
  'S',
  'SSW',
  'SW',
  'WSW',
  'W',
  'WNW',
  'NW',
  'NNW',
] as const;

export function percentile(values: readonly number[], q: number): number {
  const v = [...values].sort((a, b) => a - b);
  const k = (v.length - 1) * q;
  const lo = Math.floor(k);
  const hi = Math.ceil(k);
  return (v[lo] as number) + ((v[hi] as number) - (v[lo] as number)) * (k - lo);
}

export function mean(values: readonly number[]): number | null {
  return values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length;
}

const round = (v: number, places: number): number => {
  const k = 10 ** places;
  return Math.round(v * k) / k;
};
const r1 = (v: number | null): number | null => (v === null ? null : round(v, 1));

/** Index into ROSE_POINTS of the 22.5 degree bin centered on a direction the wind comes from. */
export function roseIndex(dirDeg: number): number {
  return Math.floor((((dirDeg % 360) + 360 + 11.25) % 360) / 22.5);
}

export interface WindHour {
  readonly speed: number;
  readonly dir: number;
  /** Null where the archive has no gust reading. */
  readonly gust: number | null;
}
export interface Spread {
  readonly mean: number | null;
  readonly p10: number | null;
  readonly p90: number | null;
}
export interface WindowStats {
  readonly samples: number;
  readonly windMph: Spread;
  readonly gustMph: Spread;
  /** Share of hours the wind came from each of 16 points. */
  readonly roseFrom: Record<string, number>;
  readonly prevailing: { from: string; deg: number; share: number } | null;
}

function spread(values: readonly number[]): Spread {
  if (values.length === 0) return { mean: null, p10: null, p90: null };
  return {
    mean: r1(mean(values)),
    p10: r1(percentile(values, 0.1)),
    p90: r1(percentile(values, 0.9)),
  };
}

export function windowStats(hours: readonly WindHour[]): WindowStats {
  const counts = new Array<number>(16).fill(0);
  for (const h of hours) counts[roseIndex(h.dir)] = (counts[roseIndex(h.dir)] as number) + 1;
  const n = hours.length;
  const roseFrom: Record<string, number> = {};
  ROSE_POINTS.forEach((p, i) => (roseFrom[p] = n === 0 ? 0 : round((counts[i] as number) / n, 3)));
  let top = 0;
  counts.forEach((c, i) => {
    if (c > (counts[top] as number)) top = i;
  });
  return {
    samples: n,
    windMph: spread(hours.map((h) => h.speed)),
    gustMph: spread(hours.flatMap((h) => (h.gust === null ? [] : [h.gust]))),
    roseFrom,
    prevailing:
      n === 0
        ? null
        : {
            from: ROSE_POINTS[top] as string,
            deg: top * 22.5,
            share: roseFrom[ROSE_POINTS[top] as string] as number,
          },
  };
}

export type WindType = 'headwind' | 'tailwind' | 'crosswind';
export interface WindAgainstHeading {
  /** Degrees from the rider's heading to the wind's origin; positive is the rider's right. */
  readonly relativeDeg: number;
  readonly type: WindType;
  readonly fromSide: 'left' | 'right' | null;
}

export function classifyWind(headingDeg: number, windFromDeg: number): WindAgainstHeading {
  const d = (((windFromDeg - headingDeg) % 360) + 360) % 360;
  const rel = d > 180 ? d - 360 : d;
  const a = Math.abs(rel);
  const type: WindType = a < 45 ? 'headwind' : a > 135 ? 'tailwind' : 'crosswind';
  return {
    relativeDeg: Math.round(rel),
    type,
    fromSide: type === 'crosswind' ? (rel > 0 ? 'right' : 'left') : null,
  };
}

/** Mean wind component along the heading over the hours; negative means a net tailwind. */
export function meanHeadwindMph(headingDeg: number, hours: readonly WindHour[]): number | null {
  return mean(
    hours.map(
      (h) => h.speed * Math.cos((((h.dir - headingDeg + 540) % 360) - 180) * (Math.PI / 180)),
    ),
  );
}

export interface Hourly {
  readonly time: readonly string[];
  readonly temperature_2m: readonly (number | null)[];
  readonly precipitation: readonly (number | null)[];
  readonly wind_speed_10m: readonly (number | null)[];
  readonly wind_direction_10m: readonly (number | null)[];
  readonly wind_gusts_10m: readonly (number | null)[];
}
export interface DayRecord {
  readonly date: string;
  readonly highF: number | null;
  readonly lowF: number | null;
  /** Null where too few hours have a reading to call the day wet or dry. */
  readonly rainMm: number | null;
  readonly hours: readonly (WindHour & { readonly hour: number })[];
}

/** A day needs this many hourly rain readings before it is called wet or dry. */
export const MIN_RAIN_HOURS = 20;
function rainTotal(readings: readonly (number | null)[]): number | null {
  const have = readings.filter((v): v is number => v !== null);
  return have.length >= MIN_RAIN_HOURS ? have.reduce((a, b) => a + b, 0) : null;
}

export function dayRecords(h: Hourly): DayRecord[] {
  const byDay = new Map<string, number[]>();
  h.time.forEach((t, i) => byDay.set(t.slice(0, 10), [...(byDay.get(t.slice(0, 10)) ?? []), i]));
  return [...byDay].map(([date, idx]) => {
    const temps = idx.map((i) => h.temperature_2m[i]).filter((v): v is number => v != null);
    const hours: DayRecord['hours'][number][] = [];
    for (const i of idx) {
      const speed = h.wind_speed_10m[i];
      const dir = h.wind_direction_10m[i];
      if (speed == null || dir == null) continue;
      hours.push({
        hour: Number((h.time[i] as string).slice(11, 13)),
        speed,
        dir,
        gust: h.wind_gusts_10m[i] ?? null,
      });
    }
    return {
      date,
      highF: temps.length ? Math.max(...temps) : null,
      lowF: temps.length ? Math.min(...temps) : null,
      rainMm: rainTotal(idx.map((i) => h.precipitation[i] ?? null)),
      hours,
    };
  });
}

/** Hour ranges are inclusive local hours: [8, 13] reads the samples at 08:00 through 13:00. */
export interface Windows {
  readonly race: readonly [number, number];
  readonly afternoon: readonly [number, number];
}
export const RAIN_DAY_MM = 0.25;

export interface WeatherSummary {
  readonly days: number;
  readonly windows: Record<keyof Windows, WindowStats & { hours: readonly [number, number] }>;
  readonly meanHighF: number | null;
  readonly meanLowF: number | null;
  readonly rainyDayShare: number | null;
  /** Days with enough rain readings to be called wet or dry (the share's denominator). */
  readonly rainClassifiedDays: number;
}

export function windowHours(
  days: readonly DayRecord[],
  range: readonly [number, number],
): WindHour[] {
  return days.flatMap((d) => d.hours.filter((h) => h.hour >= range[0] && h.hour <= range[1]));
}

export function summarizeWeather(days: readonly DayRecord[], windows: Windows): WeatherSummary {
  const stat = (r: readonly [number, number]) => ({
    hours: r,
    ...windowStats(windowHours(days, r)),
  });
  const known = days.filter((d): d is DayRecord & { rainMm: number } => d.rainMm !== null);
  const share = known.length
    ? known.filter((d) => d.rainMm >= RAIN_DAY_MM).length / known.length
    : null;
  return {
    days: days.length,
    windows: { race: stat(windows.race), afternoon: stat(windows.afternoon) },
    meanHighF: r1(mean(days.map((d) => d.highF).filter((v): v is number => v !== null))),
    meanLowF: r1(mean(days.map((d) => d.lowF).filter((v): v is number => v !== null))),
    rainyDayShare: share === null ? null : round(share, 3),
    rainClassifiedDays: known.length,
  };
}

const addDays = (iso: string, n: number): string => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** One year's request: GMT hours for race date plus or minus three days, with a day to spare each side. */
export function archiveUrl(lat: number, lon: number, year: number, mmdd: string): string {
  const day = `${year}-${mmdd}`;
  const q = new URLSearchParams({
    latitude: lat.toFixed(3),
    longitude: lon.toFixed(3),
    start_date: addDays(day, -4),
    end_date: addDays(day, 4),
    hourly: 'temperature_2m,precipitation,wind_speed_10m,wind_direction_10m,wind_gusts_10m',
    wind_speed_unit: 'mph',
    temperature_unit: 'fahrenheit',
    timezone: 'GMT',
  });
  return `https://archive-api.open-meteo.com/v1/archive?${q.toString()}`;
}

const zoneFormats = new Map<string, Intl.DateTimeFormat>();

/**
 * The hours of a GMT answer relabeled with the wall-clock date and hour of `zone` (daylight
 * saving included), so a local day is the 24 hours (23 or 25 at a change) people lived through.
 */
export function localizeHourly(h: Hourly, zone: string): Hourly {
  let fmt = zoneFormats.get(zone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
    });
    zoneFormats.set(zone, fmt);
  }
  const time = h.time.map((t) => {
    const p = Object.fromEntries(
      fmt.formatToParts(new Date(`${t}:00Z`)).map((x) => [x.type, x.value]),
    );
    return `${p['year']}-${p['month']}-${p['day']}T${p['hour']}:00`;
  });
  return { ...h, time };
}

/** Days whose local date is within `radius` days of the center date. */
export function windowDays(
  days: readonly DayRecord[],
  center: string,
  radius: number,
): DayRecord[] {
  const lo = addDays(center, -radius);
  const hi = addDays(center, radius);
  return days.filter((d) => d.date >= lo && d.date <= hi);
}

/** Keeps only the hourly block of an archive answer, as compact text. */
export function reduceArchive(raw: Uint8Array): string {
  const text = new TextDecoder().decode(raw);
  if (!text.trimStart().startsWith('{'))
    throw new Error('weather answered with something other than JSON');
  const parsed = JSON.parse(text) as { error?: unknown; reason?: unknown; hourly?: Hourly };
  if (parsed.error)
    throw new Error(`weather returned an error: ${String(parsed.reason ?? '').slice(0, 120)}`);
  const h = parsed.hourly;
  const keys = [
    'temperature_2m',
    'precipitation',
    'wind_speed_10m',
    'wind_direction_10m',
    'wind_gusts_10m',
  ] as const;
  if (!h || !Array.isArray(h.time) || h.time.length === 0)
    throw new Error('weather answer has no hourly block');
  for (const k of keys) {
    if (!Array.isArray(h[k]) || h[k].length !== h.time.length) {
      throw new Error(`weather answer has no ${k} readings matching its times`);
    }
  }
  return JSON.stringify({ time: h.time, ...Object.fromEntries(keys.map((k) => [k, h[k]])) });
}
