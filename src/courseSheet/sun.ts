/** Where the sun is, computed here from the NOAA solar position formulas (no network, no refraction). */
const rad = (d: number): number => (d * Math.PI) / 180;
const deg = (r: number): number => (r * 180) / Math.PI;

export interface SunPosition {
  readonly elevationDeg: number;
  /** Degrees clockwise from north. */
  readonly azimuthDeg: number;
}

export function sunPosition(lat: number, lon: number, when: Date): SunPosition {
  const jd = when.getTime() / 86400000 + 2440587.5;
  const T = (jd - 2451545) / 36525;
  const L0 = (280.46646 + T * (36000.76983 + T * 0.0003032)) % 360;
  const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const C =
    Math.sin(rad(M)) * (1.914602 - T * (0.004817 + 0.000014 * T)) +
    Math.sin(rad(2 * M)) * (0.019993 - 0.000101 * T) +
    Math.sin(rad(3 * M)) * 0.000289;
  const om = 125.04 - 1934.136 * T;
  const lam = L0 + C - 0.00569 - 0.00478 * Math.sin(rad(om));
  const eps =
    23 +
    (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60 +
    0.00256 * Math.cos(rad(om));
  const decl = Math.asin(Math.sin(rad(eps)) * Math.sin(rad(lam)));
  const y = Math.tan(rad(eps / 2)) ** 2;
  const eqTime =
    4 *
    deg(
      y * Math.sin(2 * rad(L0)) -
        2 * e * Math.sin(rad(M)) +
        4 * e * y * Math.sin(rad(M)) * Math.cos(2 * rad(L0)) -
        0.5 * y * y * Math.sin(4 * rad(L0)) -
        1.25 * e * e * Math.sin(2 * rad(M)),
    );
  const minutes = when.getUTCHours() * 60 + when.getUTCMinutes() + when.getUTCSeconds() / 60;
  const solarTime = (((minutes + eqTime + 4 * lon) % 1440) + 1440) % 1440;
  let ha = solarTime / 4 - 180;
  if (ha < -180) ha += 360;
  const la = rad(lat);
  const cz = Math.sin(la) * Math.sin(decl) + Math.cos(la) * Math.cos(decl) * Math.cos(rad(ha));
  const zenith = Math.acos(Math.max(-1, Math.min(1, cz)));
  const denom = Math.cos(la) * Math.sin(zenith);
  const raw = deg(
    Math.acos(
      Math.max(-1, Math.min(1, denom === 0 ? 1 : (Math.sin(la) * cz - Math.sin(decl)) / denom)),
    ),
  );
  const azimuth = ha > 0 ? (raw + 180) % 360 : (540 - raw) % 360;
  return { elevationDeg: 90 - deg(zenith), azimuthDeg: azimuth };
}

/** The UTC instant at which the wall clock of `zone` reads the given local time. */
export function zonedInstant(
  y: number,
  mo: number,
  d: number,
  h: number,
  min: number,
  zone: string,
): Date {
  const want = Date.UTC(y, mo - 1, d, h, min);
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
  });
  const wall = (t: number): number => {
    const p = Object.fromEntries(
      fmt.formatToParts(new Date(t)).map((x) => [x.type, Number(x.value)]),
    );
    return Date.UTC(
      p['year'] as number,
      (p['month'] as number) - 1,
      p['day'] as number,
      p['hour'] as number,
      p['minute'] as number,
    );
  };
  let t = want;
  t -= wall(t) - want;
  t -= wall(t) - want;
  return new Date(t);
}

export interface SunFacts {
  /** Local HH:MM, or null where the sun does not rise that day. */
  readonly sunrise: string | null;
  readonly atStart: { hour: number; elevationDeg: number; azimuthDeg: number };
  readonly method: string;
}

const hhmm = (t: Date, zone: string): string =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(t);

export function sunFacts(
  lat: number,
  lon: number,
  year: number,
  mmdd: string,
  startHour: number,
  zone: string,
): SunFacts {
  const [mo, d] = mmdd.split('-').map(Number) as [number, number];
  const midnight = zonedInstant(year, mo, d, 0, 0, zone).getTime();
  let sunrise: string | null = null;
  let prev: number | null = null;
  for (let m = 0; m < 1440 && sunrise === null; m++) {
    const t = new Date(midnight + m * 60000);
    const el = sunPosition(lat, lon, t).elevationDeg;
    if (prev !== null && prev < -0.833 && el >= -0.833) sunrise = hhmm(t, zone);
    prev = el;
  }
  const start = sunPosition(
    lat,
    lon,
    zonedInstant(year, mo, d, Math.floor(startHour), Math.round((startHour % 1) * 60), zone),
  );
  return {
    sunrise,
    atStart: {
      hour: startHour,
      elevationDeg: Math.round(start.elevationDeg * 10) / 10,
      azimuthDeg: Math.round(start.azimuthDeg),
    },
    method:
      'NOAA solar position formulas, computed locally, no refraction; sunrise at -0.833 degrees',
  };
}

/** Sunset at the standard -0.833 degree horizon, resolved to a local minute. */
export function twilightHours(
  lat: number,
  lon: number,
  year: number,
  mmdd: string,
  zone: string,
): readonly [number, number] {
  const [mo, d] = mmdd.split('-').map(Number) as [number, number];
  const noon = zonedInstant(year, mo, d, 12, 0, zone).getTime();
  let previous = sunPosition(lat, lon, new Date(noon)).elevationDeg;
  for (let minute = 1; minute < 720; minute++) {
    const at = new Date(noon + minute * 60000);
    const elevation = sunPosition(lat, lon, at).elevationDeg;
    if (previous > -0.833 && elevation <= -0.833) {
      const [h, m] = hhmm(at, zone).split(':').map(Number) as [number, number];
      const end = h + m / 60;
      return [end - 1.5, end];
    }
    previous = elevation;
  }
  throw new Error('No sunset found for twilight lighting');
}
