import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, resolve, basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { courseReader, courseStages, root } from '../course-manifest.mjs';
import { staleStages, sha256 } from '../../src/coursePipeline/manifest.ts';
import { parseGpx } from '../../src/courseDraft/gpx.ts';
import { aerialPaths, scratch, briefText, importEvidence } from '../../src/courseBuilder/work.ts';
import { verifiedAerialRead } from '../../src/courseBuilder/cache.ts';
import { createRegistry } from '../../src/courseBuilder/registry.ts';
import { loadModules } from './viteLoad.mjs';
export const json = (p) => JSON.parse(readFileSync(p, 'utf8'));
const save = (p, value) => {
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, JSON.stringify(value, null, 2) + '\n');
};
export function courseIds() {
  return readdirSync(resolve(root, 'courses-src'))
    .sort()
    .filter((id) => existsSync(resolve(root, `courses-src/${id}/out/game.json`)));
}
export function buildContext(id, paths) {
  const dir = `courses-src/${id}`,
    course = json(resolve(root, dir, 'course.json'));
  const route = `${dir}/${course.route.file}`;
  if (!resolve(root, route).startsWith(resolve(root, dir) + '/'))
    throw Error('route outside course directory');
  const external = {
    '@map': existsSync(`${paths.cache}/map/${id}.osm`)
      ? `${paths.cache}/map`
      : `${scratch}/local-maps`,
    '@built': existsSync(`${paths.cache}/built/${id}.osm`)
      ? `${paths.cache}/built`
      : `${scratch}/local-built`,
    '@lap': resolve(process.env.HOME, '.openclaw/workspace/docs/specs'),
  };
  const baseRead = courseReader(external),
    legacy = courseStages(id, baseRead);
  const aerial = aerialPaths(id, undefined, paths.work);
  const inventory = () => {
    const names = [];
    for (const folder of [aerial.legacy, aerial.cache])
      if (existsSync(folder))
        for (const name of readdirSync(folder).sort())
          if (/\.tif$|\.body$|\.receipt\.json$/.test(name))
            names.push([name, resolve(folder, name)]);
    if (!names.length) return undefined;
    return [...names]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, path]) => ({ name, path, sha256: sha256(readFileSync(path)) }));
  };
  // Cache hashes once per invocation; producers are serial and never fetch.
  const cachedInventory = inventory();
  const read = (p) => {
    if (p === '@sheet-cache') {
      const cache = existsSync(`${paths.cache}/sheet`)
        ? `${paths.cache}/sheet`
        : resolve(root, dir, 'cache/sheet');
      return JSON.stringify(
        existsSync(cache)
          ? readdirSync(cache)
              .sort()
              .map((name) => [name, sha256(readFileSync(resolve(cache, name)))])
          : [],
      );
    }
    if (p === '@aerial-inventory')
      return cachedInventory ? JSON.stringify(cachedInventory) : undefined;
    if (p === '@route-request') {
      const file = resolve(root, dir, 'route-request.json');
      return existsSync(file) ? readFileSync(file) : 'none';
    }
    if (p === '@alignment-evidence') {
      const file = resolve(root, dir, 'out/aerial-read-width.json');
      return existsSync(file) ? readFileSync(file) : undefined;
    }
    if (p === '@land-evidence') {
      const file = resolve(external['@map'], `${id}.osm`);
      return existsSync(file) ? sha256(readFileSync(file)) : undefined;
    }
    if (p === '@lap-input')
      return id === 'cats-hill-classic'
        ? baseRead('@lap/cats-hill-lap-reference-2026-12-10.md')
        : undefined;
    if (p.startsWith('@work/')) {
      const full = resolve(paths.work, p.slice(6));
      return existsSync(full) ? readFileSync(full) : undefined;
    }
    return baseRead(p);
  };
  let candidate;
  const prepare = () => {
    if (candidate) return candidate;
    mkdirSync(`${paths.work}/candidate`, { recursive: true });
    const next = mkdtempSync(`${paths.work}/candidate/run-`);
    // Existing producers derive their root from their script location. A private copy
    // preserves that behavior, keeps writes outside the repository and retains failed runs.
    cpSync(resolve(root, 'scripts'), `${next}/scripts`, { recursive: true });
    cpSync(resolve(root, 'courses-src'), `${next}/courses-src`, {
      recursive: true,
      filter: (source) => basename(source) !== 'cache',
    });
    for (const kind of ['sheet', 'route']) {
      const source = resolve(root, dir, 'cache', kind),
        target = `${paths.cache}/${kind}`;
      if (!existsSync(target) && existsSync(source)) importEvidence(source, target);
      mkdirSync(target, { recursive: true });
      mkdirSync(`${next}/${dir}/cache`, { recursive: true });
      symlinkSync(target, `${next}/${dir}/cache/${kind}`, 'dir');
    }
    symlinkSync(resolve(root, 'src'), `${next}/src`, 'dir');
    symlinkSync(resolve(root, 'node_modules'), `${next}/node_modules`, 'dir');
    for (const file of ['package.json', 'package-lock.json'])
      cpSync(resolve(root, file), `${next}/${file}`);
    for (const [alias, kind] of [
      ['@map', 'map'],
      ['@built', 'built'],
    ]) {
      const source = resolve(external[alias], `${id}.osm`);
      if (existsSync(source)) {
        mkdirSync(`${paths.cache}/${kind}`, { recursive: true });
        importEvidence(source, `${paths.cache}/${kind}/${id}.osm`);
      }
    }
    candidate = next;
    return candidate;
  };
  const command = (script, args = []) => {
    const cwd = prepare();
    const result = spawnSync(process.execPath, [`${cwd}/scripts/${script}`, ...args], {
      cwd,
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
      env: { ...process.env, COURSE_BUILD_WORK: paths.work, COURSE_SELECTED_ID: id },
    });
    mkdirSync(`${paths.work}/logs`, { recursive: true });
    writeFileSync(
      `${paths.work}/logs/${basename(cwd)}-${script}.log`,
      result.stdout + result.stderr,
    );
    if (result.error || result.status !== 0)
      throw Error(
        `${script}: ${result.error ?? result.stderr.slice(-1200)} (logs: ${paths.work}/logs)`,
      );
  };
  const compare = (stage) => {
    const changed = registry
      .find((s) => s.id === stage)
      .outputs.filter((p) => !p.startsWith('@work/'))
      .filter((p) => {
        const generated = resolve(candidate, p);
        return (
          !existsSync(generated) ||
          !existsSync(resolve(root, p)) ||
          sha256(readFileSync(generated)) !== sha256(readFileSync(resolve(root, p)))
        );
      });
    return changed.length
      ? `Candidate differs; owner review required: ${changed.join(', ')}. Candidate: ${candidate}. Repository untouched.`
      : undefined;
  };
  const run = async (stage) => {
    if (stage === 'route' && existsSync(resolve(root, dir, 'route-request.json'))) {
      const { modules, close } = await loadModules(['/src/courseBuilder/routeRequest.ts']);
      try {
        const built = modules[0].buildRequestedRoute(
          json(resolve(root, dir, 'route-request.json')),
          readFileSync(resolve(external['@map'], `${id}.osm`), 'utf8'),
        );
        save(`${paths.work}/route.json`, {
          id,
          requestSha256: sha256(read('@route-request')),
          source: built.request.source,
          lengthM: built.lengthM,
          points: built.points,
          junctions: built.junctions.map((j) => ({
            nodeId: j.nodeId,
            road: j.selected.road,
            wayId: j.selected.wayId,
            choices: j.choices.length,
          })),
          status: built.status,
        });
      } catch (error) {
        return `Route request refused: ${error instanceof Error ? error.message : error}`;
      } finally {
        await close();
      }
    } else if (stage === 'elevation-smooth') {
      const { modules, close } = await loadModules(['/src/courseBuilder/quality.ts']);
      try {
        const input = json(`${paths.work}/elevation-input.json`);
        const routeJson = json(`${paths.work}/route.json`);
        if (input.routeSha256 !== sha256(read('@work/route.json')))
          return 'elevation-input.json routeSha256 does not match the current route.json';
        if (!Array.isArray(routeJson.points) || routeJson.points.length !== input.samples?.length)
          return 'Samples must cover every generated route vertex (requires a request-built route)';
        const result = modules[0].smoothElevation(input.samples, input.mappedGrade);
        save(`${paths.work}/elevation-report.json`, result);
        if (!result.eligible) return result.reason;
      } finally {
        await close();
      }
    } else if (stage === 'geometry-lint') {
      const done = spawnSync(
        process.execPath,
        [resolve(root, 'scripts/course-lint.mjs'), id, '--json', '--map-dir', external['@map']],
        { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
      );
      if (done.status !== 0) return `course-lint failed: ${done.stderr.slice(-600)}`;
      const [row] = JSON.parse(done.stdout);
      save(`${paths.work}/geometry-lint.json`, row);
      if (!row.promotable)
        return `Not promotable: ${row.findings.length} finding(s), missing evidence: ${row.missing.join('; ') || 'none'}. See ${paths.work}/geometry-lint.json`;
    } else if (stage === 'route') {
      const tracks = parseGpx(read(route).toString());
      const track = tracks.find((t) => t.name === course.route.track);
      if (!track || track.points.length < 2) throw Error('missing named route track');
      save(`${paths.work}/route.json`, {
        id,
        sha256: sha256(read(route)),
        frameSha256: sha256(JSON.stringify([course.route, course.start, course.units])),
        direction: course.route.direction,
        startAnchor: course.start.name,
        points: track.points.length,
        status: 'source-pinned-not-owner-approved',
      });
    } else if (stage === 'geometry') {
      command('course-draft.mjs', [id]);
      return compare(stage);
    } else if (stage === 'map-character') {
      const map = external['@map'],
        built = external['@built'];
      command('course-sheet.mjs', [
        id,
        '--offline',
        '--full',
        '--strict',
        '--local-map',
        map,
        '--local-built',
        built,
      ]);
      command('courses-character.mjs', ['--course', id, '--local-built', built]);
      command('courses-looks.mjs');
      if (legacy.some((s) => s.id === 'frontage')) command('courses-frontage.mjs', [built, map]);
      // A successful partial sheet is not evidence of a full upstream regeneration.
      const producer = await import(pathToFileURL(`${candidate}/scripts/course-manifest.mjs`).href);
      const candidateRead = producer.courseReader(external);
      const stale = staleStages(
        json(`${candidate}/${dir}/manifest.json`),
        producer.courseStages(id, candidateRead),
        candidateRead,
      ).filter((s) => ['sheet', 'look', 'frontage'].includes(s.id));
      if (stale.length)
        return `Final producer receipts stale: ${stale.map((s) => `${s.id}: ${s.reasons.join('; ')}`).join(' | ')}`;
      return compare(stage);
    } else if (stage === 'aerial-fetch') {
      const source = json(resolve(root, dir, 'aerial-source.json'));
      const responses = new Set();
      for (const name of new Set(
        cachedInventory?.map((e) => e.name).filter((n) => /^[a-f0-9]{64}\.body$/.test(n)),
      ))
        responses.add(sha256(verifiedAerialRead(aerial.cache, aerial.legacy, name)));
      for (const hash of [
        source.serviceMetadataSha256,
        source.catalogSha256,
        ...source.tiles.map((t) => t.sha256),
      ])
        if (!responses.has(hash))
          return `Supply response bytes and matching successful receipts for SHA-256 ${hash} in ${aerial.cache}`;
      for (const tile of source.tiles) {
        const name = basename(tile.cacheFile);
        const entry = cachedInventory?.find((e) => e.name === name && e.sha256 === tile.sha256);
        if (!entry || entry.sha256 !== tile.sha256)
          return `Supply matching cached tile ${name} (${tile.sha256}) in ${aerial.cache}`;
      }
      save(`${paths.work}/aerial-cache.json`, { course: id, files: cachedInventory });
    } else if (stage === 'aerial-width') {
      command('courses-aerial.mjs', [id, '--offline']);
      return compare(stage);
    } else if (stage === 'dressing') {
      if (id !== 'cats-hill-classic')
        return `No declarative dressing producer for ${id}; author a DressingSource from sanitized lap observations.`;
      command('courses-dressing.mjs', ['--lap-dir', external['@lap']]);
      return compare(stage);
    } else if (stage === 'manifest-stale') {
      save(
        `${paths.work}/upstream-status.json`,
        staleStages(json(resolve(root, dir, 'manifest.json')), legacy, baseRead),
      );
    } else
      return `No automatic adapter for ${stage}; ${registry.find((s) => s.id === stage).requirement}`;
  };
  const sourcePath = resolve(root, dir, 'aerial-source.json');
  const aerialOutputs = existsSync(sourcePath)
    ? json(sourcePath).tiles.map((t) => `@work/cache/aerial/overlay-${t.id}.png`)
    : [];
  const registry = createRegistry(id, route, legacy, { run, aerialOutputs });
  const coverage = (stage) => {
    const path = resolve(
      root,
      dir,
      'out',
      stage === 'aerial-read' ? 'aerial-read-width.json' : 'aerial-width.json',
    );
    if ((stage === 'aerial-width' || stage === 'aerial-read') && existsSync(path)) {
      const summary = json(path).summary;
      return summary.coverage
        ? `M/I/U ${Object.values(summary.coverage)
            .map((n) => n.toFixed(1))
            .join('/')}% (review)`
        : `${Math.round(summary.measuredShare * 100)}% candidates (review)`;
    }
    if (stage === 'reference-lap')
      return id === 'cats-hill-classic' ? 'existing narrative; unattested intake' : 'no lap';
    if (stage === 'map-character') {
      const sheet = json(resolve(root, dir, 'out/sheet.json'));
      return sheet.character?.summary ?? 'character absent';
    }
    return undefined;
  };
  return {
    registry,
    read,
    coverage,
    saved: existsSync(paths.manifest) ? json(paths.manifest) : undefined,
    save: (value) => save(paths.manifest, value),
    writeBrief: (s, reason) => {
      mkdirSync(paths.briefs, { recursive: true });
      const full = (p) => {
        if (p === '@sheet-cache') return `${paths.cache}/sheet`;
        if (p === '@aerial-inventory')
          return `${aerial.cache} (legacy: ${aerial.legacy}; dated request receipts and TIFFs)`;
        if (p === '@lap-input')
          return id === 'cats-hill-classic'
            ? `${external['@lap']}/cats-hill-lap-reference-2026-12-10.md`
            : `${paths.work}/lap/recording (owner-supplied video; intake deferred)`;
        if (p.startsWith('@code/')) return resolve(root, p.slice(6));
        const alias = Object.keys(external).find((a) => p.startsWith(`${a}/`));
        return alias ? resolve(external[alias], p.slice(alias.length + 1)) : p;
      };
      writeFileSync(
        `${paths.briefs}/${s.id}.md`,
        briefText(id, { ...s, inputs: s.inputs.map(full) }, root, paths.work, reason),
      );
    },
  };
}
