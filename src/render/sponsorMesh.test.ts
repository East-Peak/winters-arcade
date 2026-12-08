import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { rosterFor } from '../track/courses/sponsors';
import { atlasLayout, rowUv } from './sponsorAtlas';
import type { Post, Quad } from './sponsorPlan';
import { signGeometry } from './sponsorMesh';

const layout = atlasLayout(rosterFor('winters')!);
const quad = (over: Partial<Quad> = {}): Quad => ({
  row: 'presenter',
  x: 10,
  y: 3,
  z: -4,
  ax: 1,
  az: 0,
  width: 4,
  height: 0.5,
  ...over,
});
const post: Post = { x: 1, z: 2, y0: 0, y1: 2, size: 0.2 };

describe('the geometry of the sponsor signs', () => {
  it('is one indexed mesh: four vertices and two triangles to a face, twenty and eight to a post', () => {
    const g = signGeometry([{ quads: [quad(), quad({ row: 'sponsor1' })], posts: [post] }], layout);
    expect(g.getAttribute('position').count).toBe(4 * 2 + 20);
    expect(g.getAttribute('uv').count).toBe(4 * 2 + 20);
    expect(g.index!.count).toBe(6 * 2 + 5 * 6);
  });

  it('stands a face at its middle, as wide and tall as asked, looking along (-az, ax)', () => {
    const g = signGeometry([{ quads: [quad({ ax: 0, az: -1 })], posts: [] }], layout);
    const p = g.getAttribute('position');
    const xs = [0, 1, 2, 3].map((i) => p.getX(i));
    const ys = [0, 1, 2, 3].map((i) => p.getY(i));
    const zs = [0, 1, 2, 3].map((i) => p.getZ(i));
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(0.5);
    expect(Math.max(...zs) - Math.min(...zs)).toBeCloseTo(4);
    expect(xs.every((x) => Math.abs(x - 10) < 1e-9)).toBe(true);
    // The first triangle runs counter-clockwise seen from the front: its normal is the face's (+x here).
    const [a, b, c] = [0, 1, 2].map((i) => new Vector3(p.getX(i), p.getY(i), p.getZ(i)));
    const normal = b!.clone().sub(a!).cross(c!.clone().sub(a!));
    expect(normal.x).toBeGreaterThan(0);
    expect(Math.abs(normal.y)).toBeLessThan(1e-9);
    expect(Math.abs(normal.z)).toBeLessThan(1e-9);
  });

  it('reads each face from its own strip of the atlas, left to right as the viewer sees it', () => {
    const g = signGeometry([{ quads: [quad({ row: 'sponsor2' })], posts: [] }], layout);
    const uv = g.getAttribute('uv');
    const rect = rowUv(layout, 'sponsor2');
    const us = [0, 1, 2, 3].map((i) => uv.getX(i));
    const vs = [0, 1, 2, 3].map((i) => uv.getY(i));
    expect(Math.min(...us)).toBeCloseTo(rect.u0);
    expect(Math.max(...us)).toBeCloseTo(rect.u1);
    expect(Math.min(...vs)).toBeCloseTo(rect.v0);
    expect(Math.max(...vs)).toBeCloseTo(rect.v1);
    // Bottom left, bottom right: the left corner has the smaller u, and it is the one at the viewer's left (-ax).
    const p = signGeometry(
      [{ quads: [quad({ row: 'sponsor2' })], posts: [] }],
      layout,
    ).getAttribute('position');
    expect(p.getX(0)).toBeLessThan(p.getX(1));
    expect(uv.getX(0)).toBeLessThan(uv.getX(1));
  });

  it('paints a post from the solid swatch', () => {
    const g = signGeometry([{ quads: [], posts: [post] }], layout);
    const uv = g.getAttribute('uv');
    const rect = rowUv(layout, 'post');
    for (let i = 0; i < uv.count; i++) {
      expect(uv.getY(i)).toBeGreaterThanOrEqual(rect.v0);
      expect(uv.getY(i)).toBeLessThanOrEqual(rect.v1);
    }
  });

  it('has a bounding sphere over everything it holds', () => {
    const g = signGeometry([{ quads: [quad()], posts: [post] }], layout);
    expect(g.boundingSphere!.radius).toBeGreaterThan(2);
  });

  it("winds every face of a post so it looks outward, away from the post's own middle", () => {
    const g = signGeometry([{ quads: [], posts: [post] }], layout);
    const at = (i: number): Vector3 =>
      new Vector3(
        g.getAttribute('position').getX(i),
        g.getAttribute('position').getY(i),
        g.getAttribute('position').getZ(i),
      );
    const middle = new Vector3(post.x, (post.y0 + post.y1) / 2, post.z);
    const index = g.index!;
    expect(index.count).toBe(30);
    for (let t = 0; t < index.count; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => at(index.getX(t + k)));
      const normal = b!.clone().sub(a!).cross(c!.clone().sub(a!));
      const centre = a!.clone().add(b!).add(c!).divideScalar(3);
      expect(normal.dot(centre.sub(middle)), `triangle ${t / 3}`).toBeGreaterThan(0);
    }
  });
});
