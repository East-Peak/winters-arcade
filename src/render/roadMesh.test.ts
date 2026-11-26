import { Color } from 'three';
import { describe, expect, it } from 'vitest';
import { loadSliceTrack, toWorld } from '../track';
import { PALETTE } from './palette';
import { buildRoad } from './roadMesh';

const track = loadSliceTrack();
const window = { from: 125, to: 175, lateral: 1.8 };

/** Where on the road (s, lateral) each vertex of the catch-window tint sits, by nearest sample. */
function tintedVertices(): { s: number; lateral: number }[] {
  const paint = buildRoad(track, window).children[1] as unknown as {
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
    let best = { s: 0, lateral: 0, gap: Infinity };
    for (let s = window.from - 10; s <= window.to + 10; s += 0.5) {
      for (const lateral of [1.8, 3.16, 3.3, 3.5]) {
        const p = toWorld(track, s, lateral);
        const gap = Math.hypot(p.x - position.getX(i), p.z - position.getZ(i));
        if (gap < best.gap) best = { s, lateral, gap };
      }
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
    expect(Math.min(...tinted.map((v) => v.lateral))).toBeGreaterThanOrEqual(window.lateral);
  });
});
