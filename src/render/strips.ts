import { setbackAt } from './widthPlacement';
import { toWorld } from '../track/query';
import type { Track } from '../track/types';
import type { MeshBuilder, Vec3 } from './meshBuilder';
import { HALF_WIDTH, SHOULDER_DROP } from './roadMesh';
import type { Strip } from './roadside';
import type { TerrainField } from './terrainField';
import { surfaceAt } from './terrainMesh';

/** Pale gravel and dust. */
export const GRAVEL = 0xc2b49c;
/** Gravel lies this far above the ground as drawn, metres, so it wins the depth test without floating. */
const LIFT = 0.1;

/**
 * A strip of gravel on the ground: a farm drive from the shoulder to the yard, or a gate's apron.
 * Four corners on the terrain, facing up.
 */
export function addStrip(b: MeshBuilder, field: TerrainField, track: Track, strip: Strip): void {
  const corner = (ds: number, lateral: number): Vec3 => {
    const p = toWorld(track, strip.s + ds, setbackAt(track, strip.s + ds, strip.side * lateral));
    const ground = surfaceAt(field, p.x, p.z);
    // On the shoulder the strip lies on the shoulder's slope, which stands above the ground near the asphalt.
    const slope =
      strip.shoulder !== undefined && lateral <= strip.shoulder
        ? p.y - (SHOULDER_DROP * Math.max(0, lateral - HALF_WIDTH)) / (strip.shoulder - HALF_WIDTH)
        : -Infinity;
    return [p.x, Math.max(ground, slope) + (strip.lift ?? LIFT), p.z];
  };
  const h = strip.width / 2;
  const a = corner(-h, strip.from);
  const c = corner(-h, strip.to);
  const d = corner(h, strip.to);
  const e = corner(h, strip.from);
  // Whichever way round the corners came, the front faces up.
  const ny = (c[2] - a[2]) * (d[0] - a[0]) - (c[0] - a[0]) * (d[2] - a[2]);
  const color = strip.color ?? GRAVEL;
  if (ny >= 0) b.quad(a, c, d, e, color);
  else b.quad(e, d, c, a, color);
}
