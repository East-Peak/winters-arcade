// Read-only by default. --snapshot creates UNVERIFIED baseline receipts, never certifies outputs.
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { format } from 'prettier';
import { resolve } from 'node:path';
import { makeManifest, staleStages } from '../src/coursePipeline/manifest.ts';
import { root, courseReader, courseStages } from './course-manifest.mjs';
const args = process.argv.slice(2);
const option = (key) => (args.includes(key) ? args[args.indexOf(key) + 1] : undefined);
const read = courseReader({
  '@built': option('--local-built'),
  '@map': option('--local-maps'),
  '@lap': option('--lap-dir'),
});
if (args.includes('--record'))
  throw new Error(
    '--record is unsafe; generators record their own receipts. --snapshot is unverified.',
  );
let failed = false,
  count = 0;
for (const id of readdirSync(resolve(root, 'courses-src')).sort()) {
  if (option('--course') && id !== option('--course')) continue;
  if (!existsSync(resolve(root, `courses-src/${id}/out/game.json`))) continue;
  count++;
  try {
    const stages = courseStages(id, read),
      path = `courses-src/${id}/manifest.json`;
    const bytes = read(path),
      saved = bytes ? JSON.parse(bytes) : undefined;
    if (saved && saved.course !== id) throw new Error('manifest course mismatch');
    if (args.includes('--snapshot')) {
      const snapshot = makeManifest(id, stages, read, false);
      snapshot.stages = {
        ...snapshot.stages,
        ...Object.fromEntries(
          Object.entries(saved?.stages ?? {}).filter(([, receipt]) => receipt.verified),
        ),
      };
      writeFileSync(
        resolve(root, path),
        await format(JSON.stringify(snapshot), { parser: 'json' }),
      );
      console.log(`${id}: unverified baseline snapshot`);
    } else {
      const stale = staleStages(saved, stages, read);
      if (stale.length) failed = true;
      console.log(
        `${id}: ${stale.length ? stale.map((s) => s.id).join(', ') + ' need regeneration' : 'current'}`,
      );
      for (const s of stale) console.log(`  ${s.id}: ${s.reasons.join('; ')}`);
    }
  } catch (e) {
    failed = true;
    console.error(`${id}: ${e.message}`);
  }
}
if (failed || !count) process.exitCode = 1;
