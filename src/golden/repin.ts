import { divergences, unexpectedEnds } from './compare';
import type { Fixture } from './fixtures';
import type { Golden } from './record';
import { pinProblems, type Manifest } from './store';

export interface RepinInput {
  readonly stored: Manifest;
  /** Where things stand now (the fingerprint included). */
  readonly now: Pick<Manifest, 'node' | 'vitest' | 'configFingerprint'>;
  readonly fixtures: readonly Fixture[];
  readGolden(id: string): Golden;
  record(fixture: Fixture): Golden;
}

/**
 * Re-pinning is for a config that moved with no change in behaviour (numbers relocated into
 * course data, say). It does the whole exact comparison of every fixture, and only if all of
 * them match does it write the manifest with the new fingerprint, and nothing else changed. A golden is never re-recorded: that is `golden:update`, for the one commit that
 * makes an allowed behaviour change.
 */
export function repin(
  { stored, now, fixtures, readGolden, record }: RepinInput,
  write: (manifest: Manifest) => void,
): string[] {
  // Node and Vitest stay pinned; the fingerprint is the one thing being allowed to move.
  const problems = pinProblems(stored, { ...now, configFingerprint: stored.configFingerprint });
  if (fixtures.map((f) => f.id).join() !== stored.fixtures.join()) {
    problems.push('the fixtures are not the ones the goldens were recorded for');
  }
  if (problems.length === 0) {
    for (const fixture of fixtures) {
      const fresh = record(fixture);
      problems.push(
        ...unexpectedEnds(fixture, fresh),
        ...divergences(readGolden(fixture.id), fresh),
      );
    }
  }
  if (problems.length === 0) write({ ...stored, configFingerprint: now.configFingerprint });
  return problems;
}
