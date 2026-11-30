import { describe, expect, it } from 'vitest';
import { addFenceRun, POST_GAP } from './fenceRun';
import { PropBuilder } from './props/propKit';

const build = (length: number) => {
  const b = new PropBuilder();
  addFenceRun(b, length);
  const g = b.build();
  g.computeBoundingBox();
  return { b, box: g.boundingBox! };
};

describe('the long fence run', () => {
  it('is 3 to 4 triangles a metre: a third of the library panel', () => {
    const { b } = build(18);
    expect(b.triangleCount / 18).toBeLessThan(4.2);
    expect(b.triangleCount / 18).toBeGreaterThan(2);
  });

  it('runs its length along +z, 1.2 m high, standing on the ground', () => {
    const { box } = build(18);
    expect(box.min.z).toBeCloseTo(-0.07, 1);
    expect(box.max.z).toBeCloseTo(18.07, 1);
    expect(box.max.y).toBeCloseTo(1.2, 5);
    expect(box.min.y).toBeCloseTo(0, 5);
  });

  it('has a post every 4.5 m', () => {
    expect(POST_GAP).toBe(4.5);
    const six = build(18).b.triangleCount;
    const nine = build(9).b.triangleCount;
    // Two more posts' worth of triangles for the extra 9 m.
    expect(six - nine).toBeGreaterThanOrEqual(2 * 10);
  });

  it('is the same every time', () => {
    const a = Array.from(build(18).b.build().getAttribute('position').array);
    const c = Array.from(build(18).b.build().getAttribute('position').array);
    expect(a).toEqual(c);
  });
});
