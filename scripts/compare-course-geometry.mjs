// Read-only comparison with a git revision, including the actual sampled centerlines.
// Usage: node scripts/compare-course-geometry.mjs [base revision, default HEAD]
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const revision = execFileSync(
  'git',
  ['rev-parse', '--verify', `${process.argv[2] ?? 'HEAD'}^{commit}`],
  { cwd: root, encoding: 'utf8' },
).trim();
const server = await createServer({
  configFile: false,
  root,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
try {
  const { sampleGeometry } = await server.ssrLoadModule('/src/courseDraft/geometry.ts');
  const { buildCompiledCourse } = await server.ssrLoadModule('/src/track/courses/compiled.ts');
  const { centerlineDeviation } = await server.ssrLoadModule('/src/courseDraft/deviation.ts');
  const { geometryQuality } = await server.ssrLoadModule('/src/courseDraft/quality.ts');
  const analytic = (geometry) => {
    const points = [];
    let error = 0;
    for (const piece of geometry.pieces) {
      const steps = Math.max(1, Math.ceil(piece.length / 0.1));
      const k = piece.curvature,
        h = piece.heading;
      if (k) error = Math.max(error, (1 - Math.cos((k * piece.length) / steps / 2)) / Math.abs(k));
      for (let i = 0; i <= steps; i++) {
        const d = (piece.length * i) / steps,
          heading = h + k * d;
        points.push({
          x: piece.x + (k ? (Math.cos(h) - Math.cos(heading)) / k : Math.sin(h) * d),
          z: piece.z - (k ? (Math.sin(heading) - Math.sin(h)) / k : Math.cos(h) * d),
        });
      }
    }
    return { points, error };
  };
  const results = [];
  for (const id of readdirSync(resolve(root, 'courses-src'))) {
    const path = `courses-src/${id}/out/game.json`;
    if (!existsSync(resolve(root, path))) continue;
    const game = JSON.parse(readFileSync(resolve(root, path), 'utf8'));
    if (!game.geometry) continue;
    const old = JSON.parse(
      execFileSync('git', ['show', `${revision}:${path}`], { cwd: root, encoding: 'utf8' }),
    );
    const road = JSON.parse(readFileSync(resolve(root, `courses-src/${id}/out/road.json`), 'utf8'));
    const compiled = buildCompiledCourse(id, game, road);
    const after = compiled.build(compiled.course.laps);
    const oldStep = old.geometry.length / Math.ceil(old.geometry.length / 5);
    const before = {
      ...after,
      length: old.geometry.length,
      step: oldStep,
      samples: sampleGeometry(old.geometry, road.points, oldStep),
    };
    const oldAnalytic = analytic(old.geometry),
      newAnalytic = analytic(game.geometry);
    const analyticShift = centerlineDeviation(oldAnalytic.points, newAnalytic.points);
    results.push({
      id,
      beforeLengthM: before.length,
      afterLengthM: after.length,
      changeM: after.length - before.length,
      changePercent: (after.length / before.length - 1) * 100,
      lateralShiftM: centerlineDeviation(before.samples, after.samples),
      analyticShiftM: {
        measured: analyticShift.measured,
        upperBound: analyticShift.upperBound + oldAnalytic.error + newAnalytic.error,
      },
      beforeDefects: [
        ...new Set(geometryQuality(before, old.geometry).issues.map((i) => i.kind)),
      ].sort(),
      afterDefects: [
        ...new Set(geometryQuality(after, game.geometry).issues.map((i) => i.kind)),
      ].sort(),
    });
  }
  console.log(JSON.stringify({ revision, resolutionM: 0.1, results }, null, 2));
} finally {
  await server.close();
}
