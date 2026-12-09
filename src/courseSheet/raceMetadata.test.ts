import { describe, expect, it } from 'vitest';
import { raceFromCourse, buildSheet } from './sheet';
import { sunPosition, zonedInstant } from './sun';
import { renderSheetHtml } from './sheetHtml';
import { lookForCourse } from '../render/courseLook';

const settings = (id: string, race = { hours: 'unknown' }, extra = {}) =>
  raceFromCourse({ id, race, ...extra }, undefined);
const gpx =
  '<gpx><trk><trkseg><trkpt lat="38" lon="-122"/><trkpt lat="38.01" lon="-122"/></trkseg></trk></gpx>';
const build = (race: ReturnType<typeof settings>) =>
  buildSheet({
    courseId: 'test',
    gpx,
    race,
    throughYear: 2026,
    previous: undefined,
    fetcher: {
      request: async () => {
        throw new Error('offline fixture');
      },
    },
  });

describe('calendar race metadata', () => {
  it('looks up the calendar by compiled ring id', () => {
    expect(settings('cats-hill-classic')).toMatchObject({
      date: '03-20',
      dateSource: 'calendar',
      year: 2027,
    });
  });
  it('detects conflicting course dates even with a CLI override', () => {
    expect(() =>
      raceFromCourse(
        { id: 'cats-hill-classic', race: { date: '03-21', hours: 'unknown' } },
        '03-20',
      ),
    ).toThrow(/cats-hill-classic.*03-21.*2027-03-20/);
  });
  it('flags explicit unknown hours and uses a neutral daytime window', () => {
    expect(settings('cats-hill-classic')).toMatchObject({ hours: [10, 14], hoursAssumed: true });
  });
  it('still rejects missing hours', () => {
    expect(() => raceFromCourse({ id: 'cats-hill-classic' }, undefined)).toThrow(/hours/);
  });
  it.each(['burlingame', 'cherry-pie', 'early-birds', 'nevada-city', 'tour-de-nez', 'watsonville'])(
    'keeps %s undated and its look neutral',
    async (id) => {
      const race = settings(id);
      expect(race).toMatchObject({ date: '', dateSource: 'none', seasonAssumed: true });
      const sheet = await build(race);
      expect(sheet).toMatchObject({ hoursAssumed: true, seasonAssumed: true });
      expect(lookForCourse(id, sheet, {}).season).toBe('unknown');
    },
  );
  it('uses the last 90 minutes before sunset for twilight, including fractional hours', async () => {
    const sheet = await build(
      settings('cats-hill-classic', { hours: 'unknown' }, { lighting: 'twilight' }),
    );
    const [start, end] = sheet.race.hours;
    expect(end - start).toBeCloseTo(1.5, 8);
    expect(end).toBeGreaterThan(19);
    expect(end).toBeLessThan(20);
    const at = zonedInstant(
      2027,
      3,
      20,
      Math.floor(end),
      Math.round((end % 1) * 60),
      'America/Los_Angeles',
    );
    expect(sunPosition(38.005, -122, at).elevationDeg).toBeCloseTo(-0.833, 0);
    expect(sheet.sun.atStart.hour).toBe(start);
    expect(sheet.hoursAssumed).toBe(true);
  });
  it('carries flags into compact looks without exporting assumed numeric wind as copy data', async () => {
    const sheet = await build(settings('cats-hill-classic'));
    const look = lookForCourse(
      'test',
      { ...sheet, weather: { windows: { race: { windMph: { mean: 12 } } } } },
      {},
    );
    expect(look).toMatchObject({ hoursAssumed: true, sky: { windMph: null } });
    expect(look.sky.elevationDeg).not.toBeNull();
  });
});

it('labels visual assumptions even when weather is unavailable in the operator sheet', async () => {
  const sheet = await build(settings('burlingame'));
  expect(renderSheetHtml(sheet)).toContain('Hours assumed');
  expect(renderSheetHtml(sheet)).toContain('Neutral season');
});

it('does not let a CLI date replace the calendar single source', () => {
  expect(() =>
    raceFromCourse({ id: 'cats-hill-classic', race: { hours: 'unknown' } }, '04-01'),
  ).toThrow(/override.*calendar/);
  expect(() => raceFromCourse({ id: 'burlingame', race: { hours: 'unknown' } }, '04-01')).toThrow(
    /override.*calendar/,
  );
});
