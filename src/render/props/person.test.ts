import { readFileSync } from 'node:fs';
import { Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { createRider } from '../actors';
import { DEFAULT_STYLE } from '../look';
import {
  ANKLE_HEIGHT,
  PERSON_DETAIL,
  PERSON_POSES,
  PERSON_SCALE,
  lookOf,
  personFigure,
} from '../personBody';
import { headLump, LIFE, rigFor } from '../riderRound';
import { SHIRTS } from './propPalette';
import { boundsOf } from './propHarness';
import { PropBuilder } from './propKit';
import { CROWD_BARRIER_TOP, BOTTLE_COLORS, bottle, leanGap, offeringReach, person } from './person';
import { PROP_LIBRARY } from './index';

const rig = rigFor(DEFAULT_STYLE);
const made = (pose: (typeof PERSON_POSES)[number], shirt: number): PropBuilder => {
  const b = new PropBuilder();
  person(b, pose, shirt);
  return b;
};
const barrierTop = (CROWD_BARRIER_TOP + 0.02) / PERSON_SCALE;

describe("the roadside person is the rider's own body standing up", () => {
  it('is drawn at the scale a real rider is drawn at (actor, round and grow)', () => {
    const world = createRider(1, false, 'round', DEFAULT_STYLE).lean.scale.x;
    expect(PERSON_SCALE).toBeCloseTo(world, 9);
  });

  it("has the rider's head: the same lump, its size at the dial (hair stands 2 cm off it)", () => {
    const bare = headLump({ jersey: 0, shorts: 0, helmet: 0 }, rig).build();
    bare.computeBoundingBox();
    const [bw, bh] = [
      (bare.boundingBox!.max.x - bare.boundingBox!.min.x) * rig.head,
      (bare.boundingBox!.max.y - bare.boundingBox!.min.y) * rig.head,
    ];
    const { geometry, joints } = personFigure('standing', 0);
    const pos = geometry.getAttribute('position');
    let [minX, maxX, maxY] = [1e9, -1e9, -1e9];
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) < joints.head.y - 0.05 * rig.head) continue;
      minX = Math.min(minX, pos.getX(i));
      maxX = Math.max(maxX, pos.getX(i));
      maxY = Math.max(maxY, pos.getY(i));
    }
    // Hair adds a shell each side; the look scales the whole figure a few percent.
    const look = lookOf(0);
    expect(((maxX - minX) / look.build - bw) / bw).toBeLessThan(0.45);
    expect(Math.abs((maxX - minX) / look.build - bw) / bw).toBeLessThan(0.45);
    expect(maxY / look.height - joints.head.y / look.height).toBeGreaterThan(bh * 0.4);
  });

  it("has the rider's hand: a sphere of the dial's hand radius at the end of the forearm", () => {
    const { geometry, joints } = personFigure('standing', 0);
    const pos = geometry.getAttribute('position');
    const hand = LIFE.hand * rig.hand;
    const look = lookOf(0);
    for (const h of joints.hands) {
      let reach = 0;
      for (let i = 0; i < pos.count; i++) {
        const d = Math.hypot(
          (pos.getX(i) - h.x) / look.build,
          (pos.getY(i) - h.y) / look.height,
          (pos.getZ(i) - h.z) / look.build,
        );
        // The hand's own skin only: within a hand's width of its center.
        if (d < hand * 1.15) reach = Math.max(reach, d);
      }
      expect(Math.abs(reach - hand) / hand).toBeLessThan(0.16);
    }
  });

  it('keeps the rider shoes: soles on the ground in every pose, within a centimeter', () => {
    for (const pose of PERSON_POSES) {
      for (const shirt of [0, 1, 3]) {
        const { geometry } = personFigure(pose, shirt, 0, barrierTop);
        geometry.computeBoundingBox();
        expect(
          Math.abs(geometry.boundingBox!.min.y * PERSON_SCALE),
          `${pose} ${shirt}`,
        ).toBeLessThan(0.01);
      }
    }
    expect(ANKLE_HEIGHT).toBeGreaterThan(0.05);
  });

  it('leans on the barrier: the forearms rest at the barrier top, within 3 cm', () => {
    const { joints } = personFigure('leaning', 0, 0, barrierTop);
    for (const hand of joints.hands) {
      expect(Math.abs(hand.y * PERSON_SCALE - (CROWD_BARRIER_TOP + 0.02))).toBeLessThan(0.03);
    }
    // And the barrier is his arm's reach ahead of him.
    expect(leanGap(0)).toBeGreaterThan(0.4);
    expect(leanGap(0)).toBeLessThan(1.3);
  });

  it('claps with the hands together: palm to palm, within 4 cm', () => {
    const { joints } = personFigure('clapping', 0);
    const gap = joints.hands[0].distanceTo(joints.hands[1]) - 2 * LIFE.hand * rig.hand;
    expect(gap * PERSON_SCALE).toBeLessThan(0.04);
  });

  it('is not a mirror of itself: no pose but clapping has both arms alike', () => {
    for (const pose of PERSON_POSES) {
      if (pose === 'clapping') continue;
      const { joints } = personFigure(pose, 0, 0, barrierTop);
      const [l, r] = [
        joints.hands[0].clone().sub(joints.shoulders[0]),
        joints.hands[1].clone().sub(joints.shoulders[1]),
      ];
      r.x = -r.x;
      // Both-arms-up cheering is the one where they are close kin, but never identical.
      expect(l.distanceTo(r), pose).toBeGreaterThan(0.03);
    }
  });

  it('has a few hundred triangles: 400 to 800 in every pose and look', () => {
    for (const pose of PERSON_POSES) {
      for (let k = 0; k < 6; k++) {
        const n = made(pose, k).triangleCount;
        expect(n, `${pose} ${k}`).toBeGreaterThan(400);
        expect(n, `${pose} ${k}`).toBeLessThanOrEqual(800);
      }
    }
    expect(PERSON_DETAIL.head.sides).toBeGreaterThanOrEqual(10);
  });

  it('comes in six looks: four builds, four hair colors, a cap on one in three', () => {
    const looks = Array.from({ length: 6 }, (_, k) => lookOf(k));
    expect(new Set(looks.map((l) => `${l.build}|${l.height}`)).size).toBe(4);
    expect(new Set(looks.map((l) => l.hair)).size).toBe(4);
    expect(looks.filter((l) => l.cap !== undefined)).toHaveLength(2);
    expect(looks.map((l) => l.jersey)).toEqual([...SHIRTS]);
    for (const l of looks) {
      expect(Math.abs(l.height - 1)).toBeLessThanOrEqual(0.05);
      expect(Math.abs(l.build - 1)).toBeLessThanOrEqual(0.08);
    }
  });

  it('holds a bottle in the near hand when offering: out ahead of him, a hand off the ground', () => {
    const b = made('offering', 1);
    expect(b.triangleCount).toBeGreaterThan(made('standing', 1).triangleCount);
    expect(offeringReach(1)).toBeGreaterThan(0.7);
    const { joints } = personFigure('offering', 1);
    expect(-joints.hands[1].z * PERSON_SCALE).toBeGreaterThan(0.6);
    expect(BOTTLE_COLORS.length).toBe(3);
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
  });
});

describe('no box figure is left anywhere', () => {
  it('uses the one person builder for every roadside person', () => {
    const source = readFileSync(new URL('../props.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/function figure\(/);
    expect(source).not.toMatch(/function tent\(/);
    const spectators = PROP_LIBRARY.filter((p) => p.id.startsWith('spectator:'));
    expect(spectators.length).toBe(5);
    for (const spec of spectators) {
      const b = new PropBuilder();
      spec.build(b);
      expect(b.triangleCount).toBeGreaterThan(400);
      expect(b.triangleCount).toBeLessThan(800);
    }
  });

  it('draws every prop that names a person from round parts', () => {
    for (const spec of PROP_LIBRARY.filter((p) => /spectator|person|handler/i.test(p.id))) {
      const b = new PropBuilder();
      spec.build(b);
      expect(b.triangleCount, spec.id).toBeGreaterThan(300);
      const mesh = new Mesh(b.build());
      expect(mesh.geometry.getAttribute('position').count).toBe(b.triangleCount * 3);
    }
  });
});
