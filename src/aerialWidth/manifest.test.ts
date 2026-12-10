import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
it('invalidates aerial evidence if the existing GPX parser or distance convention changes', () => {
  const result = spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
    import {courseStages,courseReader} from './scripts/course-manifest.mjs';
    import {staleStages} from './src/coursePipeline/manifest.ts';
    const read=courseReader({'@lap':process.env.HOME+'/.openclaw/workspace/docs/specs'});
    const manifest=JSON.parse(read('courses-src/cats-hill-classic/manifest.json'));
    const stages=courseStages('cats-hill-classic',read);
    console.log(JSON.stringify(['src/courseDraft/gpx.ts','src/courseSheet/geo.ts'].map(path =>
      staleStages(manifest,stages,p => p===path ? 'changed source' : read(p))
        .find(s=>s.id==='aerial-width')?.reasons.includes('input changed: '+path) ?? false)));
  `,
    ],
    { cwd: resolve(import.meta.dirname, '../..'), encoding: 'utf8' },
  );
  expect(result.status, result.stderr).toBe(0);
  expect(JSON.parse(result.stdout)).toEqual([true, true]);
});
