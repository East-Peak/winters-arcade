// Node 24 + npm ci, no browser or build. Like balance.mjs, load TS through Vite SSR.
// --shard i/n --seeds N --out shard.json; --merge shard1.json shard2.json ...
// --benchmark runs exactly three races (including an observed/default byte-identity check).
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const server = await createServer({
  root,
  configFile: false,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
// Fingerprint file content, not git status: works on a source archive and catches dirty code.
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
    ...['game', 'sim', 'track', 'lab', 'data'].flatMap((d) => walk(resolve(root, 'src', d))),
    resolve(root, 'package-lock.json'),
    fileURLToPath(import.meta.url),
  ].sort();
  for (const path of paths)
    hash.update(relative(root, path)).update('\0').update(readFileSync(path)).update('\0');
  return hash.digest('hex');
}
try {
  const study = await server.ssrLoadModule('/src/lab/leaderRuleStudy.ts');
  const args = study.parseStudyArgs(process.argv.slice(2));
  if (args.kind === 'merge') {
    const files = args.files.map((f) => JSON.parse(readFileSync(f, 'utf8')));
    const source = fingerprint();
    if (files.some((f) => f.fingerprint !== source))
      throw Error('Study source differs from these results; merge using the same source checkout');
    const rows = study.mergeStudy(files);
    console.log(
      `Complete paired matrix: ${rows.length} races; ${files[0].seeds} seeds; ${files.length} shards.`,
    );
    console.log(study.renderStudy(rows));
  } else if (args.kind === 'benchmark') {
    const { playRace } = await server.ssrLoadModule('/src/lab/play.ts');
    const job = { course: 'slice', wind: 'calm', persona: 'attacker', seed: 1, mode: 2 };
    const times = [];
    const time = (label, fn) => {
      const start = performance.now();
      const result = fn();
      const seconds = (performance.now() - start) / 1000;
      times.push(seconds);
      console.log(`${label}: ${seconds.toFixed(3)} wall seconds`);
      return result;
    };
    const baseline = time('slice default, attacker, seed 1', () =>
      playRace({ course: 'slice', persona: 'attacker', seed: 1 }),
    );
    const observed = time('slice mode 2 observed, attacker, seed 1', () => study.runStudyRace(job));
    if (JSON.stringify(baseline) !== JSON.stringify(observed.record))
      throw Error('Observed default race differs byte-for-byte');
    console.log('Default and mode 2 observed RaceRecord: byte-identical.');
    const long = time('pescadero mode 1 observed, attacker, seed 1', () =>
      study.runStudyRace({ ...job, course: 'pescadero', mode: 1 }),
    );
    for (const row of [observed, long])
      console.log(
        JSON.stringify({
          course: row.course,
          mode: row.mode,
          winner: row.winner,
          finishTime: row.finishTime,
          timedOut: row.record.timedOut,
          projected: row.record.projected,
          ...row.observation,
        }),
      );
    console.log(
      `Exactly 3 races; mean ${(times.reduce((a, b) => a + b, 0) / 3).toFixed(3)} wall seconds. Not a matrix-weighted estimate. Full matrix at N=200: ${study.studyJobs(200, 1, 1).length} races.`,
    );
  } else {
    const jobs = study.studyJobs(args.seeds, args.shard, args.shards, args.mini);
    const rows = [];
    const source = fingerprint();
    console.error(`Shard ${args.shard}/${args.shards}: ${jobs.length} races (single process).`);
    for (const job of jobs) {
      rows.push(study.runStudyRace(job));
      if (rows.length % 100 === 0) console.error(`${rows.length}/${jobs.length}`);
    }
    if (source !== fingerprint())
      throw Error('Source changed during study; refusing mixed results');
    writeFileSync(
      args.out,
      JSON.stringify({
        version: 1,
        ...(args.mini && { mini: true }),
        fingerprint: source,
        seeds: args.seeds,
        shard: args.shard,
        shards: args.shards,
        rows,
      }) + '\n',
      { flag: 'wx' },
    );
    console.error(`Wrote ${args.out}`);
  }
} catch (error) {
  console.error(`leader-rule-study: ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
} finally {
  await server.close();
}
