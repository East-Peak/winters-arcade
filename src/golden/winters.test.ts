import { describe, expect, it } from 'vitest';
import { courseDefinition } from '../track/courses';
import { CALM } from '../sim';
import { realRoots } from '../lab/overrides';
import { divergences, unexpectedEnds } from './compare';
import { courseFromEnv, updateCourseFromEnv } from './course';
import {
  fixturesFor,
  WINTERS_CALM_FIXTURES,
  WINTERS_FIXTURES,
  WINTERS_WIND_FIXTURES,
  type Fixture,
} from './fixtures';
import { CHECKPOINT_EVERY, recordFixture } from './record';
import { configFingerprint, pinProblems, readGolden, readManifest, vitestVersion } from './store';

/**
 * The net under the full lap: a small set of whole races, calm and in each of the course's three
 * winds (each fixture names its wind), kept in one folder (winters-v4, recorded for Goal B4's
 * move and tactical state) and held to exact equality like the slice's. winters-v1 (calm),
 * winters-v2-wind and winters-v3 stay on disk, retired from the gate: each changed every full-lap trace. It is not a balance record: it is here to catch an
 * accidental change to how the long course rides.
 */
const pinned = (): string[] =>
  pinProblems(readManifest('winters'), {
    node: process.version,
    vitest: vitestVersion(),
    configFingerprint: configFingerprint(realRoots(), courseDefinition('winters')),
  });

describe('golden races on the full lap', () => {
  it('are recorded for exactly the fixtures there are, on the winters course', () => {
    const manifest = readManifest('winters');
    expect(manifest.course).toBe('winters');
    expect(manifest.goldenVersion).toBe('winters-v4');
    expect(manifest.checkpointEvery).toBe(CHECKPOINT_EVERY);
    expect(manifest.fixtures).toEqual(WINTERS_FIXTURES.map((f) => f.id));
    expect(WINTERS_FIXTURES.every((f) => f.course === 'winters')).toBe(true);
  });

  it('cover calm air and all three winds of the course, each wind named', () => {
    expect(WINTERS_FIXTURES).toEqual([...WINTERS_CALM_FIXTURES, ...WINTERS_WIND_FIXTURES]);
    expect(WINTERS_CALM_FIXTURES.every((f) => f.wind === undefined)).toBe(true);
    const real = courseDefinition('winters').winds.map((o) => o.wind);
    for (const wind of real) {
      expect(
        WINTERS_WIND_FIXTURES.some(
          (f) => f.wind?.from === wind.from && f.wind?.speed === wind.speed,
        ),
        `${wind.from}/${wind.speed}`,
      ).toBe(true);
    }
    for (const f of WINTERS_WIND_FIXTURES) {
      expect(
        real.some((w) => w.from === f.wind?.from && w.speed === f.wind?.speed),
        f.id,
      ).toBe(true);
    }
    expect(new Set(WINTERS_FIXTURES.map((f) => f.id)).size).toBe(WINTERS_FIXTURES.length);
  });

  it('are exact only on the pinned Node and Vitest, with the recorded numbers', () => {
    expect(pinned(), 'the goldens cannot be compared here').toEqual([]);
  });

  it('keep the slice and the full lap apart: a course has its own fixtures and manifest', () => {
    expect(readManifest('slice').course).toBe('slice');
    expect(readManifest('slice').fixtures).not.toEqual(readManifest('winters').fixtures);
    expect(fixturesFor('winters')).toBe(WINTERS_FIXTURES);
  });

  it('are not the calm races: a wind moves the whole race', () => {
    const calm = recordFixture({ ...(WINTERS_WIND_FIXTURES[0] as Fixture), wind: CALM });
    expect(divergences(readGolden('competent-prevailing', 'winters'), calm)).not.toEqual([]);
  });

  describe.each(WINTERS_FIXTURES)('$id', (fixture) => {
    it('rides the same race, step for step', () => {
      expect(pinned(), 'the goldens cannot be compared here').toEqual([]);
      const fresh = recordFixture(fixture);
      expect(unexpectedEnds(fixture, fresh)).toEqual([]);
      expect(divergences(readGolden(fixture.id, 'winters'), fresh)).toEqual([]);
    });
  });
});

describe('the dedicated golden races on the full lap hold the event they are named for', () => {
  const events = (id: string, type: string): number =>
    readGolden(id, 'winters').events.filter((e) => e.type === type).length;

  it('a bust and its release, a disqualification, a crash on the bales, a drop at the summit', () => {
    expect(events('bust', 'bust')).toBe(1);
    expect(events('bust', 'released')).toBe(1);
    expect(events('disqualified', 'bust')).toBe(3);
    expect(events('disqualified', 'disqualified')).toBe(1);
    expect(events('bale-crash-player', 'crash')).toBeGreaterThanOrEqual(1);
    expect(events('dropped-at-summit', 'kom')).toBe(1);
  });

  it('every one of them was ridden over the line: nothing projected, nothing timed out', () => {
    for (const fixture of WINTERS_FIXTURES) {
      const golden = readGolden(fixture.id, 'winters');
      expect(golden.timedOut, fixture.id).toBe(false);
      expect(golden.projected, fixture.id).toEqual([]);
    }
  });
});

describe('the course the golden commands work on', () => {
  it('is the slice unless GOLDEN_COURSE says another, and refuses what is not a course', () => {
    expect(courseFromEnv({})).toBe('slice');
    expect(courseFromEnv({ GOLDEN_COURSE: '' })).toBe('slice');
    expect(courseFromEnv({ GOLDEN_COURSE: 'winters' })).toBe('winters');
    expect(() => courseFromEnv({ GOLDEN_COURSE: 'nowhere' })).toThrow(/not a course/);
  });
});

describe('what golden:update may record', () => {
  it('refuses the slice, whose traces are only ever compared (or re-pinned by manifest)', () => {
    expect(() => updateCourseFromEnv({})).toThrow(/never re-recorded/);
    expect(() => updateCourseFromEnv({ GOLDEN_COURSE: '' })).toThrow(/never re-recorded/);
    expect(() => updateCourseFromEnv({ GOLDEN_COURSE: 'slice' })).toThrow(/golden:repin/);
    expect(updateCourseFromEnv({ GOLDEN_COURSE: 'winters' })).toBe('winters');
  });
});
