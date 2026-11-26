import { pieces } from '../track';
import { Color } from 'three';
import { describe, expect, it } from 'vitest';
import { catchWindow } from '../sim';
import { loadSliceTrack, toWorld } from '../track';
import { PALETTE } from './palette';
import { buildRoad } from './roadMesh';

const track = loadSliceTrack();
const window = catchWindow(pieces(track.course, 'feed')[0]!.handUp);

/** Where on the road (s, signed lateral) each vertex of the catch-window tint sits. */
function tintedVertices(): { s: number; lateral: number }[] {
  const paint = buildRoad(track, [window]).children[1] as unknown as {
    geometry: {
      getAttribute(n: string): {
        count: number;
        getX(i: number): number;
        getY(i: number): number;
        getZ(i: number): number;
      };
    };
  };
  const position = paint.geometry.getAttribute('position');
  const color = paint.geometry.getAttribute('color');
  const tint = new Color(PALETTE.catchWindow);
  const found: { s: number; lateral: number }[] = [];
  for (let i = 0; i < position.count; i++) {
    if (Math.abs(color.getX(i) - tint.r) > 1e-3 || Math.abs(color.getZ(i) - tint.b) > 1e-3)
      continue;
    // The vertex sits at toWorld(track, s, lateral): find the s whose road cross-section holds
    // it, and read its signed lateral offset (negative is left of the yellow line).
    const at = { x: position.getX(i), z: position.getZ(i) };
    let best = { s: 0, lateral: 0, residual: Infinity };
    for (let s = window.from - 10; s <= window.to + 10; s += 0.25) {
      const centre = toWorld(track, s, 0);
      const right = toWorld(track, s, 1);
      const [rx, rz] = [right.x - centre.x, right.z - centre.z];
      const lateral = (at.x - centre.x) * rx + (at.z - centre.z) * rz;
      const residual = Math.hypot(at.x - centre.x - lateral * rx, at.z - centre.z - lateral * rz);
      if (residual < best.residual) best = { s, lateral, residual };
    }
    found.push(best);
  }
  return found;
}

describe('the catch window on the road', () => {
  const tinted = tintedVertices();

  it('is painted, and only over the window’s stretch of road', () => {
    expect(tinted.length).toBeGreaterThan(0);
    expect(Math.min(...tinted.map((v) => v.s))).toBeCloseTo(window.from, 0);
    expect(Math.max(...tinted.map((v) => v.s))).toBeCloseTo(window.to, 0);
  });

  it('stays on the soigneurs’ side: never left of the lateral limit', () => {
    expect(Math.min(...tinted.map((v) => v.lateral))).toBeGreaterThanOrEqual(window.lateral - 1e-3);
  });
});
