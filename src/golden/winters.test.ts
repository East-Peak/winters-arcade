import { describe, expect, it } from 'vitest';
import { courseDefinition } from '../track/courses';
import { realRoots } from '../lab/overrides';
import { divergences, unexpectedEnds } from './compare';
import { courseFromEnv } from './course';
import { fixturesFor, WINTERS_FIXTURES } from './fixtures';
import { CHECKPOINT_EVERY, recordFixture } from './record';
import { configFingerprint, pinProblems, readGolden, readManifest, vitestVersion } from './store';

/**
 * The net under the full lap: a small set of whole races, kept in their own folder and held to
 * exact equality like the slice's. It is not a balance record: it is here to catch an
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
    expect(manifest.checkpointEvery).toBe(CHECKPOINT_EVERY);
    expect(manifest.fixtures).toEqual(WINTERS_FIXTURES.map((f) => f.id));
    expect(WINTERS_FIXTURES.every((f) => f.course === 'winters')).toBe(true);
  });

  it('are exact only on the pinned Node and Vitest, with the recorded numbers', () => {
    expect(pinned(), 'the goldens cannot be compared here').toEqual([]);
  });

  it('keep the slice and the full lap apart: a course has its own fixtures and manifest', () => {
    expect(readManifest('slice').course).toBe('slice');
    expect(readManifest('slice').fixtures).not.toEqual(readManifest('winters').fixtures);
    expect(fixturesFor('winters')).toBe(WINTERS_FIXTURES);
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
