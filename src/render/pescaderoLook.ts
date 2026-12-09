import { registeredLook } from './defaultLook';
import { lapLength, type CourseDefinition, type Lake } from '../track/course';
import { PALETTE } from './palette';
import { FOG_FAR } from './cull';
import { smoothstep } from './noise';

/** Render-only coast: sheet.json surveys the sea on the left; game.json has no water.
 * Compress the distant shore into the requested 2–3.2 km view, as lakes.ts does for reservoirs.
 * This does not change the compiled road or the course hashed by races.
 */
export const PACIFIC: Lake = {
  id: 'pacific',
  name: 'Pacific Ocean',
  side: 'left',
  from: 1750,
  to: 3450,
  shore: [
    [1750, 820, 850],
    [1900, 240, 850],
    [2050, 40, 850],
    [2100, 28, 850],
    [2500, 32, 850],
    [3000, 26, 850],
    [3150, 60, 850],
    [3300, 260, 850],
    [3450, 820, 850],
  ],
};

export const PACIFIC_HAZE = 0xb5c9cb;

const CLEAR = { color: PALETTE.fog, near: 90, far: FOG_FAR, sun: 1, coast: 0 };
const blendColor = (a: number, b: number, k: number): number => {
  const c = (shift: number) =>
    Math.round(((a >> shift) & 255) * (1 - k) + ((b >> shift) & 255) * k);
  return (c(16) << 16) | (c(8) << 8) | c(0);
};

/** One distance-fog treatment and one light level, smoothly blended at each zone edge. */
export function atmosphereAt(course: CourseDefinition, distance: number) {
  const look = registeredLook(course.id);
  if (look)
    return {
      color: blendColor(CLEAR.color, PACIFIC_HAZE, look.sky.haze),
      near: 90 - 40 * look.sky.haze,
      far: FOG_FAR - 200 * look.sky.haze,
      sun: look.sky.sun,
      coast: 0,
    };
  if (course.id !== 'pescadero') return CLEAR;
  const s = ((distance % lapLength(course)) + lapLength(course)) % lapLength(course);
  const coast = smoothstep(1850, 2050, s) * (1 - smoothstep(3150, 3400, s));
  const forest = Math.min(
    1,
    course.sectors
      .filter((z) =>
        [
          'stage-road-first-climb',
          'stage-road-descent',
          'stage-road-second-climb',
          'pescadero-road',
          'haskins-hill',
          'loma-mar-descent',
        ].includes(z.name),
      )
      .map(
        (z) =>
          smoothstep(z.gameStart - 60, z.gameStart + 60, s) *
          (1 - smoothstep(z.gameEnd - 60, z.gameEnd + 60, s)),
      )
      .reduce((sum, weight) => sum + weight, 0),
  );
  const strength = Math.max(coast, forest);
  return {
    color: blendColor(CLEAR.color, forest > coast ? 0x9baea7 : PACIFIC_HAZE, strength),
    near: 90 - 65 * strength,
    far: FOG_FAR - 170 * coast - 300 * forest,
    sun: 1 - 0.35 * coast - 0.78 * forest,
    coast,
  };
}
