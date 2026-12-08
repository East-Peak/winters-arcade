import { mkdtempSync, writeFileSync, truncateSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { readSeedFile } from './extractFiles';

it('reads seed bytes with a hard cap and distinguishes missing files from invalid files', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sheet-seed-'));
  const path = join(dir, 'layer.json');
  expect(readSeedFile(path, 10)).toBeUndefined();
  writeFileSync(path, '1234567890');
  expect(new TextDecoder().decode(readSeedFile(path, 10))).toBe('1234567890');
  truncateSync(path, 11);
  expect(() => readSeedFile(path, 10)).toThrow(/limit/);
  expect(() => readSeedFile(dir, 10)).toThrow();
});
