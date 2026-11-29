// B4 measurements, through Vite's SSR loader (as the balance lab does):
//   node scripts/b4-measure.mjs bench [--reps 7]
//       Times `stepRace` on a fixed 6000-step winters race; prints ms per step (median of reps).
//   node scripts/b4-measure.mjs move --wind calm|prevailing|strong|northerly [--seeds 40] [--help-off] [--willing set|zero|all] [--share 0.9]
//       Rides the lone move at the three places for that wind; prints one JSON row per race.
//   node scripts/b4-measure.mjs block --wind <name> [--seeds 40] [--places flats,taper,pastKom]
//       The block's worth: four arms from one recorded state per race (see src/lab/blockWorth.ts).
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

/** The seeds asked for: --from (default 1) and --seeds (default 40) of them. */
const seedList = () =>
  Array.from({ length: Number(flag('seeds', 40)) }, (_, i) => Number(flag('from', 1)) + i);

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
    const { tickBench } = await server.ssrLoadModule('/src/lab/stepBench.ts');
    const calls = 2000;
    const tick = tickBench();
    tick(200);
    const tickTimes = [];
    for (let i = 0; i < reps; i++) {
      const t = performance.now();
      tick(calls);
      tickTimes.push(((performance.now() - t) / calls) * 1000);
    }
    tickTimes.sort((a, b) => a - b);
    // The tactical paths, each timed on a workload that asserts it ran (src/lab/stepBench.ts).
    const bench = await server.ssrLoadModule('/src/lab/stepBench.ts');
    const workloads = {};
    for (const name of bench.WORKLOADS) {
      bench.runWorkload(name, 600);
      const ts = [];
      let result;
      for (let i = 0; i < reps; i++) {
        const t = performance.now();
        result = bench.runWorkload(name, 3000);
        ts.push(((performance.now() - t) / 3000) * 1000);
      }
      ts.sort((a, b) => a - b);
      const ran = { ...result };
      delete ran.checksum;
      workloads[name] = {
        usPerStepMedian: Number(ts[Math.floor(ts.length / 2)].toFixed(2)),
        ...ran,
      };
    }
    const pieces = {};
    for (const name of ['live', 'sitUp']) {
      const a = bench.allocateBench(name);
      const p = bench.paceBench(name);
      a(100);
      p(100);
      const time = (fn, n) => {
        const t = performance.now();
        fn(n);
        return ((performance.now() - t) / n) * 1000;
      };
      pieces[name] = {
        allocateUsPerCall: Number(time(a, 4000).toFixed(2)),
        paceUsPerCall: Number(time(p, 4000).toFixed(2)),
      };
    }
    console.log(JSON.stringify({ workloads, pieces }));
    console.log(
      JSON.stringify({
        usPerStepMedian: Number(median.toFixed(2)),
        usPerStepMin: Number(times[0].toFixed(2)),
        usPerStepAll: times.map((t) => Number(t.toFixed(2))),
        checksum,
        // the move's tick (one race read and one transition), and what it adds to each of the 60 steps
        usPerTickMin: Number(tickTimes[0].toFixed(2)),
        usPerTickMedian: Number(tickTimes[Math.floor(tickTimes.length / 2)].toFixed(2)),
        usPerStepFromTickMin: Number((tickTimes[0] / 60).toFixed(3)),
      }),
    );
  } else if (command === 'move') {
    const study = await server.ssrLoadModule('/src/lab/moveStudy.ts');
    const wantedWind = flag('wind');
    const wind = study.studyWinds().find((w) => w.name === wantedWind);
    if (!wind) throw new Error(`--wind must be one of calm, prevailing, strong, northerly`);
    const helpOff = rest.includes('--help-off');
    const willing = flag('willing', 'set');
    const share = flag('share') === undefined ? undefined : Number(flag('share'));
    for (const place of study.PLACE_NAMES) {
      for (const seed of seedList()) {
        console.log(JSON.stringify(study.rideMove(seed, place, wind, helpOff, willing, share)));
      }
    }
  } else if (command === 'block') {
    const study = await server.ssrLoadModule('/src/lab/moveStudy.ts');
    const worth = await server.ssrLoadModule('/src/lab/blockWorth.ts');
    const wind = study.studyWinds().find((w) => w.name === flag('wind'));
    if (!wind) throw new Error(`--wind must be one of calm, prevailing, strong, northerly`);
    for (const place of flag('places', 'flats,taper,pastKom').split(',')) {
      for (const seed of seedList()) {
        const row = worth.worthRow(seed, place, wind);
        console.log(JSON.stringify(row ?? { seed, place, wind: wind.name, none: true }));
      }
    }
  } else if (command === 'attack') {
    // Ruling 27: a legal in-place attack, the competent persona's own boosts. --from midBunch|secondWheel
    const study = await server.ssrLoadModule('/src/lab/moveStudy.ts');
    const real = await server.ssrLoadModule('/src/lab/realPlay.ts');
    const wind = study.studyWinds().find((w) => w.name === flag('wind'));
    if (!wind) throw new Error(`--wind must be one of calm, prevailing, strong, northerly`);
    const from = flag('from-where', 'midBunch');
    for (const place of flag('places', 'flats,taper,pastKom').split(',')) {
      for (const seed of seedList()) {
        console.log(JSON.stringify(real.attackRow(seed, place, from, wind)));
      }
    }
  } else if (command === 'ordinary') {
    const study = await server.ssrLoadModule('/src/lab/moveStudy.ts');
    const real = await server.ssrLoadModule('/src/lab/realPlay.ts');
    const wind = study.studyWinds().find((w) => w.name === flag('wind'));
    if (!wind) throw new Error(`--wind must be one of calm, prevailing, strong, northerly`);
    for (const seed of seedList()) {
      console.log(JSON.stringify(real.ordinaryRow(seed, flag('persona', 'competent'), wind)));
    }
  } else if (command === 'proof') {
    const study = await server.ssrLoadModule('/src/lab/moveStudy.ts');
    const proofs = await server.ssrLoadModule('/src/lab/b4Proofs.ts');
    const play = await server.ssrLoadModule('/src/lab/play.ts');
    const wind = study.studyWinds().find((w) => w.name === flag('wind'));
    if (!wind) throw new Error(`--wind must be one of calm, prevailing, strong, northerly`);
    const what = flag('what');
    if (flag('share') !== undefined) {
      const { GAME } = await server.ssrLoadModule('/src/game/config.ts');
      GAME.hesitate.share = Number(flag('share'));
    }
    for (const seed of seedList()) {
      if (what === 'chasecost') {
        console.log(JSON.stringify(proofs.chaseCost(seed, wind) ?? { seed, none: true }));
      } else if (what === 'strategy') {
        for (const strategy of ['competent', 'attacker', 'teleported'])
          for (const ally of [true, false])
            console.log(
              JSON.stringify({
                seed,
                wind: wind.name,
                strategy,
                ally,
                ...proofs.strategyRace(strategy, ally, seed, wind),
              }),
            );
      } else if (what === 'scan') {
        for (const persona of flag('personas').split(','))
          console.log(
            JSON.stringify({
              seed,
              wind: wind.name,
              persona,
              ...proofs.scanRace(persona, seed, wind),
            }),
          );
      } else if (what === 'finish') {
        for (const persona of flag('personas').split(',')) {
          const r = play.playRace({ seed, persona, course: 'winters', wind: wind.wind });
          console.log(
            JSON.stringify({
              seed,
              wind: wind.name,
              persona,
              time: r.totalTime,
              status: r.status,
              timedOut: r.timedOut,
            }),
          );
        }
      } else throw new Error('--what chasecost|strategy|scan|finish');
    }
  } else {
    throw new Error(
      'usage: b4-measure.mjs bench | move | block | attack | ordinary | proof --what <name> --wind <name>',
    );
  }
} finally {
  await server.close();
}
