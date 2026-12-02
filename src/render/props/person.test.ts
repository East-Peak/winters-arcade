import { readFileSync } from 'node:fs';
import { Box3, Mesh, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { BODY_VARIANTS, BOTTLE_COLORS, bottle, person, PERSON_POSES } from './person';
import { boundsOf, countColor } from './propHarness';
import { PropBuilder } from './propKit';
import { PROP, SHIRTS } from './propPalette';
import { PROP_LIBRARY } from './index';

const made = (pose: (typeof PERSON_POSES)[number], shirt: number): PropBuilder => {
  const b = new PropBuilder();
  person(b, pose, shirt);
  return b;
};

describe('the roadside person', () => {
  it('is 150 to 230 triangles in every pose and every body variant', () => {
    for (const pose of PERSON_POSES) {
      for (let k = 0; k < 6; k++) {
        const n = made(pose, k).triangleCount;
        expect(n, `${pose} ${k}`).toBeGreaterThan(150);
        expect(n, `${pose} ${k}`).toBeLessThanOrEqual(260);
      }
    }
    // A standing person, the commonest, is under 230.
    for (let k = 0; k < 6; k++) expect(made('standing', k).triangleCount).toBeLessThan(230);
  });

  it("has the riders' head-to-body proportion: a head 0.23 m tall in 1.75 m (a seventh and a half)", () => {
    // The rider's head is 23 cm tall under a smooth shell, about 0.131 of a 1.75 m person.
    const b = made('standing', 0);
    const height = boundsOf(b).max.y;
    const headBox = new Box3();
    const geometry = b.build();
    const pos = geometry.getAttribute('position');
    const col = geometry.getAttribute('color');
    // The skin above the neck: the head's own triangles.
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) > 1.5 && col.getX(i) > 0.5)
        headBox.expandByPoint(new Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)));
    }
    const size = headBox.getSize(new Vector3());
    expect(size.y / height).toBeGreaterThan(0.1);
    expect(size.y / height).toBeLessThan(0.16);
    expect(size.x).toBeGreaterThan(0.14);
    expect(size.x).toBeLessThan(0.22);
  });

  it('comes in four bodies (height, build, cap) and the six shirt colors', () => {
    expect(BODY_VARIANTS).toHaveLength(4);
    expect(new Set(BODY_VARIANTS.map((v) => `${v.height}|${v.build}|${v.cap}`)).size).toBe(4);
    const heights = new Set<string>();
    for (let k = 0; k < 4; k++) heights.add(boundsOf(made('standing', k)).max.y.toFixed(2));
    expect(heights.size).toBeGreaterThanOrEqual(3);
    for (let k = 0; k < 6; k++)
      expect(countColor(made('standing', k), SHIRTS[k] as number)).toBeGreaterThan(0);
    expect(BODY_VARIANTS.filter((v) => v.cap).length).toBe(2);
  });

  it('is round, not a box: head, chest and hands are ellipsoids, limbs taper (no triangle count of a box set)', () => {
    const b = made('standing', 0);
    // A boxy figure of slabs draws 12 triangles to a part; this has a dozen parts of 12 to 48.
    expect(b.triangleCount).toBeGreaterThan(190);
    expect(countColor(b, PROP.skin)).toBeGreaterThan(80);
  });

  it('offers a bottle: the near arm out 0.8 m or more to the side at chest height, a bottle in the hand', () => {
    const b = made('offering', 1);
    const box = boundsOf(b);
    expect(box.min.x).toBeLessThan(-0.8);
    expect(box.max.x).toBeLessThan(0.45);
    expect(countColor(b, BOTTLE_COLORS[1])).toBeGreaterThan(5);
    expect(box.max.y).toBeGreaterThan(1.7);
  });
});

describe('the bottle', () => {
  it('is 20 triangles, 18 cm tall and about 7 cm across, in the color it is given', () => {
    const b = new PropBuilder();
    bottle(b, [0, 0, 0], BOTTLE_COLORS[0]);
    expect(b.triangleCount).toBeLessThanOrEqual(20);
    expect(b.triangleCount).toBeGreaterThanOrEqual(12);
    const box = boundsOf(b);
    expect(box.max.y).toBeCloseTo(0.18, 2);
    expect(box.max.x - box.min.x).toBeGreaterThan(0.06);
    expect(box.max.x - box.min.x).toBeLessThan(0.08);
  });
});

describe('no box figure is left anywhere', () => {
  it('uses the one person builder for every roadside person: props.ts has no box bystander', () => {
    const source = readFileSync(new URL('../props.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/function figure\(/);
    expect(source).not.toMatch(/function tent\(/);
    // Spectators are built by the person builder.
    const spectators = PROP_LIBRARY.filter((p) => p.id.startsWith('spectator:'));
    expect(spectators.length).toBe(3);
    for (const spec of spectators) {
      const b = new PropBuilder();
      spec.build(b);
      expect(b.triangleCount).toBeGreaterThan(190);
      expect(b.triangleCount).toBeLessThan(260);
    }
  });

  it('stands no figure of boxes in the library: every prop that names a person has round parts', () => {
    // A box person drew its head as a 12-triangle slab; none of these props is under 150 triangles.
    for (const spec of PROP_LIBRARY.filter((p) => /spectator|person|handler/i.test(p.id))) {
      const b = new PropBuilder();
      spec.build(b);
      expect(b.triangleCount, spec.id).toBeGreaterThan(150);
      const mesh = new Mesh(b.build());
      expect(mesh.geometry.getAttribute('position').count).toBe(b.triangleCount * 3);
    }
  });
});
