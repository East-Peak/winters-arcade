import { pieces } from '../track/course';
import { inFinishCrowd } from './finishCrowd';
import { hash2 } from './noise';
import { paintAt } from './widthPlacement';
import { dressingAt, dressingFor } from './courseDressing';
import type { Track } from '../track/types';
import { toWorld } from '../track/query';
import type { MeshBuilder, Vec3 } from './meshBuilder';

export function surfaceColor(id: string, s: number, side = -1): number | undefined {
  const surface = dressingAt(dressingFor(id), s, side)?.surface;
  return surface === 'concrete' ? 0xb9b7ad : surface === 'asphalt' ? 0x45484a : undefined;
}
/** Flush visual marks only, never obstacles or physics surfaces. No copied text or image. */
export function dressRoad(b: MeshBuilder, track: Track, start: number, end: number): void {
  if (track.course.id === 'nevada-city') {
    const finish = pieces(track.course, 'finish')[0]!.at;
    const downtown = inFinishCrowd(track.length, finish, start, {
      beforeM: track.length * 0.14,
      afterM: track.length * 0.14,
    });
    // Hard-edged, broken canopy shade follows the same 32 m residential tree rhythm.
    // Baked into the existing paint chunks: no transparent overlays or extra draw calls.
    if (!downtown)
      for (let s = Math.ceil(start); s < end; s++) {
        if (s % 32 > 10) continue;
        for (let i = 0; i < 3; i++) {
          const d = -2.8 + i * 2 + hash2(s, i, 53) * 0.6;
          const at = (along: number, lateral: number): Vec3 => {
            const p = toWorld(track, along, paintAt(track, along, lateral));
            return [p.x, p.y + 0.018, p.z];
          };
          const next = Math.min(end, s + 0.8);
          b.quad(at(s, d), at(s, d + 0.8), at(next, d + 1.1), at(next, d + 0.2), 0x3c403c);
        }
      }
  }
  const data = dressingFor(track.course.id);
  const left = dressingAt(data, start, -1)?.surface === 'concrete';
  const right = dressingAt(data, start, 1)?.surface === 'concrete';
  if (!left && !right) return;
  const at = (s: number, d: number): Vec3 => {
    const p = toWorld(track, s, paintAt(track, s, d));
    return [p.x, p.y + 0.025, p.z];
  };
  const half = track.roadWidth / 2;
  if (left && right)
    b.quad(at(start, -0.018), at(start, 0.018), at(end, 0.018), at(end, -0.018), 0x77776f);
  for (let s = Math.ceil(start / 6) * 6; s < end; s += 6) {
    b.quad(
      at(s, left ? -half : 0),
      at(s, right ? half : 0),
      at(Math.min(s + 0.035, end), right ? half : 0),
      at(Math.min(s + 0.035, end), left ? -half : 0),
      0x77776f,
    );
  }
  // Sparse generic utility covers. Reference establishes their presence, not surveyed coordinates.
  if (!right) return;
  for (let s = Math.ceil(start / 90) * 90; s < end; s += 90) {
    const center = at(s, 1);
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6,
        c = ((i + 1) * Math.PI) / 6;
      b.tri(
        center,
        at(s + Math.sin(a) * 0.35, 1 + Math.cos(a) * 0.35),
        at(s + Math.sin(c) * 0.35, 1 + Math.cos(c) * 0.35),
        0x55534e,
      );
    }
  }
}
