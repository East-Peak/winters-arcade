import { describe, expect, it } from 'vitest';
import {
  archiveUrl,
  classifyWind,
  dayRecords,
  localizeHourly,
  windowDays,
  mean,
  percentile,
  reduceArchive,
  roseIndex,
  summarizeWeather,
  windowStats,
  type Hourly,
} from './weather';

type Mutable<T> = { -readonly [K in keyof T]: T[K] extends readonly (infer U)[] ? U[] : T[K] };

describe('percentile and mean', () => {
  it('interpolates between ranks', () => {
    expect(percentile([1, 2, 3, 4, 5], 0.5)).toBe(3);
    expect(percentile([10, 20], 0.1)).toBeCloseTo(11);
    expect(percentile([5, 1, 3], 0)).toBe(1);
    expect(percentile([5, 1, 3], 1)).toBe(5);
  });
  it('averages, and has no mean of nothing', () => {
    expect(mean([1, 2, 3])).toBe(2);
    expect(mean([])).toBeNull();
  });
});

describe('the 16-point rose', () => {
  it('bins directions around each compass point', () => {
    expect(roseIndex(0)).toBe(0);
    expect(roseIndex(359)).toBe(0);
    expect(roseIndex(11)).toBe(0);
    expect(roseIndex(12)).toBe(1);
    expect(roseIndex(90)).toBe(4);
    expect(roseIndex(225)).toBe(10);
  });
});

describe('a window of wind hours', () => {
  const hours = [
    { speed: 4, dir: 225, gust: 10 },
    { speed: 6, dir: 225, gust: 14 },
    { speed: 8, dir: 90, gust: 20 },
    { speed: 10, dir: 225, gust: 22 },
  ];
  it('gives speeds, gusts, the rose and the prevailing direction', () => {
    const w = windowStats(hours);
    expect(w.samples).toBe(4);
    expect(w.windMph.mean).toBe(7);
    expect(w.windMph.p10).toBeCloseTo(4.6);
    expect(w.windMph.p90).toBeCloseTo(9.4);
    expect(w.gustMph.mean).toBe(16.5);
    expect(w.roseFrom['SW']).toBe(0.75);
    expect(w.roseFrom['E']).toBe(0.25);
    expect(Object.keys(w.roseFrom)).toHaveLength(16);
    expect(w.prevailing).toEqual({ from: 'SW', deg: 225, share: 0.75 });
  });
  it('is empty-safe', () => {
    expect(windowStats([]).windMph.mean).toBeNull();
    expect(windowStats([]).prevailing).toBeNull();
  });
});

describe('wind against the heading', () => {
  it('calls it a headwind when the wind comes from ahead', () => {
    expect(classifyWind(90, 90)).toEqual({ relativeDeg: 0, type: 'headwind', fromSide: null });
    expect(classifyWind(90, 120).type).toBe('headwind');
  });
  it('calls it a tailwind when it comes from behind', () => {
    expect(classifyWind(90, 270)).toEqual({ relativeDeg: 180, type: 'tailwind', fromSide: null });
    expect(classifyWind(350, 160).type).toBe('tailwind');
  });
  it('names the side of a crosswind', () => {
    expect(classifyWind(0, 90)).toEqual({ relativeDeg: 90, type: 'crosswind', fromSide: 'right' });
    expect(classifyWind(0, 270)).toEqual({ relativeDeg: -90, type: 'crosswind', fromSide: 'left' });
    expect(classifyWind(350, 20).type).toBe('headwind');
  });
});

/** A full 24-hour day; the first temperatures are as given, the rest repeat the last. */
const hourly = (day: string, temps: number[], rain: number): Mutable<Hourly> => {
  const t = Array.from({ length: 24 }, (_, h) => temps[h] ?? (temps[temps.length - 1] as number));
  return {
    time: t.map((_, h) => `${day}T${String(h).padStart(2, '0')}:00`),
    temperature_2m: t,
    precipitation: t.map((_, h) => (h === 3 ? rain : 0)),
    wind_speed_10m: t.map(() => 5),
    wind_direction_10m: t.map(() => 270),
    wind_gusts_10m: t.map(() => 12),
  };
};

describe('days from an archive answer', () => {
  it('splits hours into days with high, low and rain', () => {
    const days = dayRecords(hourly('2020-04-17', [40, 50, 60, 55], 0.5));
    expect(days).toHaveLength(1);
    expect(days[0]).toMatchObject({ date: '2020-04-17', highF: 60, lowF: 40, rainMm: 0.5 });
    expect(days[0]?.hours.map((h) => h.hour).slice(0, 4)).toEqual([0, 1, 2, 3]);
  });
  it('skips hours with no wind reading', () => {
    const h = hourly('2020-04-17', [40, 50], 0);
    h.wind_speed_10m[1] = null;
    expect(dayRecords(h)[0]?.hours).toHaveLength(23);
  });
  it('keeps a missing gust missing, never zero', () => {
    const h = hourly('2020-04-17', [40], 0);
    h.wind_gusts_10m[5] = null;
    expect(dayRecords(h)[0]?.hours[5]?.gust).toBeNull();
  });
  it('leaves rain unknown when too few hours have a reading, rather than dry', () => {
    const h = hourly('2020-04-17', [40], 0);
    for (let i = 0; i < 6; i++) h.precipitation[i] = null;
    expect(dayRecords(h)[0]?.rainMm).toBeNull();
    const ok = hourly('2020-04-17', [40], 2);
    for (let i = 5; i < 8; i++) ok.precipitation[i] = null;
    expect(dayRecords(ok)[0]?.rainMm).toBe(2);
  });
});

describe('gusts with gaps', () => {
  it('average only the readings there are', () => {
    const w = windowStats([
      { speed: 4, dir: 0, gust: 10 },
      { speed: 6, dir: 0, gust: null },
      { speed: 8, dir: 0, gust: 20 },
    ]);
    expect(w.gustMph.mean).toBe(15);
    expect(windowStats([{ speed: 4, dir: 0, gust: null }]).gustMph.mean).toBeNull();
  });
});

describe('the weather summary', () => {
  const days = [
    ...dayRecords(hourly('2020-04-16', [40, 50, 60, 55], 0)),
    ...dayRecords(hourly('2020-04-17', [44, 54, 64, 59], 1)),
  ];
  const s = summarizeWeather(days, { race: [1, 2], afternoon: [2, 3] });
  it('reports the two windows separately', () => {
    expect(s.windows.race.hours).toEqual([1, 2]);
    expect(s.windows.race.samples).toBe(4);
    expect(s.windows.afternoon.samples).toBe(4);
    expect(s.windows.race.windMph.mean).toBe(5);
  });
  it('averages highs and lows and the share of rainy days', () => {
    expect(s.meanHighF).toBe(62);
    expect(s.meanLowF).toBe(42);
    expect(s.rainyDayShare).toBe(0.5);
    expect(s.days).toBe(2);
  });
  it('leaves days of unknown rain out of the share', () => {
    const gap = hourly('2020-04-18', [40], 0);
    gap.precipitation.fill(null);
    const more = summarizeWeather([...days, ...dayRecords(gap)], {
      race: [1, 2],
      afternoon: [2, 3],
    });
    expect(more.rainyDayShare).toBe(0.5);
    expect(more.rainClassifiedDays).toBe(2);
    expect(more.days).toBe(3);
  });
});

describe('archive URL', () => {
  it('asks for GMT with a day of padding either side of race date plus or minus three days', () => {
    const u = new URL(archiveUrl(37.8884, -122.1945, 2019, '04-17'));
    expect(u.hostname).toBe('archive-api.open-meteo.com');
    expect(u.searchParams.get('start_date')).toBe('2019-04-13');
    expect(u.searchParams.get('end_date')).toBe('2019-04-21');
    expect(u.searchParams.get('latitude')).toBe('37.888');
    expect(u.searchParams.get('wind_speed_unit')).toBe('mph');
    expect(u.searchParams.get('timezone')).toBe('GMT');
  });
});

describe('local time from GMT hours', () => {
  const gmt = (times: string[]): Hourly => ({
    time: times,
    temperature_2m: times.map(() => 50),
    precipitation: times.map(() => 0),
    wind_speed_10m: times.map(() => 5),
    wind_direction_10m: times.map(() => 270),
    wind_gusts_10m: times.map(() => 9),
  });
  it('converts across the spring-forward change, which has no 02:00', () => {
    const local = localizeHourly(
      gmt([
        '2024-03-10T07:00',
        '2024-03-10T08:00',
        '2024-03-10T09:00',
        '2024-03-10T10:00',
        '2024-03-10T11:00',
      ]),
      'America/Los_Angeles',
    );
    expect(local.time).toEqual([
      '2024-03-09T23:00',
      '2024-03-10T00:00',
      '2024-03-10T01:00',
      '2024-03-10T03:00',
      '2024-03-10T04:00',
    ]);
  });
  it('moves an evening GMT hour to the local date before', () => {
    const local = localizeHourly(gmt(['2024-04-17T03:00']), 'America/Los_Angeles');
    expect(local.time).toEqual(['2024-04-16T20:00']);
  });
  it('reads the same instants in the fall-back hour as separate local hours of one day', () => {
    const local = localizeHourly(
      gmt(['2024-11-03T08:00', '2024-11-03T09:00', '2024-11-03T10:00']),
      'America/Los_Angeles',
    );
    expect(local.time.map((t) => t.slice(0, 10))).toEqual([
      '2024-11-03',
      '2024-11-03',
      '2024-11-03',
    ]);
    expect(local.time.map((t) => t.slice(11, 13))).toEqual(['01', '01', '02']);
  });
});

describe('archive answers', () => {
  const enc = (o: unknown): Uint8Array => new TextEncoder().encode(JSON.stringify(o));
  it('rejects error envelopes and ragged or missing hourly blocks', () => {
    expect(() => reduceArchive(enc({ error: true, reason: 'limit' }))).toThrow(/limit/);
    expect(() => reduceArchive(enc({}))).toThrow();
    const ragged = hourly('2020-04-17', [40], 0);
    ragged.precipitation.pop();
    expect(() => reduceArchive(enc({ hourly: ragged }))).toThrow(/precipitation/);
    expect(() => reduceArchive(new TextEncoder().encode('<html>'))).toThrow();
  });
  it('keeps a good hourly block', () => {
    const good = hourly('2020-04-17', [40], 0);
    expect(JSON.parse(reduceArchive(enc({ hourly: good, latitude: 1 })))).toEqual(good);
  });
});

describe('the race window of days', () => {
  it('keeps local dates within three days of the race date', () => {
    const mk = (date: string) => ({ date, highF: 1, lowF: 1, rainMm: 0, hours: [] });
    const days = ['2019-04-13', '2019-04-14', '2019-04-17', '2019-04-20', '2019-04-21'].map(mk);
    expect(windowDays(days, '2019-04-17', 3).map((d) => d.date)).toEqual([
      '2019-04-14',
      '2019-04-17',
      '2019-04-20',
    ]);
  });
});
