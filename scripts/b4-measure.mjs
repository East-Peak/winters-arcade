// B4 measurements, through Vite's SSR loader (as the balance lab does):
//   node scripts/b4-measure.mjs bench [--reps 7]
//       Times `stepRace` on a fixed 6000-step winters race; prints ms per step (median of reps).
//   node scripts/b4-measure.mjs move --wind calm|prevailing|strong|northerly [--seeds 40] [--help-off]
//       Rides the lone move at the three places for that wind; prints one JSON row per race.
// The clock is read here, never in src/lab.
import { dirname, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [command, ...rest] = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = rest.indexOf(`--${name}`);
  return i < 0 ? fallback : rest[i + 1];
};

const server = await createServer({
  root,
  configFile: false,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});

try {
  if (command === 'bench') {
    const { runStepBench, BENCH_STEPS } = await server.ssrLoadModule('/src/lab/stepBench.ts');
    const reps = Number(flag('reps', 7));
    runStepBench(600); // warm up the JIT
    const times = [];
    let checksum = 0;
    for (let i = 0; i < reps; i++) {
      const t = performance.now();
      checksum = runStepBench();
      times.push(((performance.now() - t) / BENCH_STEPS) * 1000);
    }
    times.sort((a, b) => a - b);
    const median = times[Math.floor(times.length / 2)];
    console.log(
      JSON.stringify({
        usPerStepMedian: Number(median.toFixed(2)),
        usPerStepMin: Number(times[0].toFixed(2)),
        usPerStepAll: times.map((t) => Number(t.toFixed(2))),
        checksum,
      }),
    );
  } else if (command === 'move') {
    const study = await server.ssrLoadModule('/src/lab/moveStudy.ts');
    const wantedWind = flag('wind');
    const wind = study.studyWinds().find((w) => w.name === wantedWind);
    if (!wind) throw new Error(`--wind must be one of calm, prevailing, strong, northerly`);
    const helpOff = rest.includes('--help-off');
    for (const place of study.PLACE_NAMES) {
      for (const seed of study.seedsUpTo(Number(flag('seeds', 40)))) {
        console.log(JSON.stringify(study.rideMove(seed, place, wind, helpOff)));
      }
    }
  } else {
    throw new Error('usage: b4-measure.mjs bench | move --wind <name>');
  }
} finally {
  await server.close();
}
