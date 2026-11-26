import type { Fixture } from './fixtures';
import type { Golden } from './record';

type Path = readonly (string | number)[];

interface Difference {
  readonly path: Path;
  readonly expected: unknown;
  readonly actual: unknown;
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;

/** The first place two JSON values differ, walking both in the stored golden's own order. */
function firstDifference(expected: unknown, actual: unknown, path: Path = []): Difference | null {
  if (Array.isArray(expected) && Array.isArray(actual)) {
    const n = Math.max(expected.length, actual.length);
    for (let i = 0; i < n; i++) {
      const found = firstDifference(expected[i], actual[i], [...path, i]);
      if (found) return found;
    }
    return expected.length === actual.length ? null : { path, expected, actual };
  }
  if (
    isObject(expected) &&
    isObject(actual) &&
    !Array.isArray(expected) &&
    !Array.isArray(actual)
  ) {
    for (const key of new Set([...Object.keys(expected), ...Object.keys(actual)])) {
      const found = firstDifference(expected[key], actual[key], [...path, key]);
      if (found) return found;
    }
    return null;
  }
  return Object.is(expected, actual) ? null : { path, expected, actual };
}

const show = (x: unknown): string => JSON.stringify(x) ?? 'undefined';

/** Says where a difference is in the golden's own words: checkpoint, step, rider, field. */
function describe(golden: Golden, { path }: Difference): string {
  const [section, a, b, c, ...more] = path;
  if (section === 'checkpoints' && typeof a === 'number') {
    const at = `checkpoint ${a} (step ${golden.checkpoints[a]?.step ?? '?'})`;
    if (b === 'riders' && typeof c === 'number') {
      const field = typeof more[0] === 'number' ? golden.checkpointFields[more[0]] : undefined;
      return `${at}, rider ${c} (${golden.ids[c] ?? '?'})${field ? `, field ${field}` : ''}`;
    }
    return `${at}, ${[b, c, ...more].filter((p) => p !== undefined).join('.')}`;
  }
  if (section === 'terminal' && b === 'riders' && typeof c === 'number') {
    return `terminal, rider ${c} (${golden.ids[c] ?? '?'}), field ${more.join('.')}`;
  }
  return path.join('.');
}

/**
 * What differs between a stored golden and a fresh recording: one line per section that
 * differs, each naming the fixture and the first place it goes wrong. Empty when they match.
 * Both sides go through JSON first, so a golden read from disk compares like for like.
 */
export function divergences(stored: Golden, fresh: Golden): string[] {
  const expected: unknown = JSON.parse(JSON.stringify(stored));
  const actual: unknown = JSON.parse(JSON.stringify(fresh));
  const out: string[] = [];
  for (const key of Object.keys(stored)) {
    const found = firstDifference(
      (expected as Record<string, unknown>)[key],
      (actual as Record<string, unknown>)[key],
      [key],
    );
    if (!found) continue;
    if (found.path[0] === 'events' && typeof found.path[1] === 'number') {
      const i = found.path[1];
      const counts = `${stored.events.length} events expected, ${fresh.events.length} got`;
      out.push(
        `${stored.fixture}: event ${i}: expected ${show(stored.events[i])}, got ${show(fresh.events[i])} (${counts})`,
      );
      continue;
    }
    out.push(
      `${stored.fixture}: ${describe(stored, found)}: expected ${show(found.expected)}, got ${show(found.actual)}`,
    );
  }
  return out;
}

/**
 * A golden must be a race that was ridden to the end. A projected finish or a timeout is a
 * problem unless the fixture declares it (and gives its reason in `allows`).
 */
export function unexpectedEnds(fixture: Fixture, golden: Golden): string[] {
  const allowed = fixture.allows;
  const problems: string[] = [];
  const surprise = golden.projected.filter((id) => !allowed?.projected?.includes(id));
  if (surprise.length > 0) {
    problems.push(`${fixture.id}: finish projected, not ridden, for ${surprise.join(', ')}`);
  }
  if (golden.timedOut && !allowed?.timedOut) {
    problems.push(`${fixture.id}: the race timed out at the recorder's step cap`);
  }
  return problems;
}
