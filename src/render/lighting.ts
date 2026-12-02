import { PALETTE } from './palette';

/** The scene's two lights, shared by the scene (which makes them) and the terrain (which evens out its facets under them). */
export const HEMISPHERE = { sky: 0xfff4d6, ground: 0xa67c3c, intensity: 1.5 } as const;
export const SUN = {
  color: PALETTE.sun,
  intensity: 2.1,
  direction: [0.45, 1, 0.35] as const,
} as const;

const luminance = (hex: number): number =>
  (0.299 * ((hex >> 16) & 255) + 0.587 * ((hex >> 8) & 255) + 0.114 * (hex & 255)) / 255;

/** How bright a flat-shaded Lambert facet with unit normal `n` (y up) is under the two lights, relative to nothing in particular. */
export function illumination(n: readonly [number, number, number]): number {
  const [nx, ny, nz] = n;
  const sky = 0.5 + 0.5 * ny;
  const hemi =
    HEMISPHERE.intensity *
    (luminance(HEMISPHERE.sky) * sky + luminance(HEMISPHERE.ground) * (1 - sky));
  const [lx, ly, lz] = SUN.direction;
  const l = Math.hypot(lx, ly, lz);
  const sun = SUN.intensity * luminance(SUN.color) * Math.max(0, (nx * lx + ny * ly + nz * lz) / l);
  return hemi + sun;
}
