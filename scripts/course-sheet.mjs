import { sheetRecovery } from '../src/courseBuilder/cache.ts';
// Course sheet, command line: `npm run course:sheet <course id> [--date MM-DD] [--offline] [--maps-only] [--through YYYY] [--strict] [--only-missing] [--seed <dir>] [--local-map <dir>]`.
// Reads courses-src/<id>/route.gpx and the race block of course.json, gathers conditions and
// landmarks from free public data, and writes courses-src/<id>/out/sheet.json and sheet.html.
// All the logic is in src/courseSheet (pure, tested). This file only does file and network IO.
// Every successful response is cached under courses-src/<id>/cache/sheet/, so --offline rebuilds from the
// cache alone and gives the same bytes. Only coordinates and dates are ever sent out.
import { recordGeneratedStage } from './course-manifest.mjs';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { createHash } from 'node:crypto';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => {
  const i = args.indexOf(name);
  return i < 0 ? undefined : args[i + 1];
};
const id = args.find(
  (a, i) =>
    !a.startsWith('--') &&
    !['--date', '--through', '--seed', '--local-map', '--local-built'].includes(args[i - 1] ?? ''),
);
if (!id || !/^[a-z0-9-]+$/.test(id)) {
  console.error(
    'usage: npm run course:sheet <course id> [--date MM-DD] [--offline] [--maps-only] [--through YYYY] [--strict] [--only-missing] [--seed <dir>] [--local-map <dir>]',
  );
  process.exit(2);
}
// --strict writes both outputs, then exits 3 if any of the six data layers is unavailable.
// Normal mode exits 0 for incomplete sheets. Optional photo references remain nonfatal.
// --only-missing requires an existing sheet with the same route and race settings. Complete
// layers and point data stay; missing layers reuse successful cached responses before fetching.
// Combine with --offline to retry from cache alone. Live fetching stops after two failures from any one service,
// rotating through existing map hosts with a five-second backoff. Cached responses remain usable.
const localDir = option('--local-map');
if (flag('--local-map') && (!localDir || localDir.startsWith('--')))
  throw new Error('--local-map requires a directory');
const builtDir = option('--local-built');
if (flag('--local-built') && (!builtDir || builtDir.startsWith('--')))
  throw new Error('--local-built requires a directory');
const offline = flag('--offline') || localDir !== undefined || builtDir !== undefined;
// Recovery mode: cached non-map layers only; no output replacement after a map failure.
const mapsOnly = flag('--maps-only');
// Largest response read from each service, in bytes (the Overpass answers are the big ones).
const MAX_BYTES = {
  weather: 2_000_000,
  mrlc: 4_000_000,
  overpass: 64_000_000,
  wikidata: 16_000_000,
  commons: 4_000_000,
};

const folder = resolve(root, 'courses-src', id);
const course = JSON.parse(readFileSync(resolve(folder, 'course.json'), 'utf8'));
const routePath = resolve(folder, course.route.file);
if (relative(root, routePath).startsWith('..')) throw new Error(`${routePath} is outside the repo`);
if (!routePath.endsWith('.gpx')) throw new Error('the course sheet reads a .gpx route');
const gpx = readFileSync(routePath, 'utf8');

const cacheDir = resolve(folder, 'cache', 'sheet');
const outDir = resolve(folder, 'out');
const sheetPath = resolve(outDir, 'sheet.json');
const previous = existsSync(sheetPath) ? JSON.parse(readFileSync(sheetPath, 'utf8')) : undefined;
const onlyMissing = sheetRecovery(args, previous !== undefined, builtDir !== undefined);

const server = await createServer({
  configFile: false,
  root,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
try {
  const { createFetcher, cacheKey } = await server.ssrLoadModule('/src/courseSheet/fetchCache.ts');
  const { buildSheet, raceFromCourse, sheetResult } = await server.ssrLoadModule(
    '/src/courseSheet/sheet.ts',
  );
  const { readCapped } = await server.ssrLoadModule('/src/courseSheet/readCapped.ts');
  const { renderSheetHtml } = await server.ssrLoadModule('/src/courseSheet/sheetHtml.ts');

  const { OVERPASS_MIRRORS, parseReduced, overpassBody } = await server.ssrLoadModule(
    '/src/courseSheet/overpass.ts',
  );

  let localResponses;
  if (localDir !== undefined) {
    const path = resolve(localDir, `${id}.osm`);
    if (!existsSync(path)) throw new Error(`local map: missing file ${path}`);
    const xml = readFileSync(path, 'utf8');
    if (!xml.trim()) throw new Error(`local map: empty file ${path}`);
    const { createExtractCourse } = await server.ssrLoadModule('/src/courseSheet/extract.ts');
    const { localMapResponses } = await server.ssrLoadModule('/src/courseSheet/localMap.ts');
    localResponses = localMapResponses(xml, createExtractCourse(id, gpx, course.route.track));
  }

  const pendingCache = new Map();
  const cache = {
    read: (key) => {
      if (pendingCache.has(key)) return pendingCache.get(key);
      const p = resolve(cacheDir, key);
      return existsSync(p) ? readFileSync(p, 'utf8') : undefined;
    },
    write: (key, text) => {
      if (mapsOnly) {
        pendingCache.set(key, text);
        return;
      }
      mkdirSync(cacheDir, { recursive: true });
      writeFileSync(resolve(cacheDir, key), text);
    },
  };

  const provenancePath = resolve(cacheDir, 'extract-sources.json');
  const extractSources = existsSync(provenancePath)
    ? JSON.parse(readFileSync(provenancePath, 'utf8'))
    : [];
  const writeCache = cache.write;
  cache.write = (key, text) => {
    writeCache(key, text);
    const index = extractSources.findIndex((source) => source.key === key);
    if (index >= 0) extractSources.splice(index, 1);
  };
  if (flag('--seed')) {
    const seedDir = option('--seed');
    if (!seedDir || seedDir.startsWith('--')) throw new Error('--seed requires a directory');
    const { createExtractCourse, seedLayers } = await server.ssrLoadModule(
      '/src/courseSheet/extract.ts',
    );
    const { readSeedFile } = await server.ssrLoadModule('/src/courseSheet/extractFiles.ts');
    const metaBytes = readSeedFile(resolve(seedDir, 'meta.json'), 65536);
    if (!metaBytes) throw new Error('Seed requires meta.json');
    const meta = JSON.parse(new globalThis.TextDecoder().decode(metaBytes));
    const added = seedLayers(
      createExtractCourse(id, gpx, course.route.track),
      (layer) => readSeedFile(resolve(seedDir, id, `${layer}.json`)),
      meta,
      cache,
    );
    extractSources.push(...added);
    mkdirSync(cacheDir, { recursive: true });
    writeFileSync(provenancePath, JSON.stringify(extractSources));
  }
  const fetcher = createFetcher({
    // A POST when there is a body (Overpass), otherwise a GET. Only the request itself is sent.
    fetchImpl: async (url, init) => {
      if (localDir !== undefined) throw new Error('local map: network disabled');
      if (mapsOnly && (init.service !== 'overpass' || !OVERPASS_MIRRORS.includes(url)))
        throw new Error('map-only recovery refuses this service or host');
      const res = await globalThis.fetch(url, {
        ...(mapsOnly ? { redirect: 'error' } : {}),
        method: init.body === undefined ? 'GET' : 'POST',
        headers:
          init.body === undefined
            ? init.headers
            : { ...init.headers, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: init.body,
        signal: globalThis.AbortSignal.timeout(init.timeoutMs),
      });
      if (!res.ok) await res.body?.cancel();
      return {
        ok: res.ok,
        status: res.status,
        // Refuse a response over the service's cap by header, and stop reading past it.
        bytes: () =>
          readCapped(
            res.body,
            MAX_BYTES[init.service] ?? 1_000_000,
            res.headers.get('content-length'),
          ),
      };
    },
    cache,
    sleep: (ms) => wait(ms),
    now: () => Date.now(),
    offline,
    userAgent: 'course-sheet/1.0 (offline course build script)',
    pauseMs: {
      weather: 1000,
      mrlc: 1000,
      overpass: mapsOnly ? 20_000 : 3000,
      wikidata: 2000,
      commons: 8000,
    },
    retries: mapsOnly ? 3 : 2,
    maxFailuresPerService: mapsOnly ? 3 : 2,
    backoffMs: mapsOnly ? 20_000 : 5000,
  });

  let mapFailed = false;
  const recoveryFetcher = {
    async request(spec) {
      if (localResponses) {
        const local = spec.service === 'overpass' ? localResponses.get(spec.identity) : undefined;
        if (local !== undefined) return local;
        return fetcher.request(spec);
      }
      if (spec.service !== 'overpass') {
        const hit = cache.read(cacheKey(spec.service, spec.identity ?? spec.url, spec.body ?? ''));
        if (hit !== undefined) return hit;
        throw new Error(`${spec.service}: map-only recovery; not cached`);
      }
      try {
        const text = await fetcher.request(spec);
        // Cached responses also have to parse before this layer may replace the sheet.
        parseReduced(text);
        return text;
      } catch (error) {
        mapFailed = true;
        throw error;
      }
    },
  };

  const race = raceFromCourse(course, option('--date'));
  // Ten years ending last year; a rebuild from the cache keeps the years the sheet was made with.
  const years = previous?.weather?.years;
  const previousYear = previous?.throughYear ?? years?.[years.length - 1];
  const throughYear = Number(
    option('--through') ??
      ((offline || onlyMissing) && previousYear !== undefined
        ? previousYear
        : new Date().getFullYear() - 1),
  );
  const localKeys = new Set(
    [...(localResponses?.keys() ?? [])].map((query) =>
      cacheKey('overpass', query, overpassBody(query)),
    ),
  );
  let localBuilt;
  let localBuiltSource;
  if (builtDir !== undefined) {
    const { readSeedFile } = await server.ssrLoadModule('/src/courseSheet/extractFiles.ts');
    const bytes = readSeedFile(resolve(builtDir, `${id}.osm`), 256_000_000);
    if (!bytes) throw new Error(`local built: missing file ${id}.osm`);
    localBuilt = new globalThis.TextDecoder().decode(bytes);
    localBuiltSource = `${id}.osm; SHA-256 ${createHash('sha256').update(bytes).digest('hex')}`;
  }
  const sheet = await buildSheet({
    localBuilt,
    localBuiltSource,
    courseId: id,
    displayName: course.event?.name,
    gpx,
    track: course.route.track,
    race,
    throughYear,
    fetcher: mapsOnly || localResponses ? recoveryFetcher : fetcher,
    previous,
    onlyMissing,
    extractSources: localResponses
      ? extractSources.filter((source) => !localKeys.has(source.key))
      : extractSources,
  });

  const mapUnavailable = ['water', 'sea', 'roads'].some(
    (name) => sheet[name] && 'unavailable' in sheet[name],
  );
  if (mapsOnly && (mapFailed || mapUnavailable)) {
    for (const line of sheetResult(sheet, true).lines) console.log(line);
    console.log('Map recovery failed; existing sheet outputs left unchanged.');
    process.exitCode = 3;
  } else {
    for (const [key, text] of pendingCache) {
      mkdirSync(cacheDir, { recursive: true });
      writeFileSync(resolve(cacheDir, key), text);
    }
    if (existsSync(provenancePath)) writeFileSync(provenancePath, JSON.stringify(extractSources));
    mkdirSync(outDir, { recursive: true });
    writeFileSync(sheetPath, `${JSON.stringify(sheet, null, 1)}\n`);
    writeFileSync(resolve(outDir, 'sheet.html'), renderSheetHtml(sheet));
    const size = existsSync(cacheDir) ? readdirSync(cacheDir).length : 0;
    console.log(`wrote ${relative(root, sheetPath)} and sheet.html (${size} cached responses)`);
    const result = sheetResult(sheet, flag('--strict'));
    for (const line of result.lines) console.log(line);
    process.exitCode = result.exitCode;
    if (!onlyMissing && sheetResult(sheet, true).exitCode === 0 && localDir)
      await recordGeneratedStage(id, 'sheet', { '@map': localDir, '@built': builtDir });
  }
} finally {
  await server.close();
}
