import {
  closeSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readSync,
  writeFileSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { format, resolveConfig } from 'prettier';
import { MAX_RECORDING_BYTES } from './recording';
import { traceRecording, type TraceOptions } from './trace';
import type { Shape } from './route';

const usage =
  'usage: npm run course:trace <id> -- --from <file.gpx> [--name "Race name"] [--lap N] [--single] [--height-offset meters] [--shape loop|out-and-back|point-to-point] [--note "Source"] [--map local.osm] [--force]';
function noSymlink(path: string): void {
  try {
    if (lstatSync(path).isSymbolicLink()) throw new Error('output must not use symbolic links');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}
/** Check size before allocating, and cap the actual read even if the file grows. */
function readRecording(path: string): string {
  const fd = openSync(path, 'r');
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile()) throw new Error('input must be a regular file');
    if (stat.size > MAX_RECORDING_BYTES) throw new Error('recording exceeds 20 MB');
    const buffer = Buffer.alloc(MAX_RECORDING_BYTES + 1);
    let size = 0;
    while (size < buffer.length) {
      const n = readSync(fd, buffer, size, buffer.length - size, null);
      if (n === 0) break;
      size += n;
    }
    if (size > MAX_RECORDING_BYTES) throw new Error('recording exceeds 20 MB');
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, size));
  } finally {
    closeSync(fd);
  }
}

export async function runTrace(argv: readonly string[], root: string): Promise<string> {
  const args = [...argv];
  const id = args.shift();
  if (!id || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) throw new Error(usage);
  const values = new Map<string, string>();
  let force = false;
  let single = false;
  while (args.length) {
    const arg = args.shift()!;
    if (arg === '--') continue;
    if (arg === '--single' && !single) {
      single = true;
      continue;
    }
    if (arg === '--force' && !force) {
      force = true;
      continue;
    }
    if (
      !['--from', '--name', '--lap', '--shape', '--note', '--height-offset', '--map'].includes(
        arg,
      ) ||
      values.has(arg) ||
      !args[0] ||
      args[0].startsWith('--')
    )
      throw new Error(usage);
    values.set(arg, args.shift()!);
  }
  const from = values.get('--from');
  if (!from) throw new Error(usage);
  const options: TraceOptions = { single };
  if (values.has('--height-offset')) {
    const value = values.get('--height-offset')!;
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value))
      throw new Error('invalid height offset');
    options.heightOffset = Number(value);
  }
  if (values.has('--map')) options.mapXml = readRecording(resolve(values.get('--map')!));
  if (values.has('--name')) options.name = values.get('--name')!;
  if (values.has('--note')) options.note = values.get('--note')!;
  if (values.has('--shape')) {
    const shape = values.get('--shape')!;
    if (!['loop', 'out-and-back', 'point-to-point'].includes(shape)) throw new Error(usage);
    options.shape = shape as Shape;
  }
  if (values.has('--lap')) {
    const lap = values.get('--lap')!;
    if (!/^[1-9]\d*$/.test(lap)) throw new Error('lap must be a positive integer');
    options.lap = Number(lap);
  }
  const parent = resolve(root, 'courses-src');
  const folder = resolve(parent, id);
  const paths = ['route.gpx', 'recipe.json', 'SOURCES.md'].map((name) => resolve(folder, name));
  for (const path of [parent, folder, ...paths]) noSymlink(path);
  for (const path of paths) {
    try {
      lstatSync(path);
      if (!force) throw new Error('output already exists; use --force to overwrite');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
  const result = traceRecording(readRecording(resolve(from)), options);
  const [recipe, sources] = await Promise.all(
    [result.recipe, result.sources].map(async (text, i) => {
      const filepath = paths[i + 1]!;
      return format(text, { ...(await resolveConfig(filepath)), filepath });
    }),
  );
  mkdirSync(folder, { recursive: true });
  // Exclusive creation protects a route that appears after the preflight check.
  writeFileSync(paths[0]!, result.gpx, { flag: force ? 'w' : 'wx' });
  writeFileSync(paths[1]!, recipe!, { flag: force ? 'w' : 'wx' });
  writeFileSync(paths[2]!, sources!, { flag: force ? 'w' : 'wx' });
  return result.report;
}
