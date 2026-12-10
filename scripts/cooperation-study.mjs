// Bounded local experiment. No browser/build; TS loaded through the same SSR seam as balance.
import { createServer } from 'vite';
import { writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const server = await createServer({
  root,
  configFile: false,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
try {
  const { cooperationScenario, summarizeCooperation } =
    await server.ssrLoadModule('/src/lab/cooperation.ts');
  const { playRace } = await server.ssrLoadModule('/src/lab/play.ts');
  const seeds = Number(process.argv[2] ?? 30);
  if (!Number.isInteger(seeds) || seeds < 1 || seeds > 100)
    throw Error('seed count must be 1..100');
  const hash = createHash('sha256');
  function fingerprint(dir) {
    for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      const path = resolve(dir, e.name);
      if (e.isDirectory()) fingerprint(path);
      else if (e.name.endsWith('.ts') && !e.name.endsWith('.test.ts'))
        hash.update(path.slice(root.length)).update(readFileSync(path));
    }
  }
  for (const d of ['src/game', 'src/sim', 'src/track', 'src/lab']) fingerprint(resolve(root, d));
  const raw = [],
    scenarios = [],
    attackers = [];
  for (const course of ['slice', 'winters']) {
    for (let size = 1; size <= 4; size++) {
      for (const arm of [
        'committed',
        'mixed',
        'refusing',
        ...(size === 1 ? ['organized', 'bunch-refuses'] : []),
      ]) {
        const rows = Array.from({ length: seeds }, (_, seed) =>
          cooperationScenario(course, seed + 1, size, arm),
        );
        raw.push(...rows);
        const row = { course, size, arm, ...summarizeCooperation(rows) };
        scenarios.push(row);
        console.log(JSON.stringify(row));
      }
    }
    for (const mode of ['default', 'free', 'cooperation']) {
      let wins = 0,
        liveTime = 0,
        stallTime = 0,
        stallRun = 0,
        done = false;
      for (let seed = 1; seed <= seeds; seed++) {
        done = false;
        stallRun = 0;
        const record = playRace({
          course,
          seed,
          persona: 'attacker',
          leaderFree: mode === 'free',
          cooperation: mode === 'cooperation',
          onStep: (before, after) => {
            if (done) return;
            // Stop at first finish, before settlement can inflate live-move time.
            if (after.riders.some((r) => r.finishTime !== null)) {
              done = true;
              return;
            }
            const state = after.cooperation;
            const move = after.move.move;
            if (!state || !move) {
              stallRun = 0;
              return;
            }
            const field = state.groups
              .filter((g) =>
                g.riders.every((i) => !move.riders.includes(after.riders[i].profile.id)),
              )
              .sort((a, b) => b.riders.length - a.riders.length)[0];
            const dt = after.time - before.time;
            liveTime += dt;
            if (field?.queue.length === 0) {
              const was = stallRun;
              stallRun += dt;
              if (was < 6 && stallRun >= 6) stallTime += stallRun;
              else if (was >= 6) stallTime += dt;
            } else stallRun = 0;
          },
        });
        wins += Number(record.place === 1);
      }
      const row = {
        course,
        mode,
        seeds,
        wins,
        winRate: wins / seeds,
        liveTime,
        stallTime,
        stallShare: liveTime ? stallTime / liveTime : null,
      };
      attackers.push(row);
      console.log(JSON.stringify(row));
    }
  }
  const output = { fingerprint: hash.digest('hex'), seeds, scenarios, attackers, raw };
  if (process.argv[3])
    writeFileSync(process.argv[3], JSON.stringify(output, null, 2) + '\n', { flag: 'wx' });
} finally {
  await server.close();
}
