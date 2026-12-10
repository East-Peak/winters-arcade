import { expect, it } from 'vitest';
import { project, tilesFor, pixelPosition } from './geo';
it('uses projected georeferencing and covers the 40 m corridor without oversized requests', () => {
  expect(project(0, 0)).toEqual([0, expect.closeTo(0, 6)]);
  const points = [
    { lat: 37.22, lon: -121.98 },
    { lat: 37.221, lon: -121.981 },
  ];
  const tiles = tilesFor(points, 0.6);
  for (const p of points) {
    const [x, y] = project(p.lat, p.lon);
    const t = tiles.find(
      (t) =>
        x >= t.bbox[0] + 50 && x <= t.bbox[2] - 50 && y >= t.bbox[1] + 50 && y <= t.bbox[3] - 50,
    )!;
    expect(t).toBeDefined();
    expect(t.size).toBeLessThanOrEqual(4000);
    const px = pixelPosition(t, x, y);
    expect(t.bbox[0] + (px.x + 0.5) * t.resolution).toBeCloseTo(x, 6);
  }
});
it('does not silently interpret a catalog resolution in feet as meters', async () => {
  const { nativeResolution } = await import('./geo');
  expect(nativeResolution([{ resolution_value: 0.6, resolution_units: 'Meter' }])).toBe(0.6);
  expect(() => nativeResolution([{ resolution_value: 0.6, resolution_units: 'Feet' }])).toThrow();
});
