import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { format, resolveConfig } from 'prettier';
import { COURSE_IDS } from '../track/courses';
import { ringFor } from './ringFor';
import type { CourseRing, RingShape } from './courseRing';
import { ringFromRoute } from './ringFromRoute';
import { ringIndex, type IndexedRing } from './ringIndex';

export interface RingFiles {
  ids(): string[];
  read(path: string): string | undefined;
  write(path: string, text: string): void;
}
const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`;
const usage = 'usage: npm run course:ring <id>... | --all [--force] [--index]';

/** File paths are relative to courses-src. Unmarked legacy rings are compiled rings. */
export async function runRings(
  args: readonly string[],
  files: RingFiles,
  folder = fileURLToPath(new URL('../../courses-src/', import.meta.url)),
): Promise<string[]> {
  const all = args.includes('--all');
  const force = args.includes('--force');
  const index = args.includes('--index');
  const ids = args.filter((a) => !a.startsWith('--'));
  if (
    args.some((a) => a.startsWith('--') && !['--all', '--force', '--index'].includes(a)) ||
    ids.some((id) => !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) ||
    (all ? ids.length > 0 : ids.length === 0 && !index)
  )
    throw new Error(usage);
  const readJson = (path: string) => {
    const text = files.read(path);
    return text === undefined ? undefined : JSON.parse(text);
  };
  const metadata = (id: string): { name: string; shape: RingShape } => {
    const recipe = readJson(`${id}/recipe.json`);
    const course = readJson(`${id}/course.json`);
    const shape = recipe?.shape ?? 'loop';
    if (!['loop', 'point-to-point', 'out-and-back'].includes(shape))
      throw new Error(`${id}: invalid recipe shape`);
    return { name: recipe?.name ?? course?.name ?? course?.event?.name ?? id, shape };
  };
  const lines: string[] = [];
  for (const id of [...new Set(all ? files.ids() : ids)].sort()) {
    const path = `${id}/out/ring.json`;
    let ring = readJson(path) as CourseRing | undefined;
    const meta = metadata(id);
    if (!ring || ring.source === 'route' || force) {
      const route = files.read(`${id}/route.gpx`);
      if (route === undefined) {
        if (all && !ring) {
          lines.push(`${id} skipped: no route.gpx or ring.json`);
          continue;
        }
        throw new Error(`${id}: missing route.gpx`);
      }
      ring = ringFromRoute(route, meta.shape);
      files.write(path, json(ring));
    }
    lines.push(
      `${id} ${ring.shape ?? meta.shape} ${(ring.lapM / 1000).toFixed(2)} km ${Math.round(ring.climbM)} m ${ring.source ?? 'compiled'}`,
    );
  }
  if (index) {
    const entries: IndexedRing[] = [];
    for (const id of new Set([...files.ids(), ...COURSE_IDS])) {
      const saved = readJson(`${id}/out/ring.json`) as CourseRing | undefined;
      if (saved || (COURSE_IDS as readonly string[]).includes(id)) {
        entries.push({ id, ...metadata(id), ring: ringFor(id, saved ? { [id]: saved } : {}) });
      }
    }
    const filepath = resolve(folder, 'rings.index.json');
    const text = await format(json(ringIndex(entries)), {
      ...(await resolveConfig(filepath)),
      filepath,
    });
    files.write('rings.index.json', text);
  }
  return lines;
}
