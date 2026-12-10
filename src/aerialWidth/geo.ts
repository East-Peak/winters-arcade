export const project = (lat: number, lon: number): [number, number] => [
  (6378137 * lon * Math.PI) / 180,
  6378137 * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)),
];
export interface Tile {
  id: string;
  bbox: [number, number, number, number];
  size: number;
  resolution: number;
  groundPixelM: number;
}
/** Input positions at <=20 m spacing. 60 ground meters of overlap includes the
 * 40 m corridor and both sides of a perpendicular profile at tile boundaries. */
export function tilesFor(points: { lat: number; lon: number }[], nativeM: number): Tile[] {
  if (!(nativeM >= 0.1 && nativeM <= 2) || !points.length)
    throw new Error('invalid native resolution/route');
  const scale = Math.cos((points[0]!.lat * Math.PI) / 180),
    pixel = nativeM / scale;
  const grid = 600,
    pad = 60 / scale,
    size = Math.ceil((grid + 2 * pad) / pixel);
  if (size > 4000) throw new Error('tile exceeds service limit');
  const keys = new Set(
    points.map((p) => {
      const [x, y] = project(p.lat, p.lon);
      return `${Math.floor(x / grid)},${Math.floor(y / grid)}`;
    }),
  );
  return [...keys].sort().map((key) => {
    const [x, y] = key.split(',').map(Number) as [number, number];
    const xmin = x * grid - pad,
      ymin = y * grid - pad;
    return {
      id: key.replace(',', '_'),
      bbox: [xmin, ymin, xmin + size * pixel, ymin + size * pixel],
      size,
      resolution: pixel,
      groundPixelM: nativeM,
    };
  });
}
export function pixelPosition(t: Tile, x: number, y: number) {
  return { x: (x - t.bbox[0]) / t.resolution - 0.5, y: (t.bbox[3] - y) / t.resolution - 0.5 };
}
export function nativeResolution(
  records: { resolution_value: number; resolution_units: string }[],
): number {
  if (
    !records.length ||
    records.some(
      (r) =>
        !/^(m|meters?)$/i.test(r.resolution_units) ||
        !(r.resolution_value >= 0.1 && r.resolution_value <= 2),
    )
  )
    throw new Error('native resolution must be cataloged in meters');
  return Math.min(...records.map((r) => r.resolution_value));
}
