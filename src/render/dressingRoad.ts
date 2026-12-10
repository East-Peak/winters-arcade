import { dressingAt, dressingFor } from './courseDressing';
import type { Track } from '../track/types';
import { toWorld } from '../track/query';
import type { MeshBuilder, Vec3 } from './meshBuilder';

export function surfaceColor(id: string, s: number): number | undefined {
  const surface = dressingAt(dressingFor(id), s)?.surface;
  return surface === 'concrete' ? 0xb9b7ad : surface === 'asphalt' ? 0x45484a : undefined;
}
/** Flush visual marks only, never obstacles or physics surfaces. No copied text or image. */
export function dressRoad(b: MeshBuilder, track: Track, start: number, end: number): void {
  if (dressingAt(dressingFor(track.course.id), start)?.surface !== 'concrete') return;
  const at = (s: number, d: number): Vec3 => {
    const p = toWorld(track, s, d);
    return [p.x, p.y + 0.025, p.z];
  };
  const half = track.roadWidth / 2;
  b.quad(at(start, -0.018), at(start, 0.018), at(end, 0.018), at(end, -0.018), 0x77776f);
  for (let s = Math.ceil(start / 6) * 6; s < end; s += 6) {
    b.quad(
      at(s, -half),
      at(s, half),
      at(Math.min(s + 0.035, end), half),
      at(Math.min(s + 0.035, end), -half),
      0x77776f,
    );
  }
  // Sparse generic utility covers. Reference establishes their presence, not surveyed coordinates.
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
