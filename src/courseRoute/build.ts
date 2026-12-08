import type { Fetcher, RequestSpec } from '../courseSheet/fetchCache';
import type { LatLon } from '../courseSheet/geo';
import {
  assemble,
  batches,
  coordinate,
  resample,
  routerWaypoints,
  toGpx,
  totals,
  type Elevated,
  type Recipe,
} from './route';

export function checkUrl(url: string): void {
  const u = new URL(url);
  if (
    u.protocol !== 'https:' ||
    u.username ||
    u.password ||
    u.port ||
    !['router.project-osrm.org', 'elevation.nationalmap.gov'].includes(u.hostname)
  )
    throw new Error('request URL is not allowed');
}
const json = (raw: Uint8Array): Record<string, unknown> =>
  JSON.parse(new TextDecoder().decode(raw));
export function routerRequest(recipe: Recipe): RequestSpec {
  const path = routerWaypoints(recipe)
    .map((p) => `${p.lon},${p.lat}`)
    .join(';');
  return {
    service: 'router',
    url: `https://router.project-osrm.org/route/v1/driving/${path}?overview=full&geometries=geojson&continue_straight=true`,
    reduce: (raw) => {
      const data = json(raw);
      const routes = data.routes as
        { geometry?: { type?: string; coordinates?: unknown[] } }[] | undefined;
      const geometry = routes?.[0]?.geometry;
      if (
        data.code !== 'Ok' ||
        geometry?.type !== 'LineString' ||
        !Array.isArray(geometry.coordinates) ||
        geometry.coordinates.length < 2
      )
        throw new Error('router returned no valid line');
      const pts = geometry.coordinates.map((p) => {
        if (!Array.isArray(p) || p.length !== 2) throw new Error('invalid router coordinate');
        return coordinate(p[1], p[0]);
      });
      // Validate nonzero length before caching.
      resample(pts);
      return JSON.stringify(pts);
    },
  };
}
export function elevationRequest(pts: readonly LatLon[]): RequestSpec {
  return {
    service: 'elevation',
    url: 'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/getSamples',
    body: new URLSearchParams({
      geometry: JSON.stringify({
        points: pts.map((p) => [p.lon, p.lat]),
        spatialReference: { wkid: 4326 },
      }),
      geometryType: 'esriGeometryMultipoint',
      returnFirstValueOnly: 'true',
      interpolation: 'RSP_BilinearInterpolation',
      f: 'json',
    }).toString(),
    reduce: (raw) => {
      const data = json(raw);
      if (data.error || !Array.isArray(data.samples) || data.samples.length !== pts.length)
        throw new Error('elevation response missing samples');
      const samples = data.samples as { locationId: unknown; value: unknown }[];
      const sorted = [...samples].sort((a, b) => Number(a.locationId) - Number(b.locationId));
      const values = sorted.map((sample, i) => {
        if (
          sample.locationId !== i ||
          !['number', 'string'].includes(typeof sample.value) ||
          String(sample.value).trim() === ''
        )
          throw new Error('invalid elevation sample');
        const n = Number(sample.value);
        if (!Number.isFinite(n) || n < -12000 || n > 9000)
          throw new Error('elevation is NoData or out of range');
        return n;
      });
      return JSON.stringify(values);
    },
  };
}
export async function buildRoute(
  recipe: Recipe,
  fetcher: Fetcher,
): Promise<{
  gpx: string;
  points: Elevated[];
  miles: number;
  climbFt: number;
}> {
  const line: LatLon[] = JSON.parse(await fetcher.request(routerRequest(recipe)));
  const sampled = resample(line);
  const elevated: Elevated[] = [];
  for (const batch of batches(sampled)) {
    const heights: number[] = JSON.parse(await fetcher.request(elevationRequest(batch)));
    batch.forEach((p, i) => elevated.push({ ...p, ele: heights[i]! }));
  }
  // Reverse after sampling/elevation so the return follows precisely the same points and heights.
  const points = assemble(elevated, recipe.shape);
  // Report the serialized precision, so the printed totals describe the actual GPX.
  const rounded = points.map((p) => ({
    lat: Number(p.lat.toFixed(6)),
    lon: Number(p.lon.toFixed(6)),
    ele: Number(p.ele.toFixed(1)),
  }));
  return { gpx: toGpx(points), points: rounded, ...totals(rounded) };
}
