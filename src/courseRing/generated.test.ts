import { afterEach, beforeEach, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import * as prettier from 'prettier';
import { runRings } from './run';
import { ringFromRoute } from './ringFromRoute';
import { toGpx } from '../courseRoute/route';

let root: string;
beforeEach(() => {
  root = mkdtempSync(resolve('src/courseRing/.format-test-'));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

it.each([false, true])(
  'formats the index with target config (override: %s), preserving ignored rings',
  async (override) => {
    const folder = resolve(root, 'courses-src');
    const route = toGpx([
      { lat: 0, lon: 0, ele: 0 },
      { lat: 0, lon: 0.005, ele: 10 },
    ]);
    const files: Record<string, string> = { 'synthetic-loop/route.gpx': route };
    if (override) {
      const config = await prettier.resolveConfig(resolve('courses-src/rings.index.json'));
      writeFileSync(resolve(root, '.prettierrc.json'), JSON.stringify({ ...config, tabWidth: 4 }));
    }
    await runRings(
      ['synthetic-loop', '--index'],
      {
        ids: () => ['synthetic-loop'],
        read: (path) => files[path],
        write: (path, text) => {
          files[path] = text;
          const full = resolve(folder, path);
          mkdirSync(dirname(full), { recursive: true });
          writeFileSync(full, text);
        },
      },
      folder,
    );
    const ringPath = resolve('courses-src/synthetic-loop/out/ring.json');
    expect(
      (await prettier.getFileInfo(ringPath, { ignorePath: resolve('.prettierignore') })).ignored,
    ).toBe(true);
    expect(files['synthetic-loop/out/ring.json']).toBe(
      `${JSON.stringify(ringFromRoute(route), null, 2)}\n`,
    );
    const filepath = resolve(folder, 'rings.index.json');
    expect(
      (
        await prettier.getFileInfo(resolve('courses-src/rings.index.json'), {
          ignorePath: resolve('.prettierignore'),
        })
      ).ignored,
    ).toBe(false);
    const options = await prettier.resolveConfig(filepath);
    expect(options).not.toBeNull();
    expect(await prettier.check(readFileSync(filepath, 'utf8'), { ...options, filepath })).toBe(
      true,
    );
  },
);
