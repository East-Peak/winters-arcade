import { pieces } from '../track';
import { Color } from 'three';
import { describe, expect, it } from 'vitest';
import { catchWindow } from '../sim';
import { loadTrack, toWorld } from '../track';
import { PALETTE } from './palette';
import { buildPrimeBand, buildRoad, ROAD_CHUNK } from './roadMesh';

const track = loadTrack('slice');
const window = catchWindow(pieces(track.course, 'feed')[0]!.handUp);

/** Where on the road (s, signed lateral) each vertex of the catch-window tint sits. */
function tintedVertices(): { s: number; lateral: number }[] {
  const found: { s: number; lateral: number }[] = [];
  // The road is in chunks, a paint mesh to each: look at them all.
  for (const paint of buildRoad(track, [window]).children.filter((c) =>
    c.name.startsWith('paint-'),
  ) as unknown as PaintMesh[])
    found.push(...tintedIn(paint));
  return found;
}

interface PaintMesh {
  geometry: {
    getAttribute(n: string): {
      count: number;
      getX(i: number): number;
      getY(i: number): number;
      getZ(i: number): number;
    };
  };
}

function tintedIn(paint: PaintMesh): { s: number; lateral: number }[] {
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

describe('the road in chunks', () => {
  it('is cut into meshes of about 240 m, each with its asphalt and its paint', () => {
    const road = buildRoad(track, []);
    const chunks = Math.ceil(track.length / ROAD_CHUNK);
    expect(road.children.filter((c) => c.name.startsWith('asphalt-'))).toHaveLength(chunks);
    expect(road.children.filter((c) => c.name.startsWith('paint-'))).toHaveLength(chunks);
  });

  it('has as many faces as the road always had: nothing lost at a chunk edge', () => {
    const faces = (t: typeof track): number =>
      buildRoad(t, []).children.reduce(
        (n, c) =>
          n + ((c as unknown as PaintMesh).geometry.getAttribute('position').count as number),
        0,
      );
    // 7 quads a 5 m step: asphalt, two shoulders, two yellow lines, two edge lines.
    expect(faces(track)).toBe((track.length / track.step) * 7 * 6);
  });
});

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

describe('the surprise prime’s painted line', () => {
  const winters = loadTrack('winters');
  const AT = 1800;

  it('is one band across the whole road, at the drawn place, in the prime paint', () => {
    const band = buildPrimeBand(winters, AT);
    const position = band.geometry.getAttribute('position');
    const color = band.geometry.getAttribute('color');
    expect(position.count).toBeGreaterThanOrEqual(4);
    const prime = new Color(PALETTE.primePaint);
    const centre = toWorld(winters, AT, 0);
    for (let i = 0; i < position.count; i++) {
      const across = Math.hypot(position.getX(i) - centre.x, position.getZ(i) - centre.z);
      expect(across).toBeLessThan(4.3);
      expect(Math.abs(color.getX(i) - prime.r)).toBeLessThan(1e-3);
    }
  });
});
