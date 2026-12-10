// Read-only gate: all shipped tracks plus every compiled folder, not just the release list.
// No browser or build. --json preserves every measured issue for a course-by-course audit.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const server = await createServer({
  configFile: false,
  root,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
try {
  const { geometryQuality } = await server.ssrLoadModule('/src/courseDraft/quality.ts');
  const { buildCompiledCourse } = await server.ssrLoadModule('/src/track/courses/compiled.ts');
  const { loadTrack } = await server.ssrLoadModule('/src/track/courses/index.ts');
  const shipped = ['slice', 'winters', 'berkeley', 'pescadero'];
  const folder = resolve(root, 'courses-src');
  const compiled = readdirSync(folder).filter(
    (id) =>
      !shipped.includes(id) &&
      ['game', 'road'].every((file) => existsSync(resolve(folder, id, 'out', `${file}.json`))),
  );
  const read = (id, file) =>
    JSON.parse(readFileSync(resolve(folder, id, 'out', `${file}.json`), 'utf8'));
  const results = [...shipped, ...compiled].map((id) => {
    if (shipped.includes(id)) return { id, ...geometryQuality(loadTrack(id)) };
    const game = read(id, 'game');
    const c = buildCompiledCourse(id, game, read(id, 'road'));
    return { id, ...geometryQuality(c.build(c.course.laps), game.geometry) };
  });
  if (process.argv.includes('--json')) console.log(JSON.stringify(results, null, 2));
  else {
    for (const r of results) {
      console.log(
        `${r.id}: ${r.issues.length ? 'FAIL' : 'PASS'}; max curvature ${r.maxCurvature.toFixed(4)}/m; max heading rate ${r.maxHeadingRate.toFixed(2)} deg/m; min 1m step ${r.minStep.toFixed(3)}m`,
      );
      for (const issue of r.issues)
        console.log(
          `  ${issue.kind} at s=${issue.s.toFixed(3)}m${issue.d === undefined ? '' : ` d=${issue.d}m`}: ${issue.value.toFixed(4)}`,
        );
    }
    console.log(`${results.filter((r) => r.issues.length).length}/${results.length} courses fail`);
  }
  process.exitCode = results.some((r) => r.issues.length) ? 1 : 0;
} finally {
  await server.close();
}
