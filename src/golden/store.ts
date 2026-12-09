import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { realRoots, type OverrideRoots } from '../lab/overrides';
import { courseDefinition, DEFAULT_COURSE_ID } from '../track/courses';
import type { CourseDefinition, CourseId } from '../track/course';
import { CHECKPOINT_EVERY, type Golden } from './record';

/**
 * Which set of goldens the tests hold the game to. v1 was the game before the brake change
 * (it is in the history, no longer in the tree); v2 is the game with braking, recorded once by
 * the commit that made it, into src/golden/v2.
 *
 * One-time exception (owner, 2026-12-04), to "the slice is never re-recorded": the goldens whose
 * traces moved only because of the ref's suspicion rules (the radio, then the third close call in a
 * minute) were re-recorded in place, on top of the B4 racing code, after every fixture was compared
 * and the rest matched exactly: slice line-crosser-default, line-crosser-varied,
 * sly-line-crosser-default, sly-line-crosser-varied, first-timer-varied-b, disqualified; winters-v4
 * disqualified, first-timer-varied, first-timer-varied-strong, sit-in-varied,
 * sit-in-varied-northerly. It covers nothing else.
 *
 * A second one-time exception (owner, 2026-12-05), for the cup rule alone (GAME.pickups: the rider
 * leading the race leaves the cups until the last KOM, a cup is back in 2 s): who gets a cup, and
 * when it returns, is in every race, so all 36 slice traces and all 18 of winters-v4 moved and were
 * re-recorded in place, after every one of the 54 compared exactly with the rule switched off.
 * It covers nothing else.
 *
 * A third one-time exception (owner, 2026-12-06: "you can re-record whatever you want"), for the release: the
 * field of twelve riders, the finish at 5,540 m, the ref's patrol and bust range of 40 m, the cup rule
 * `leaderTakes` 2 with `leaderClear` 0.3 s and the catch-up help from 0.45 s. Together they move every race,
 * so all 36 slice traces and all 18 of winters-v4 were recorded afresh, once, on the second Mac, with the
 * slice guard of `golden:update` lifted for the run (the guard stays in the tree). The same recording absorbed
 * what changed in its inputs, none of it a change in how a race is ridden: the fixtures' premises (kom-and-pickup
 * puts rider 1 2 m behind rider 2; bottle-or-cup moves rider 6 out of the front row; the full lap's surprise
 * places 5,200 and 5,340 became 3,850 and 3,890, the valley's stretch having closed when the line moved to
 * 5,540) and the words of the full lap's laps card ("about 8" and "about 12 minutes"), which are part of the
 * course fingerprint. It covers nothing else. (Later in the review: bottle-or-cup's rider 6 was moved again,
 * to the back of the grid, because the first placement started inside two bump boxes; and the sly line-crosser
 * persona gained a margin from the ref, which moved its two traces. Only those three traces changed.)
 */
export const GOLDEN_VERSION = 'v2';

/** Each course's goldens live in their own folder, with their own manifest. */
const GOLDEN_FOLDERS: Readonly<Record<GoldenSet, string>> = {
  slice: GOLDEN_VERSION,
  // winters-v4: recorded for Goal B4 step 1 (the move, and the tactical state: every step's
  // intents and memory, every tick's move). winters-v1, winters-v2-wind and winters-v3 are
  // retired from the gate and kept on disk.
  winters: 'winters-v4',
  // Berkeley has no goldens yet: no race of it is recorded, and `courseFromEnv` refuses to name it.
  berkeley: 'berkeley-none',
  // Pescadero follows Berkeley: no recordings and no golden updates.
  pescadero: 'pescadero-none',
};

/** A folder of goldens: each course has one. */
export type GoldenSet = CourseId;

/** The course a set of goldens is ridden on. */
export function courseOf(set: GoldenSet): CourseId {
  return set;
}

export interface Manifest {
  /** The course these goldens were ridden on. */
  readonly course: CourseId;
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

const directoryOf = (set: GoldenSet): string => join(__dirname, GOLDEN_FOLDERS[set]!);
const goldenPath = (id: string, set: GoldenSet): string => join(directoryOf(set), `${id}.json`);
const manifestPath = (set: GoldenSet): string => join(directoryOf(set), 'manifest.json');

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
  course: CourseDefinition = courseDefinition(DEFAULT_COURSE_ID),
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

export function currentManifest(
  fixtures: readonly string[],
  set: GoldenSet = DEFAULT_COURSE_ID,
): Manifest {
  const course = courseOf(set);
  return {
    course,
    goldenVersion: GOLDEN_FOLDERS[set]!,
    node: process.version,
    vitest: vitestVersion(),
    checkpointEvery: CHECKPOINT_EVERY,
    configFingerprint: configFingerprint(realRoots(), courseDefinition(course)),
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

export function readManifest(set: GoldenSet = DEFAULT_COURSE_ID): Manifest {
  // A manifest recorded before courses had ids is the default course's.
  const stored = JSON.parse(readFileSync(manifestPath(set), 'utf8')) as Partial<Manifest>;
  return { course: courseOf(set), ...stored } as Manifest;
}

export function readGolden(id: string, set: GoldenSet = DEFAULT_COURSE_ID): Golden {
  return JSON.parse(readFileSync(goldenPath(id, set), 'utf8')) as Golden;
}

/** Rewrites the manifest alone (re-pinning): the goldens are not touched. */
export function writeManifest(manifest: Manifest): void {
  writeFileSync(
    join(__dirname, manifest.goldenVersion, 'manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
}

/** Writes the whole version: one file per golden, and the manifest. Compact JSON, exact doubles. */
export function writeGoldens(goldens: readonly Golden[], set: GoldenSet = DEFAULT_COURSE_ID): void {
  mkdirSync(directoryOf(set), { recursive: true });
  for (const golden of goldens)
    writeFileSync(goldenPath(golden.fixture, set), `${JSON.stringify(golden)}\n`);
  const manifest = currentManifest(
    goldens.map((g) => g.fixture),
    set,
  );
  writeFileSync(manifestPath(set), `${JSON.stringify(manifest, null, 2)}\n`);
}
