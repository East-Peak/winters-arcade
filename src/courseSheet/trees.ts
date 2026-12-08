/**
 * Tree cover beside the road from the US NLCD 2021 tree canopy and land cover layers (public
 * domain, served by the MRLC map service). The road pixel itself reads low (pavement), so the
 * canopy is read in a window either side: points 40 m and 80 m off the road, a few places along it.
 */
import { bearingAt, offsetPoint, pointAt, samplePoints, type LatLon, type RouteLine } from './geo';
import { decodePalettedTiff, type PalettedImage } from './tiff';

export const TCC_LAYER = 'nlcd_tcc_conus_2021_v2021-4';
export const LANDCOVER_LAYER = 'NLCD_2021_Land_Cover_L48';
export const OFFSETS_M = [40, 80] as const;
export const ALONG_M = [-200, -100, 0, 100, 200] as const;
export const SITES_PER_SIDE = OFFSETS_M.length * ALONG_M.length;
/** Bump when the sites or the way pixels are turned into values change. */
const TREES_VERSION = 2;
const PIXEL_M = 10;
const MAX_PIXELS = 600;

export type Density = 'bare' | 'sparse' | 'scattered' | 'wooded' | 'dense';

export function densityWord(pct: number | null): Density | null {
  if (pct === null) return null;
  return pct < 5
    ? 'bare'
    : pct < 20
      ? 'sparse'
      : pct < 40
        ? 'scattered'
        : pct < 65
          ? 'wooded'
          : 'dense';
}

const NLCD: Record<number, { name: string; rgb: readonly [number, number, number] }> = {
  11: { name: 'Open water', rgb: [70, 107, 159] },
  12: { name: 'Perennial ice/snow', rgb: [209, 222, 248] },
  21: { name: 'Developed, open space', rgb: [222, 197, 197] },
  22: { name: 'Developed, low intensity', rgb: [217, 146, 130] },
  23: { name: 'Developed, medium intensity', rgb: [235, 0, 0] },
  24: { name: 'Developed, high intensity', rgb: [171, 0, 0] },
  31: { name: 'Barren land', rgb: [179, 172, 159] },
  41: { name: 'Deciduous forest', rgb: [104, 171, 95] },
  42: { name: 'Evergreen forest', rgb: [28, 95, 44] },
  43: { name: 'Mixed forest', rgb: [181, 197, 143] },
  52: { name: 'Shrub/scrub', rgb: [204, 184, 121] },
  71: { name: 'Grassland/herbaceous', rgb: [223, 223, 194] },
  81: { name: 'Pasture/hay', rgb: [220, 217, 57] },
  82: { name: 'Cultivated crops', rgb: [171, 108, 40] },
  90: { name: 'Woody wetlands', rgb: [184, 217, 235] },
  95: { name: 'Emergent herbaceous wetlands', rgb: [108, 159, 184] },
};

/**
 * The map service paints land cover with the standard NLCD legend, so a pixel's class is the
 * legend color nearest to its palette color; anything far from every legend color is no-data.
 */
export function nlcdClassFromRgb(r: number, g: number, b: number): number | null {
  let best: number | null = null;
  let bestD = 40;
  for (const [code, { rgb }] of Object.entries(NLCD)) {
    const d = Math.hypot(rgb[0] - r, rgb[1] - g, rgb[2] - b);
    if (d < bestD) {
      bestD = d;
      best = Number(code);
    }
  }
  return best;
}

export interface Site extends LatLon {
  readonly side: 'left' | 'right';
}

/**
 * Left-side sites first, then right; each side offset-major, then along the road. The places
 * along the road follow the route by distance, each with the road's own heading there, so a bend
 * inside the 200 m window does not push the sites off the road; the lateral offset comes after.
 */
export function sampleSites(route: RouteLine, s: number): Site[] {
  const sites: Site[] = [];
  for (const side of ['left', 'right'] as const) {
    for (const off of OFFSETS_M) {
      for (const along of ALONG_M) {
        const at = Math.max(0, Math.min(route.length, s + along));
        sites.push({
          ...offsetPoint(pointAt(route, at), bearingAt(route, at, 25), side, off),
          side,
        });
      }
    }
  }
  return sites;
}

/**
 * Cache identity of a stretch's stored values: the request, the ordered sample places and the
 * layer kind, under a version number to bump when the way values are read changes. A reversed
 * route, a moved sample or a new method cannot reach an old entry.
 */
export function treeCacheIdentity(
  url: string,
  siteGroups: readonly (readonly LatLon[])[],
  kind: 'canopy' | 'landcover',
): string {
  const places = siteGroups.map((g) =>
    g.map((p) => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`).join(' '),
  );
  return `trees-v${TREES_VERSION}\n${kind}\n${url}\n${places.join('|')}`;
}

export interface Grid {
  readonly west: number;
  readonly east: number;
  readonly south: number;
  readonly north: number;
  readonly width: number;
  readonly height: number;
}
export interface Stretch {
  readonly pointIndexes: readonly number[];
  readonly grid: Grid;
}

/** Groups the route points into stretches of `stretchM`, each with one image box around its sites. */
export function planStretches(route: RouteLine, spacingM: number, stretchM: number): Stretch[] {
  const pts = samplePoints(route, spacingM);
  const groups = new Map<number, number[]>();
  pts.forEach((p, i) =>
    groups.set(Math.floor(p.s / stretchM), [...(groups.get(Math.floor(p.s / stretchM)) ?? []), i]),
  );
  return [...groups.values()].map((pointIndexes) => {
    const all = pointIndexes.flatMap((i) => sampleSites(route, (pts[i] as { s: number }).s));
    const pad = 30;
    const lats = all.map((s) => s.lat);
    const lons = all.map((s) => s.lon);
    const mid = (Math.min(...lats) + Math.max(...lats)) / 2;
    const dLat = pad / 110574;
    const dLon = pad / (111320 * Math.cos((mid * Math.PI) / 180));
    const south = Math.min(...lats) - dLat;
    const north = Math.max(...lats) + dLat;
    const west = Math.min(...lons) - dLon;
    const east = Math.max(...lons) + dLon;
    const px = (m: number): number => Math.max(8, Math.min(MAX_PIXELS, Math.ceil(m / PIXEL_M)));
    return {
      pointIndexes,
      grid: {
        west,
        east,
        south,
        north,
        width: px((east - west) * 111320 * Math.cos((mid * Math.PI) / 180)),
        height: px((north - south) * 110574),
      },
    };
  });
}

export function gridPixel(g: Grid, lat: number, lon: number): { col: number; row: number } | null {
  const col = Math.floor(((lon - g.west) / (g.east - g.west)) * g.width);
  const row = Math.floor(((g.north - lat) / (g.north - g.south)) * g.height);
  return col < 0 || row < 0 || col >= g.width || row >= g.height ? null : { col, row };
}

/** A GetMap request for one stretch, answered as an uncompressed GeoTIFF with raw class values. */
export function mrlcUrl(layer: string, g: Grid): string {
  const q = new URLSearchParams({
    service: 'WMS',
    version: '1.1.1',
    request: 'GetMap',
    layers: layer,
    styles: '',
    srs: 'EPSG:4326',
    bbox: [g.west, g.south, g.east, g.north].map((v) => v.toFixed(5)).join(','),
    width: String(g.width),
    height: String(g.height),
    format: 'image/geotiff',
  });
  return `https://www.mrlc.gov/geoserver/mrlc_display/wms?${q.toString().replace(/%2C/g, ',')}`;
}

/** The value at each place: canopy percent (0 to 100) or NLCD class code; null where unknown. */
export function rasterValues(
  img: PalettedImage,
  grid: Grid,
  places: readonly LatLon[],
  kind: 'canopy' | 'landcover',
): (number | null)[] {
  return places.map((p) => {
    const px = gridPixel(grid, p.lat, p.lon);
    if (!px) return null;
    const idx = img.pixels[px.row * img.width + px.col] as number;
    if (kind === 'canopy') return idx <= 100 ? idx : null;
    const rgb = img.palette[idx];
    return rgb ? nlcdClassFromRgb(rgb[0], rgb[1], rgb[2]) : null;
  });
}

/** What is cached for a stretch: the values at every site of every point, point by point. */
export function reduceRaster(
  raw: Uint8Array,
  grid: Grid,
  siteGroups: readonly (readonly LatLon[])[],
  kind: 'canopy' | 'landcover',
): string {
  const img = decodePalettedTiff(raw, { width: grid.width, height: grid.height });
  return JSON.stringify(siteGroups.map((sites) => rasterValues(img, grid, sites, kind)));
}

export interface SideSummary {
  readonly canopyPct: number | null;
  readonly density: Density | null;
  readonly landCover: string | null;
}

export function summarizeSide(
  canopy: readonly (number | null)[],
  cover: readonly (number | null)[],
): SideSummary {
  const c = canopy.filter((v): v is number => v !== null);
  const pct = c.length ? Math.round(c.reduce((a, b) => a + b, 0) / c.length) : null;
  const counts = new Map<number, number>();
  for (const v of cover) if (v !== null) counts.set(v, (counts.get(v) ?? 0) + 1);
  let top: number | null = null;
  for (const [code, n] of [...counts].sort((a, b) => a[0] - b[0])) {
    if (top === null || n > (counts.get(top) as number)) top = code;
  }
  return {
    canopyPct: pct,
    density: densityWord(pct),
    landCover: top === null ? null : (NLCD[top]?.name ?? null),
  };
}
