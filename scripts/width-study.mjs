// No build/browser: Vite is used only as the repository's TypeScript module loader.
import { createServer } from 'vite';
import { URL } from 'node:url';
import { appendFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
const output = process.argv[2];
if (!output) throw new Error('Usage: node scripts/width-study.mjs /absolute/output.jsonl [seeds]');
const seeds = Number(process.argv[3] ?? 30);
const server = await createServer({
  configFile: false,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
try {
  const { loadWidthTrack } = await server.ssrLoadModule('/src/courseDraft/widthFiles.ts');
  const { runWidthStudy } = await server.ssrLoadModule('/src/lab/widthStudy.ts');
  const profile = loadWidthTrack(new URL('../courses-src/cats-hill-classic/', import.meta.url), 1);
  const constant = {
    ...profile,
    widthProfile: {
      ...profile.widthProfile,
      knots: [
        { atM: 0, widthM: 7 },
        { atM: profile.widthProfile.lengthM, widthM: 7 },
      ],
    },
  };
  for (const size of [12, 40])
    for (let seed = 1; seed <= seeds; seed++)
      for (const [condition, track] of [
        ['constant7', constant],
        ['profile', profile],
      ]) {
        const row = { condition, ...runWidthStudy(track, size, seed, () => performance.now()) };
        appendFileSync(output, JSON.stringify(row) + '\n');
        console.log(
          size,
          seed,
          condition,
          `finished=${row.finished}`,
          `overlaps=${row.overlaps}`,
          `stalls=${row.stalls}`,
        );
      }
} finally {
  await server.close();
}
