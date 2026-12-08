/** Bounded reads even if a seed file grows after it is opened. */
import { closeSync, fstatSync, openSync, readSync } from 'node:fs';
import { SEED_MAX_BYTES } from './extract';

export function readSeedFile(path: string, limit = SEED_MAX_BYTES): Uint8Array | undefined {
  let fd: number;
  try {
    fd = openSync(path, 'r');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile()) throw new Error(`Seed is not a regular file: ${path}`);
    if (stat.size > limit) throw new Error(`Seed exceeds ${limit} byte limit: ${path}`);
    const chunks: Buffer[] = [];
    let total = 0;
    while (true) {
      const chunk = Buffer.alloc(Math.min(65536, limit + 1 - total));
      const count = readSync(fd, chunk, 0, chunk.length, null);
      if (!count) return Buffer.concat(chunks, total);
      total += count;
      if (total > limit) throw new Error(`Seed exceeds ${limit} byte limit: ${path}`);
      chunks.push(chunk.subarray(0, count));
    }
  } finally {
    closeSync(fd);
  }
}
