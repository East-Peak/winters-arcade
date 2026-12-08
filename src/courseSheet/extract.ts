/** Job and cache contracts shared by the offline extractor and sheet. */
import { parseGpx } from '../courseDraft/gpx';
import { makeRoute, resampleRoute, type LatLon } from './geo';
import { LAYER_SPECS, renderQuery, type LayerSpec } from './layerSpecs';
import { aroundLine, overpassBody, reduceOverpass } from './overpass';
import { cacheKey } from './fetchCache';

export interface ExtractCourse {
  id: string;
  route: [number, number][];
  layers: readonly LayerSpec[];
  /** Rounded, sampled lines exactly as sent to Overpass, indexed by spacing. */
  lines: Record<string, [number, number][]>;
}
export interface ExtractMeta {
  file: string;
  timestamp: string;
}
export interface ExtractSource extends ExtractMeta {
  layer: string;
  key: string;
}
export const SEED_MAX_BYTES = 64_000_000;

export function routePoints(gpx: string, trackName?: string): LatLon[] {
  const tracks = parseGpx(gpx).filter((t) => t.points.length > 1);
  const track =
    trackName === undefined
      ? tracks.sort((a, b) => b.points.length - a.points.length)[0]
      : tracks.find((t) => t.name === trackName);
  if (!track)
    throw new Error(
      `the route file has no track ${trackName === undefined ? 'with points' : `named "${trackName}"`}`,
    );
  return track.points.map((p) => ({ lat: p.lat, lon: p.lon }));
}
export function createExtractCourse(id: string, gpx: string, track?: string): ExtractCourse {
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error('Invalid course id');
  const pts = routePoints(gpx, track);
  const route = makeRoute(pts);
  const lines: ExtractCourse['lines'] = {};
  for (const spacing of new Set(LAYER_SPECS.map((s) => s.spacingM))) {
    const values = aroundLine(resampleRoute(route, spacing)).split(',').map(Number);
    lines[String(spacing)] = Array.from({ length: values.length / 2 }, (_, i) => [
      values[i * 2]!,
      values[i * 2 + 1]!,
    ]);
  }
  return { id, route: pts.map((p) => [p.lat, p.lon]), layers: LAYER_SPECS, lines };
}
export function queryCacheKey(query: string): string {
  return cacheKey('overpass', query, overpassBody(query));
}
export function seedLayers(
  course: ExtractCourse,
  read: (layer: string) => Uint8Array | undefined,
  meta: ExtractMeta,
  cache: { write(key: string, text: string): void },
): ExtractSource[] {
  if (
    !meta ||
    typeof meta.file !== 'string' ||
    !meta.file ||
    typeof meta.timestamp !== 'string' ||
    !Number.isFinite(Date.parse(meta.timestamp))
  )
    throw new Error('Invalid extract meta.json');
  const sources: ExtractSource[] = [];
  for (const spec of course.layers) {
    const bytes = read(spec.name);
    if (bytes === undefined) continue;
    if (bytes.byteLength > SEED_MAX_BYTES) throw new Error('Seed exceeds 64 MB limit');
    const text = reduceOverpass(bytes);
    const line = aroundLine(
      course.lines[String(spec.spacingM)]!.map(([lat, lon]) => ({ lat, lon })),
    );
    const key = queryCacheKey(renderQuery(spec, line));
    cache.write(key, text);
    sources.push({ layer: spec.name, key, file: meta.file, timestamp: meta.timestamp });
  }
  return sources;
}
