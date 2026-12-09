// Node 24 + existing npm dependencies; Vite SSR loads TypeScript, no build or browser.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { performance } from 'node:perf_hooks';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { values, positionals } = parseArgs({
  options: {
    benchmark: { type: 'boolean' },
    merge: { type: 'boolean' },
    seeds: { type: 'string', default: '200' },
    shard: { type: 'string', default: '1/1' },
    course: { type: 'string', default: 'winters' },
    out: { type: 'string' },
  },
  allowPositionals: true,
});
function fingerprint() {
  const hash = createHash('sha256');
  const walk = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const path = resolve(dir, e.name);
      return e.isDirectory()
        ? walk(path)
        : /\.(ts|json)$/.test(e.name) && !e.name.endsWith('.test.ts')
          ? [path]
          : [];
    });
  const paths = [
    ...['game', 'sim', 'track', 'lab', 'data', 'app'].flatMap((d) => walk(resolve(root, 'src', d))),
    resolve(root, 'package-lock.json'),
    fileURLToPath(import.meta.url),
  ].sort();
  for (const path of paths)
    hash.update(relative(root, path)).update('\0').update(readFileSync(path)).update('\0');
  return hash.digest('hex');
}
const server = await createServer({
  root,
  configFile: false,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
try {
  const study = await server.ssrLoadModule('/src/lab/refGambleStudy.ts');
  const { COURSE_IDS } = await server.ssrLoadModule('/src/track/courses/index.ts');
  if (!COURSE_IDS.includes(values.course)) throw Error('Unknown course');
  const source = fingerprint();
  if (values.merge) {
    if (values.benchmark || !positionals.length) throw Error('Use --merge shard.json ...');
    const shards = positionals.map((f) => JSON.parse(readFileSync(f, 'utf8')));
    if (shards.some((s) => s.fingerprint !== source)) throw Error('Source fingerprint mismatch');
    const rows = study.mergeGamble(shards);
    console.log(study.renderGamble(rows));
    if (values.out)
      writeFileSync(
        values.out,
        JSON.stringify({ fingerprint: source, rows, summary: study.summarizeGamble(rows) }) + '\n',
        { flag: 'wx' },
      );
  } else if (values.benchmark) {
    if (positionals.length) throw Error('Unexpected arguments');
    for (const persona of ['boxed', 'legal-attacker', 'camper']) {
      const start = performance.now();
      const row = study.runGambleRace({ seed: 1, course: values.course, mode: 'gamble', persona });
      console.log(
        JSON.stringify({
          ...row,
          escape: { ...row.escape, samples: undefined },
          wallSeconds: (performance.now() - start) / 1000,
        }),
      );
    }
    console.log('Exactly three races; timing only, no sweep or balance verdict.');
  } else {
    if (positionals.length || !values.out)
      throw Error('Use --seeds N --shard i/n --course slice --out shard.json');
    const parts = values.shard.split('/');
    if (parts.length !== 2) throw Error('Use --shard i/n');
    const [shard, shards] = parts.map(Number);
    const seeds = Number(values.seeds);
    const jobs = study.studyJobs(seeds, shard, shards, values.course);
    const rows = jobs.map(study.runGambleRace);
    if (source !== fingerprint()) throw Error('Source changed during study');
    writeFileSync(
      values.out,
      JSON.stringify({ fingerprint: source, seeds, shard, shards, course: values.course, rows }) +
        '\n',
      { flag: 'wx' },
    );
    console.log(study.renderGamble(rows));
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await server.close();
}
