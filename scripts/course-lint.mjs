// Read-only geometry lint over compiled courses: node scripts/course-lint.mjs [id ...] [--map-dir dir] [--json]
// Writes nothing. A course with findings or missing evidence is not promotable to the menu.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root } from './course-manifest.mjs';
import { courseIds, json } from './lib/courseBuilder.mjs';
import { loadModules } from './lib/viteLoad.mjs';
import { scratch } from '../src/courseBuilder/work.ts';

const {
  modules: [{ parseGpx }, { lintGeometry, piecesFromLine }],
  close,
} = await loadModules(['/src/courseDraft/gpx.ts', '/src/courseBuilder/quality.ts']);

const args = process.argv.slice(2);
const asJson = args.includes('--json');
const at = args.indexOf('--map-dir');
const mapDir = at >= 0 ? resolve(args[at + 1]) : `${scratch}/local-maps`;
const wanted = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--map-dir');
const ids = wanted.length ? wanted : courseIds();
const rows = [];
for (const id of ids) {
  const dir = resolve(root, 'courses-src', id);
  const course = json(`${dir}/course.json`);
  const game = json(`${dir}/out/game.json`);
  const track = parseGpx(readFileSync(resolve(dir, course.route.file), 'utf8')).find(
    (t) => t.name === course.route.track,
  );
  const readPath = `${dir}/out/aerial-read-width.json`;
  const mapPath = `${mapDir}/${id}.osm`;
  const result = lintGeometry({
    pieces: game.geometry?.pieces ?? piecesFromLine(track.points),
    closed: game.geometry?.closed ?? game.shape === 'loop',
    points: track?.points ?? [],
    landXml: existsSync(mapPath) ? readFileSync(mapPath, 'utf8') : undefined,
    seam:
      game.corners && game.sectors ? { corners: game.corners, sectors: game.sectors } : undefined,
    alignmentFindings: existsSync(readPath) ? (json(readPath).alignmentFindings ?? []) : undefined,
  });
  const count = (kind) => result.findings.filter((f) => f.kind === kind).length;
  rows.push({
    id,
    opposing: count('opposing-turns'),
    corridor: count('non-road-corridor'),
    holds: count('alignment-hold'),
    seam: count('seam-offset'),
    missing: result.missing,
    promotable: result.promotable,
    findings: result.findings,
  });
}
if (asJson) console.log(JSON.stringify(rows, null, 2));
else {
  console.log('Course'.padEnd(38) + 'Opposing  Corridor  Holds  Seam  Missing evidence');
  for (const r of rows)
    console.log(
      `${r.id.padEnd(38)}${String(r.opposing).padEnd(10)}${String(r.corridor).padEnd(10)}${String(r.holds).padEnd(7)}${String(r.seam).padEnd(6)}${r.missing.join('; ') || '-'}`,
    );
  console.log(`\nPromotable: ${rows.filter((r) => r.promotable).length} of ${rows.length}`);
}
await close();
