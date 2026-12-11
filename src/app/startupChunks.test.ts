import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';
import { rolldown } from 'rolldown';
import config from '../../vite.config';
import { startupPreloadTags } from '../../scripts/lib/startup-preload';

it.each([false, true])(
  'preserves startup isolation and preloads its static graph (top-level await: %s)',
  async (asyncMain) => {
    const modules: Record<string, string> = {
      '/src/boot.ts': `import {mark} from './app/startupTiming'; mark('script-start'); globalThis.ready = globalThis.labOnly ? import('./lab') : import('./main');`,
      '/src/app/startupTiming.ts': `export const mark = (s) => globalThis.trace.push(s);`,
      '/src/main.ts': `import {mark} from './app/startupTiming'; import {actor} from './actor'; import {road} from './road'; ${asyncMain ? 'await Promise.resolve();' : ''} mark(actor + road); globalThis.later = () => import('./screens');`,
      '/src/actor.ts': `export const actor = 'actor';`,
      '/src/road.ts': `export const road = 'road';`,
      '/src/lab.ts': `import {actor} from './actor'; globalThis.trace.push(actor + ':lab-only');`,
      '/src/screens.ts': `import {actor} from './actor'; import {road} from './road'; console.log(actor, road, 'screens-only');`,
    };
    const bundle = await rolldown({
      input: '/src/boot.ts',
      plugins: [
        {
          name: 'startup-fixture',
          resolveId(id, importer) {
            if (id.startsWith('/')) return id;
            return new URL(`${id}.ts`, `file://${importer}`).pathname;
          },
          load: (id) => modules[id],
        },
      ],
    });
    try {
      const { output } = await bundle.generate({
        format: 'es',
        ...config.build?.rolldownOptions?.output,
      });
      const chunks = output.filter((part) => part.type === 'chunk');
      const main = chunks.find((part) => part.moduleIds.includes('/src/main.ts'))!;
      const boot = chunks.find((part) => part.isEntry)!;
      expect(main.moduleIds).toContain('/src/actor.ts');
      expect(main.moduleIds).toContain('/src/road.ts');
      expect(main.moduleIds).not.toContain('/src/screens.ts');
      const bootBody = chunks.find((part) => part.moduleIds.includes('/src/boot.ts'))!;
      expect(bootBody.moduleIds).toContain('/src/app/startupTiming.ts');
      expect(bootBody.moduleIds).not.toContain('/src/actor.ts');
      expect(bootBody.imports).not.toContain(main.fileName);
      expect(main.imports).toContain(bootBody.fileName);
      const dir = mkdtempSync(join(tmpdir(), 'startup-chunks-'));
      writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
      for (const chunk of chunks) writeFileSync(join(dir, chunk.fileName), chunk.code);
      for (const labOnly of [true, false]) {
        const trace = execFileSync(
          process.execPath,
          [
            '--input-type=module',
            '-e',
            `
        globalThis.trace = [];
        globalThis.labOnly = ${labOnly};
        await import(${JSON.stringify(`file://${dir}/${boot.fileName}`)});
        await globalThis.ready;
        console.log(JSON.stringify(globalThis.trace));
      `,
          ],
          { encoding: 'utf8' },
        );
        expect(JSON.parse(trace)).toEqual(
          labOnly ? ['script-start', 'actor:lab-only'] : ['script-start', 'actorroad'],
        );
      }
      const tags = startupPreloadTags(Object.fromEntries(chunks.map((c) => [c.fileName, c])), '/');
      const preloaded = tags.map((tag) =>
        chunks.find((c) => `/${c.fileName}` === tag.attrs?.href)!,
      );
      expect(preloaded).toContain(main);
      expect(preloaded).toContain(bootBody);
      expect(preloaded.length).toBeLessThanOrEqual(4);
      expect(preloaded.flatMap((c) => c.moduleIds)).not.toContain('/src/lab.ts');
      expect(preloaded.flatMap((c) => c.moduleIds)).not.toContain('/src/screens.ts');
      for (const chunk of preloaded)
        for (const dependency of chunk.imports)
          expect(preloaded.map((c) => c.fileName)).toContain(dependency);
    } finally {
      await bundle.close();
    }
  },
);
