import { describe, expect, it } from 'vitest';
import { realRoots } from '../lab/overrides';
import { courseDefinition } from '../track/courses';
import type { Fixture } from './fixtures';
import { courseFromEnv } from './course';
import { fixturesFor } from './fixtures';
import { repin } from './repin';
import { recordFixture, type Golden } from './record';
import {
  configFingerprint,
  courseOf,
  readGolden,
  readManifest,
  vitestVersion,
  writeManifest,
  type Manifest,
} from './store';

const SMALL: Fixture = {
  id: 'unit-sit-in',
  course: 'slice',
  about: 'a short, quiet race for the repin tests',
  roster: 'default',
  player: { persona: 'sit-in', seed: 1 },
};

const golden = recordFixture(SMALL);
const stored = JSON.parse(JSON.stringify(golden)) as Golden;
const manifest: Manifest = {
  course: 'slice',
  goldenVersion: 'v1',
  node: 'v26.4.0',
  vitest: '5.1.2',
  checkpointEvery: 60,
  configFingerprint: 'old',
  fixtures: [SMALL.id],
};
const now = { node: 'v26.4.0', vitest: '5.1.2', configFingerprint: 'moved' };
const run = (over: Partial<Parameters<typeof repin>[0]> = {}) => {
  const written: Manifest[] = [];
  const problems = repin(
    {
      stored: manifest,
      now,
      fixtures: [SMALL],
      readGolden: () => stored,
      record: () => golden,
      ...over,
    },
    (m) => written.push(m),
  );
  return { problems, written };
};

describe('re-pinning after a behaviour-preserving config move', () => {
  it('changes only the fingerprint, once every fixture matches exactly', () => {
    const { problems, written } = run();
    expect(problems).toEqual([]);
    expect(written).toEqual([{ ...manifest, configFingerprint: 'moved' }]);
  });

  it('refuses, and changes nothing, when a golden diverges', () => {
    const drifted = JSON.parse(JSON.stringify(golden)) as { checkpoints: { time: number }[] };
    (drifted.checkpoints[0] as { time: number }).time += 1e-9;
    const { problems, written } = run({ record: () => drifted as unknown as Golden });
    expect(problems.join('\n')).toContain('unit-sit-in: checkpoint 0');
    expect(written).toEqual([]);
  });

  it('still insists on the pinned Node and Vitest', () => {
    const { problems, written } = run({ now: { ...now, node: 'v22.0.0' } });
    expect(problems.join('\n')).toContain('Node');
    expect(written).toEqual([]);
  });

  it('refuses a fixture list that is not the recorded one', () => {
    const { problems, written } = run({ stored: { ...manifest, fixtures: ['other'] } });
    expect(problems.join('\n')).toContain('fixtures');
    expect(written).toEqual([]);
  });

  it('refuses a race that was not ridden', () => {
    const projected = { ...golden, projected: ['limpet'] };
    const { problems, written } = run({ record: () => projected, readGolden: () => projected });
    expect(problems.join('\n')).toContain('projected');
    expect(written).toEqual([]);
  });
});

/**
 * `npm run golden:repin`: the real goldens, the real fixtures; only the manifest can change.
 * GOLDEN_COURSE=winters re-pins that course's (the slice when it is not set).
 */
describe.skipIf(process.env.GOLDEN_REPIN !== '1')('re-pinning the goldens', () => {
  it('writes the new fingerprint if every golden still matches exactly', () => {
    const course = courseFromEnv();
    const problems = repin(
      {
        stored: readManifest(course),
        now: {
          node: process.version,
          vitest: vitestVersion(),
          configFingerprint: configFingerprint(realRoots(), courseDefinition(courseOf(course))),
        },
        fixtures: fixturesFor(course),
        readGolden: (id) => readGolden(id, course),
        record: recordFixture,
      },
      writeManifest,
    );
    expect(problems, 'nothing was changed').toEqual([]);
  });
});
