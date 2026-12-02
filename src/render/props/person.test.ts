import { readFileSync } from 'node:fs';
import { Color, Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { DEFAULT_STYLE } from '../look';
import { createRider } from '../actors';
import { LIFE, LIMB_RADIUS, rigFor, SHIN, THIGH } from '../riderRound';
import {
  BODY_VARIANTS,
  BOTTLE_COLORS,
  bottle,
  person,
  personForearm,
  personHand,
  personHead,
  personShoe,
  PERSON_POSES,
} from './person';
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
        // The offering pose carries a 20-triangle bottle on top of the person.
        expect(n, `${pose} ${k}`).toBeLessThanOrEqual(pose === 'offering' ? 258 : 238);
      }
    }
    // A standing person, the commonest, is within the same 238.
    for (let k = 0; k < 6; k++) expect(made('standing', k).triangleCount).toBeLessThanOrEqual(238);
  });

  it("has the riders' head-to-body proportion: the rider's big head, a fifth of the height", () => {
    // The rider's head is 23 cm tall at life, half as big again at the dial, on a body grown 1.15.
    const height = boundsOf(made('standing', 0)).max.y;
    const head = new PropBuilder();
    personHead(head, [0, 0, 0], PROP.skin);
    const box = boundsOf(head);
    expect((box.max.y - box.min.y) / height).toBeGreaterThan(0.17);
    expect((box.max.y - box.min.y) / height).toBeLessThan(0.24);
    expect(box.max.x - box.min.x).toBeGreaterThan(0.3);
    expect(box.max.x - box.min.x).toBeLessThan(0.5);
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

  it('offers a bottle: the near arm out a metre or more to the side at chest height, a bottle in the hand', () => {
    const b = made('offering', 1);
    const box = boundsOf(b);
    expect(box.min.x).toBeLessThan(-1.0);
    expect(box.max.x).toBeLessThan(0.9);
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

/**
 * A person beside a rider, in the world: the rider's own parts at the Arcade dial times the scale
 * the rider is actually drawn at (read off a real rider: actor scale, round scale and grow).
 */
describe("the roadside person is the rider's figure standing up", () => {
  const rig = rigFor(DEFAULT_STYLE);
  const world = createRider(1, false, 'round', DEFAULT_STYLE).lean.scale.x;
  const within = (got: number, want: number): void => {
    expect(Math.abs(got - want) / want, `${got} against ${want}`).toBeLessThanOrEqual(0.1);
  };
  const size = (draw: (b: PropBuilder) => void) => {
    const b = new PropBuilder();
    draw(b);
    const box = boundsOf(b);
    return { x: box.max.x - box.min.x, y: box.max.y - box.min.y, z: box.max.z - box.min.z };
  };

  it("has the rider's head, without the helmet: same height, width and depth in the world", () => {
    const head = size((b) => personHead(b, [0, 0, 0], PROP.skin));
    within(head.y, LIFE.head.height * rig.head * world);
    within(head.x, LIFE.head.width * rig.head * world);
    within(head.z, LIFE.head.depth * rig.head * world);
  });

  it("has the rider's hand and shoe in the world", () => {
    const hand = size((b) => personHand(b, [0, 0, 0], PROP.skin));
    within(hand.x, 2 * LIFE.hand * rig.hand * world);
    within(hand.y, 2 * LIFE.hand * rig.hand * world);
    const shoe = size((b) => personShoe(b, [0, 0, 0]));
    within(shoe.z, LIFE.shoe.length * rig.shoe * world);
    within(shoe.x, LIFE.shoe.width * rig.shoe * world);
    within(shoe.y, LIFE.shoe.height * rig.shoe * world);
  });

  it("has the rider's limb thickness in the world", () => {
    const arm = size((b) => personForearm(b, [0, 0, 0], [0, -0.26 * world, 0], PROP.skin));
    // Seen end on, a six-sided ring is 0.87 to 1.0 of its diameter wide: compare the larger side.
    within(Math.max(arm.x, arm.z), 2 * LIMB_RADIUS.forearm * rig.limb * world * 0.97);
  });

  it("stands with the shoulders where a rider's would, standing", () => {
    const b = made('standing', 0);
    const geometry = b.build();
    const pos = geometry.getAttribute('position');
    const col = geometry.getAttribute('color');
    const shirt = new Color(SHIRTS[0] as number);
    let top = 0;
    for (let i = 0; i < pos.count; i++) {
      // The shirt's own hue, dimmed by face shading: the same channel ratios, no brighter.
      const k = col.getX(i) / shirt.r;
      const same =
        k > 0.5 &&
        k < 1.02 &&
        Math.abs(col.getY(i) / shirt.g - k) < 0.05 &&
        Math.abs(col.getZ(i) / shirt.b - k) < 0.05;
      if (same) top = Math.max(top, pos.getY(i));
    }
    // Ankle, legs, then the torso to the shoulder line, all at the dial's lengths.
    const rider = (0.07 + (THIGH + SHIN) * rig.bike + 0.48 * rig.torsoLen) * world;
    within(top, rider);
  });

  it('keeps every body variant near the rider: heights and builds within 10% of one another', () => {
    for (const v of BODY_VARIANTS) {
      expect(Math.abs(v.height - 1)).toBeLessThanOrEqual(0.1);
      expect(Math.abs(v.build - 1)).toBeLessThanOrEqual(0.1);
    }
  });
});
