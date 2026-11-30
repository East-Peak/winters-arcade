import { toWorld } from '../track/query';
import type { Track } from '../track/types';
import type { Vec3 } from './meshBuilder';
import { PROP } from './props/propPalette';
import type { PropBuilder } from './props/propKit';
import type { Bank } from './roadside';
import type { TerrainField } from './terrainField';

/** The bank's height above its feet, and its width at the foot and across the top, as the overpass section has them. */
export const BANK_HEIGHT = 7;
const FOOT = 24.6;
const CREST = 12;
/** Metres of bank to a section. */
const STEP = 30;

/** A quad turned so its front faces `outward`, whichever way round the corners were given. */
function facing(
  b: PropBuilder,
  a: Vec3,
  c: Vec3,
  d: Vec3,
  e: Vec3,
  outward: Vec3,
  color: number,
): void {
  const u: Vec3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const v: Vec3 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
  const n: Vec3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const dot = n[0] * outward[0] + n[1] * outward[1] + n[2] * outward[2];
  if (dot >= 0) b.quad(a, c, d, e, color);
  else b.quad(e, d, c, a, color);
}

/**
 * The raised interstate beside the road: a long trapezoid (slopes and a gray top) whose feet sit on
 * the ground, in sections of 30 m that follow the road's own bends, with the overpass's stretch
 * left out. Drawn into the tile each section falls in.
 */
export function addBank(
  tileOf: (x: number, z: number) => PropBuilder,
  track: Track,
  field: TerrainField,
  bank: Bank,
): void {
  const section = (s: number): Vec3[] => {
    const at = (offset: number, height: number): Vec3 => {
      const p = toWorld(track, s, -(bank.lateral + offset));
      return [p.x, field.heightAt(p.x, p.z) + height, p.z];
    };
    const footL = at(-FOOT, -0.3);
    const footR = at(FOOT, -0.3);
    const base = Math.min(footL[1], footR[1]) + 0.3;
    const top = base + BANK_HEIGHT;
    const crestL = at(-CREST, 0);
    const crestR = at(CREST, 0);
    return [footL, [crestL[0], top, crestL[2]], [crestR[0], top, crestR[2]], footR];
  };
  for (let s = bank.from; s < bank.to - 1e-6; s += STEP) {
    const s1 = Math.min(bank.to, s + STEP);
    if (bank.gap && s1 > bank.gap[0] && s < bank.gap[1]) continue;
    const [a0, b0, c0, d0] = section(s) as [Vec3, Vec3, Vec3, Vec3];
    const [a1, b1, c1, d1] = section(s1) as [Vec3, Vec3, Vec3, Vec3];
    const tile = tileOf((a0[0] + d1[0]) / 2, (a0[2] + d1[2]) / 2);
    // Each slope faces away from the crest's middle, and up a little; the top faces up.
    const mid = (p: Vec3, q: Vec3): Vec3 => [
      (p[0] + q[0]) / 2,
      (p[1] + q[1]) / 2,
      (p[2] + q[2]) / 2,
    ];
    const crest = mid(mid(b0, c0), mid(b1, c1));
    const away = (p: Vec3, q: Vec3): Vec3 => {
      const m = mid(p, q);
      return [m[0] - crest[0], 8, m[2] - crest[2]];
    };
    facing(tile, a0, a1, b1, b0, away(mid(a0, a1), mid(b0, b1)), PROP.bank);
    facing(tile, b0, b1, c1, c0, [0, 1, 0], PROP.road);
    facing(tile, c0, c1, d1, d0, away(mid(c0, c1), mid(d0, d1)), PROP.bank);
  }
}
