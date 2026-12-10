/* global fetch, URLSearchParams, TextDecoder */
// Offline evidence producer: no game/compiler activation and no repository image files.
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { setTimeout } from 'node:timers/promises';
import { format } from 'prettier';
import { parseGpx } from '../src/courseDraft/gpx.ts';
import { makeRoute, resampleRoute, pointAt } from '../src/courseSheet/geo.ts';
import { cachedRequest, serviceUrl, hash } from '../src/aerialWidth/fetch.ts';
import { project, tilesFor, pixelPosition, nativeResolution } from '../src/aerialWidth/geo.ts';
import { measure, intervals, median } from '../src/aerialWidth/measure.ts';
import { resolveLayers, findFeatures, qualify } from '../src/aerialWidth/layers.ts';
import { verifiedAerialRead, matchingTile } from '../src/courseBuilder/cache.ts';
import { aerialPaths } from '../src/courseBuilder/work.ts';
import { recordGeneratedStage } from './course-manifest.mjs';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const python = aerialPaths('').python;
const json = (p) => JSON.parse(readFileSync(p, 'utf8'));
const save = async (p, v) =>
  writeFileSync(p, await format(JSON.stringify(v), { parser: 'json', printWidth: 100 }));
const round = (x) => (x === null ? null : Math.round(x * 100) / 100);
let cacheDir, legacyDir;
const get = cachedRequest({
  read: (key) => verifiedAerialRead(cacheDir, legacyDir, key),
  write: (key, b) => writeFileSync(`${cacheDir}/${key}`, b),
  network: process.argv.includes('--offline')
    ? async () => {
        throw new Error('offline cache miss');
      }
    : fetch,
  now: Date.now,
  sleep: setTimeout,
});
const request = (path, params) => get(serviceUrl + path + '?' + new URLSearchParams(params));
function imageTool(mode, path) {
  const r = spawnSync(python, [resolve(root, 'scripts/aerial-image.py'), mode, path], {
    encoding: 'utf8',
  });
  if (r.status !== 0) throw new Error(r.stderr || `image library failed ${r.status}`);
  return r.stdout.trim() ? JSON.parse(r.stdout) : null;
}
const names = readdirSync(resolve(root, 'courses-src'))
  .filter((id) => {
    const p = resolve(root, `courses-src/${id}/course.json`);
    return existsSync(p) && json(p).kind === 'criterium';
  })
  .sort((a, b) =>
    a === 'cats-hill-classic' ? -1 : b === 'cats-hill-classic' ? 1 : a.localeCompare(b),
  );
const selected = process.argv.slice(2).filter((arg) => arg !== '--offline');
if (selected.some((id) => !names.includes(id))) throw new Error('unknown criterium');
const ids = selected.length ? selected : names;
for (const id of ids) {
  const paths = aerialPaths(id);
  cacheDir = paths.cache;
  legacyDir = paths.legacy;
  mkdirSync(cacheDir, { recursive: true });
  const dir = resolve(root, 'courses-src', id),
    course = json(`${dir}/course.json`);
  const routeBytes = readFileSync(`${dir}/${course.route.file}`);
  const track = parseGpx(routeBytes.toString()).find((t) => t.name === course.route.track);
  if (!track || track.points.length < 2) throw new Error(`${id}: no route`);
  const route = makeRoute(track.points),
    positions = resampleRoute(route, 5).filter((p) => p.s < route.length);
  const routeIdentity = {
    id,
    sha256: hash(routeBytes),
    frameSha256: hash(JSON.stringify([course.route, course.start, course.units])),
    direction: 'forward',
    startAnchor: course.start.name,
    lengthM: route.length,
  };
  const serviceBytes = await request('', { f: 'json' }),
    service = JSON.parse(new TextDecoder().decode(serviceBytes));
  if (service.bandCount !== 4) throw new Error('service lost four-band data');
  const ll = track.points,
    xs = ll.map((p) => p.lon),
    ys = ll.map((p) => p.lat);
  const bbox = [
    Math.min(...xs) - 0.001,
    Math.min(...ys) - 0.001,
    Math.max(...xs) + 0.001,
    Math.max(...ys) + 0.001,
  ];
  const catalogBytes = await request('/query', {
    f: 'json',
    geometry: bbox.join(','),
    geometryType: 'esriGeometryEnvelope',
    inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects',
    outFields:
      'OBJECTID,Name,Year,acquisition_date,resolution_value,resolution_units,band_count,datum,projection_name',
    returnGeometry: 'false',
    where: 'Category=1',
  });
  const catalog = JSON.parse(new TextDecoder().decode(catalogBytes));
  if (catalog.error || catalog.exceededTransferLimit) throw new Error('incomplete imagery catalog');
  const records = catalog.features
    .map((f) => f.attributes)
    .filter((r) => r.band_count === 4 && r.acquisition_date && r.resolution_value);
  if (!records.length) throw new Error('no dated four-band imagery');
  // Pin all intersecting primary rasters in newest-first order; record each date.
  records.sort((a, b) => b.acquisition_date - a.acquisition_date || a.OBJECTID - b.OBJECTID);
  const nativeM = nativeResolution(records);
  const tiles = tilesFor(resampleRoute(route, 20), nativeM);
  const rasters = [];
  for (const tile of tiles) {
    const bytes = await request('/exportImage', {
      f: 'image',
      bbox: tile.bbox.join(','),
      bboxSR: '3857',
      imageSR: '3857',
      size: `${tile.size},${tile.size}`,
      format: 'tiff',
      pixelType: 'U8',
      bandIds: '0,1,2,3',
      renderingRule: JSON.stringify({ rasterFunction: 'None' }),
      interpolation: 'RSP_NearestNeighbor',
      compression: 'LZ77',
      mosaicRule: JSON.stringify({
        mosaicMethod: 'esriMosaicLockRaster',
        lockRasterIds: records.map((r) => r.OBJECTID),
        mosaicOperation: 'MT_FIRST',
      }),
    });
    const name = `tile-${tile.id}-${hash(bytes).slice(0, 12)}.tif`;
    // Preserve historical evidence links when the exact raster already exists.
    const file = matchingTile(cacheDir, legacyDir, name, hash(bytes)) ?? `${cacheDir}/${name}`;
    if (!existsSync(file)) writeFileSync(file, bytes);
    const decoded = imageTool('decode', file);
    if (decoded.width !== tile.size || decoded.height !== tile.size)
      throw new Error('unexpected tile dimensions');
    if (
      !decoded.scale ||
      !decoded.tiepoint ||
      Math.abs(decoded.scale[0] - tile.resolution) > 1e-6 ||
      Math.abs(decoded.scale[1] - tile.resolution) > 1e-6 ||
      Math.abs(decoded.tiepoint[3] - tile.bbox[0]) > 1e-5 ||
      Math.abs(decoded.tiepoint[4] - tile.bbox[3]) > 1e-5 ||
      !decoded.geoKeys.includes(3857)
    )
      throw new Error('unexpected TIFF georeferencing');
    rasters.push({
      tile,
      image: {
        width: tile.size,
        height: tile.size,
        pixelM: nativeM,
        data: readFileSync(file + '.rgba'),
      },
    });
    Object.assign(tile, { file, sha256: hash(bytes), bytes: bytes.length });
  }
  const candidates = positions.map((p) => {
    const [mapX, mapY] = project(p.lat, p.lon);
    const before = pointAt(route, (p.s - 2 + route.length) % route.length),
      after = pointAt(route, (p.s + 2) % route.length);
    const [ax, ay] = project(before.lat, before.lon),
      [bx, by] = project(after.lat, after.lon);
    const len = Math.hypot(bx - ax, by - ay),
      nx = (by - ay) / len,
      ny = (bx - ax) / len;
    const ranked = rasters
      .map((r) => ({ ...r, px: pixelPosition(r.tile, mapX, mapY) }))
      .sort(
        (a, b) =>
          Math.min(b.px.x, b.px.y, b.tile.size - b.px.x, b.tile.size - b.px.y) -
          Math.min(a.px.x, a.px.y, a.tile.size - a.px.x, a.tile.size - a.px.y),
      );
    const r = ranked[0];
    return { ...measure(r.image, { s: p.s, ...r.px, nx, ny }), mapX, mapY, nx, ny };
  });
  const samples = qualify(candidates, route.length);
  const stretches = intervals(samples, route.length);
  const known = samples.filter((s) => s.widthM !== null),
    widths = known.map((s) => s.widthM);
  const features = findFeatures(candidates).map((f) => ({
    ...f,
    accepted: samples.find((s) => s.s === f.atM)?.widthM !== null,
    supportWindowM: 6,
  }));
  const lapPath = resolve(
    process.env.HOME,
    '.openclaw/workspace/docs/specs/cats-hill-lap-reference-2026-12-10.md',
  );
  // Explicit lap-sheet anchor pairs (game -> real). Upper two anchors remain uncertain.
  const anchors = [
    [0, 0],
    [216.47, 216.47],
    [310.64, 316.5],
    [533.35, 533.45],
    [789.4, 783.22],
    [995.83, 995.31],
    [1320.81, 1320.19],
    [1469.38, route.length],
  ];
  const real = (s) => {
    const i = Math.max(0, anchors.findIndex((a) => a[0] >= s) - 1),
      a = anchors[i],
      b = anchors[i + 1];
    return a[1] + ((s - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
  };
  if (
    id === 'cats-hill-classic' &&
    (routeIdentity.sha256 !== 'e5096dfb7b2590a695932df4ba98651bdc06e34d82312cd0696d3a615fe0a472' ||
      hash(readFileSync(lapPath)) !==
        '1a5a99cb102d06882cb93125eaca43503d10e85f32ee74fe20192f35f2f447c2')
  )
    throw new Error('reference route/sheet changed; reconcile anchors');
  const reference =
    id === 'cats-hill-classic'
      ? [
          [0, 216, 9, 11],
          [216, 311, 8, 10],
          [311, 533, 9, 11],
          [533, 660, 6, 8],
          [660, 735, 6, 8],
          [735, 789, 6, 8],
          [789, 996, 9, 12],
          [996, 1321, 8, 10],
          [1321, 1469.38, 9, 11],
        ].map(([a, b, lo, hi]) => ({
          startM: real(
            { 216: 216.47, 311: 310.64, 533: 533.35, 789: 789.4, 996: 995.83, 1321: 1320.81 }[a] ??
              a,
          ),
          endM: real(
            { 216: 216.47, 311: 310.64, 533: 533.35, 789: 789.4, 996: 995.83, 1321: 1320.81 }[b] ??
              b,
          ),
          lowM: lo,
          highM: hi,
          widthM: (lo + hi) / 2,
          offsetM: null,
          confidence: a >= 533 && a < 789 ? 0.3 : 0.5,
          source: 'reference-lap',
        }))
      : [];
  const correctionsPath = `${dir}/width-corrections.json`;
  const corrections = existsSync(correctionsPath)
    ? json(correctionsPath)
    : { route: routeIdentity, stretches: [] };
  if (JSON.stringify(corrections.route) !== JSON.stringify(routeIdentity))
    throw new Error('owner corrections need explicit route remap');
  for (const c of corrections.stretches) {
    if (!(
      c.startM >= 0 &&
      c.endM > c.startM &&
      c.endM <= route.length &&
      (c.widthM === null || c.widthM > 0)
    ))
      throw new Error('invalid owner interval');
  }
  const resolved = resolveLayers(stretches, reference, corrections.stretches, route.length);
  const agreement = reference.map((r) => {
    const values = known.filter((s) => s.s >= r.startM && s.s < r.endM).map((s) => s.widthM);
    const mid = median(values);
    return {
      ...r,
      measuredSamples: values.length,
      medianM: round(mid),
      deltaM: mid === null ? null : round(mid - r.widthM),
      withinEstimate: mid === null ? null : mid >= r.lowM && mid <= r.highM,
    };
  });
  const summary = {
    course: id,
    lengthM: round(route.length),
    measuredShare: round(
      stretches.filter((s) => s.widthM !== null).reduce((a, s) => a + s.endM - s.startM, 0) /
        route.length,
    ),
    medianM: round(median(widths)),
    minM: widths.length ? Math.min(...widths) : null,
    maxM: widths.length ? Math.max(...widths) : null,
    pinches: features.filter((f) => f.kind === 'pinch-candidate'),
    dates: [
      ...new Set(records.map((r) => new Date(r.acquisition_date).toISOString().slice(0, 10))),
    ],
    nativeM,
    agreement,
  };
  const provenance = {
    source: serviceUrl,
    credit: 'USGS, USDA, The National Map: Orthoimagery',
    license: 'public domain',
    serviceVersion: service.currentVersion,
    serviceDate: service.copyrightText,
    serviceMetadataSha256: hash(serviceBytes),
    catalogSha256: hash(catalogBytes),
    records,
    crs: 'EPSG:3857',
    bands: ['red', 'green', 'blue', 'NIR (TIFF extra sample retained, not used as display alpha)'],
    nativeResolutionsM: [...new Set(records.map((r) => r.resolution_value))],
    pixelConvention: 'top-left pixel center = (xmin+resolution/2, ymax-resolution/2)',
    alignmentUncertaintyM: null,
    widthQuantizationUncertaintyM: 2 * nativeM,
    acquisitionDates: summary.dates,
    retrievalDates: [
      ...new Set(
        [...new Set([legacyDir, cacheDir])].filter(existsSync).flatMap((dir) =>
          readdirSync(dir)
            .sort()
            .filter((n) => n.endsWith('.receipt.json'))
            .map((n) => json(`${dir}/${n}`).retrieved.slice(0, 10)),
        ),
      ),
    ],
    nativeM,
    tiles: tiles.map(({ file, ...t }) => ({ ...t, cacheFile: file })),
  };
  const output = {
    schema: 1,
    course: id,
    route: routeIdentity,
    status: 'review-required',
    measurement: 'curb-to-curb candidate; not race-usable width',
    offsetConvention: 'road center minus route, positive right; reference offset unknown',
    provenance,
    summary,
    samples,
    candidates,
    features,
    stretches,
    reference,
    referenceSha256: reference.length ? hash(readFileSync(lapPath)) : null,
    resolved,
    dressing: course.sections.map((s) => {
      const unit = course.units === 'miles' ? 1609.344 : course.units === 'km' ? 1000 : 1;
      const rows = samples.filter((p) => p.s >= s.from * unit && p.s < s.to * unit);
      return {
        id: s.id,
        startM: s.from * unit,
        endM: s.to * unit,
        vegetationShare: median(rows.map((s) => s.vegetationShare)),
        canopyCoverShare: null,
        medianBuildingSetbackM: null,
      };
    }),
  };
  await save(`${dir}/out/aerial-width.json`, output);
  await save(`${dir}/aerial-source.json`, provenance);
  await save(`${cacheDir}/review.json`, { course: id, tiles, samples });
  imageTool('overlay', `${cacheDir}/review.json`);
  await recordGeneratedStage(id, 'aerial-width', { '@lap': dirname(lapPath) });
  const manifest = json(`${dir}/manifest.json`);
  manifest.sources = { ...manifest.sources, aerial: provenance };
  await save(`${dir}/manifest.json`, manifest);
  console.log(JSON.stringify(summary));
}
