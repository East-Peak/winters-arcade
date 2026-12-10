// Browser-free measurements: node scripts/mega-pack.mjs [--smoke]. No build or balance sweep.
import { createServer } from 'vite';
import { performance } from 'node:perf_hooks';
const server = await createServer({
  configFile: false,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
try {
  const { fieldStepBench } = await server.ssrLoadModule('/src/lab/stepBench.ts');
  for (const size of [12, 20, 30, 40]) {
    for (const kind of ['straight', 'dense-corner']) {
      const bench = fieldStepBench(size, kind);
      for (let i = 0; i < 300; i++) bench.step();
      for (let run = 1; run <= 3; run++) {
        const times = [];
        let checksum = 0;
        for (let i = 0; i < 1000; i++) {
          const started = performance.now();
          checksum += bench.step();
          times.push(performance.now() - started);
        }
        times.sort((a, b) => a - b);
        console.log(
          JSON.stringify({ size, kind, run, medianMs: times[500], p95Ms: times[949], checksum }),
        );
      }
    }
  }
  if (process.argv.includes('--smoke')) {
    const { smokeMegaPack } = await server.ssrLoadModule('/src/lab/megaPack.ts');
    for (const size of [30, 40]) {
      const wins = {};
      for (let seed = 1; seed <= 20; seed++) {
        const result = smokeMegaPack(size, seed);
        wins[result.winner] = (wins[result.winner] ?? 0) + 1;
        console.log(JSON.stringify({ smoke: result }));
      }
      console.log(JSON.stringify({ size, wins }));
    }
  }
  const { createRider } = await server.ssrLoadModule('/src/render/actors.ts');
  const { mergeStatic } = await server.ssrLoadModule('/src/render/mergeStatic.ts');
  const { farParts } = await server.ssrLoadModule('/src/render/riderFar.ts');
  const { kitsFor } = await server.ssrLoadModule('/src/render/kits.ts');
  const { fieldPlan } = await server.ssrLoadModule('/src/game/field.ts');
  const tris = (g) => (g.index?.count ?? g.attributes.position.count) / 3;
  for (const size of [30, 40]) {
    const actors = kitsFor(fieldPlan(size, { megaPack: true })).map((kit, i) => {
      const actor = createRider(kit, i === 0, 'round', 0.5);
      mergeStatic(actor.root);
      return actor;
    });
    let maxNearTriangles = 0;
    let maxNearCalls = 0;
    let maxFarTriangles = 0;
    for (const actor of actors) {
      let triangles = 0;
      let calls = 0;
      actor.root.traverse((o) => {
        if (!o.isMesh || o === actor.shadow) return;
        triangles += tris(o.geometry);
        calls += Array.isArray(o.material) ? o.geometry.groups.length : 1;
      });
      maxNearTriangles = Math.max(maxNearTriangles, triangles);
      maxNearCalls = Math.max(maxNearCalls, calls);
      maxFarTriangles = Math.max(
        maxFarTriangles,
        farParts(actor).reduce((sum, p) => sum + tris(p.geometry), 0),
      );
    }
    // Conservative: six full actors, even hidden near effects counted; two batched shadow triangles each.
    // Far riders also retain their wake meshes: count these separately, all visible, as an upper bound.
    let farEffectsTriangles = 0;
    let farEffectsCalls = 0;
    actors[0].root.traverse((o) => {
      if (!o.isMesh || o === actors[0].shadow) return;
      let p = o;
      while (p && p !== actors[0].lean) p = p.parent;
      if (p) return;
      farEffectsTriangles += tris(o.geometry);
      farEffectsCalls += Array.isArray(o.material) ? o.geometry.groups.length : 1;
    });
    console.log(
      JSON.stringify({
        geometry: size,
        maxNearTriangles,
        maxNearCalls,
        maxFarTriangles,
        farEffectsTriangles,
        farEffectsCalls,
        riderTrianglesUpper:
          6 * maxNearTriangles + (size - 6) * (maxFarTriangles + farEffectsTriangles) + size * 2,
        riderCallsUpper: 6 * maxNearCalls + (size - 6) * farEffectsCalls + 2,
        note: 'CPU geometry upper bound for riders only; scenery and WebGL frame timing not measured',
      }),
    );
  }
} finally {
  await server.close();
}
