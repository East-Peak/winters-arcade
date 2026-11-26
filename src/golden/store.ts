import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { realRoots, type OverrideRoots } from '../lab/overrides';
import { SLICE_COURSE } from '../track/courses/slice';
import { type CourseDefinition } from '../track/course';
import { CHECKPOINT_EVERY, type Golden } from './record';

/**
 * Which set of goldens the tests hold the game to. v1 was the game before the brake change
 * (it is in the history, no longer in the tree); v2 is the game with braking, recorded once by
 * the commit that made it, into src/golden/v2.
 */
export const GOLDEN_VERSION = 'v2';

export interface Manifest {
  readonly goldenVersion: string;
  /** Goldens are exact on this Node and Vitest, on this machine; not across engines. */
  readonly node: string;
  readonly vitest: string;
  readonly checkpointEvery: number;
  /** A digest of GAME, TUNING, AI, ROSTER and the course as they were when recorded. */
  readonly configFingerprint: string;
  /** Fixture ids, in the order recorded. */
  readonly fixtures: readonly string[];
}

const directory = join(__dirname, GOLDEN_VERSION);
const goldenPath = (id: string): string => join(directory, `${id}.json`);
const manifestPath = join(directory, 'manifest.json');

/** Sorts keys so the text depends on the values and not on how an object was built. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    typeof v === 'object' && v !== null && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  );
}

/**
 * What the lab's `--set` can reach, and the course the fixtures ride, as one digest: any
 * override anywhere, or any edit to the course's sectors and set pieces, changes it.
 */
export function configFingerprint(
  roots: OverrideRoots = realRoots(),
  course: CourseDefinition = SLICE_COURSE,
): string {
  const { GAME, TUNING, AI, ROSTER } = roots;
  return createHash('sha256')
    .update(canonical({ GAME, TUNING, AI, ROSTER, COURSE: course }))
    .digest('hex');
}

export function vitestVersion(): string {
  const { version } = createRequire(__filename)('vitest/package.json') as { version: string };
  return version;
}

export function currentManifest(fixtures: readonly string[]): Manifest {
  return {
    goldenVersion: GOLDEN_VERSION,
    node: process.version,
    vitest: vitestVersion(),
    checkpointEvery: CHECKPOINT_EVERY,
    configFingerprint: configFingerprint(),
    fixtures,
  };
}

/** Why the goldens cannot be trusted to compare here at all; empty when they can. */
export function pinProblems(
  stored: Manifest,
  now: Pick<Manifest, 'node' | 'vitest' | 'configFingerprint'>,
): string[] {
  const problems: string[] = [];
  if (now.node !== stored.node) {
    problems.push(
      `goldens were recorded on Node ${stored.node}, this is Node ${now.node}: they are exact only on the pinned Node`,
    );
  }
  if (now.vitest !== stored.vitest) {
    problems.push(
      `goldens were recorded on Vitest ${stored.vitest}, this is Vitest ${now.vitest}: they are exact only on the pinned Vitest`,
    );
  }
  if (now.configFingerprint !== stored.configFingerprint) {
    problems.push(
      "GAME, TUNING, AI, ROSTER or the course is not what the goldens were recorded with: a number was changed in the source or overridden at run time (the lab's --set), so no race can be compared. After a config move that changes no behaviour, use npm run golden:repin (it first checks every golden still matches exactly); use npm run golden:update only in the one commit that makes an allowed behaviour change",
    );
  }
  return problems;
}

export function readManifest(): Manifest {
  return JSON.parse(readFileSync(manifestPath, 'utf8')) as Manifest;
}

export function readGolden(id: string): Golden {
  return JSON.parse(readFileSync(goldenPath(id), 'utf8')) as Golden;
}

/** Rewrites the manifest alone (re-pinning): the goldens are not touched. */
export function writeManifest(manifest: Manifest): void {
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}

/** Writes the whole version: one file per golden, and the manifest. Compact JSON, exact doubles. */
export function writeGoldens(goldens: readonly Golden[]): void {
  mkdirSync(directory, { recursive: true });
  for (const golden of goldens)
    writeFileSync(goldenPath(golden.fixture), `${JSON.stringify(golden)}\n`);
  const manifest = currentManifest(goldens.map((g) => g.fixture));
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}
