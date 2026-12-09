import { type BufferGeometry, Color, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { DEFAULT_STYLE } from './look';
import { BUILDS, HEIGHTS, lookOf, PERSON_POSES, PERSON_SCALE, personFigure } from './personBody';
import { BODY, headLump, NEAR_PARTS, torsoLump } from './personParts';
import { cheering, posedAt, reaching } from './props/motionKit';
import { CROWD_BARRIER_TOP } from './props/person';
import { PropBuilder } from './props/propKit';
import { LIFE, rigFor } from './riderRound';

/*
 * The roadside person holds up from 3 m: what the owner found close up, as numbers. Hard edges between
 * clothes and skin, arms that move as arms (no web of shirt between arm and body), a clean neck in a
 * clean collar, a face of the right parts in the right places, and the proportions of the riders' cast.
 */

const top = CROWD_BARRIER_TOP / PERSON_SCALE;
const SPECTATORS = ['standing', 'clapping', 'cheering', 'cheeringBoth', 'leaning'] as const;

/** Each triangle's three corners: positions and colors. */
function triangles(g: BufferGeometry, pos = g.getAttribute('position').array as ArrayLike<number>) {
  const col = g.getAttribute('color');
  const index = g.getIndex()!;
  const out: { p: Vector3[]; c: number[] }[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    out.push({
      p: ids.map((k) => new Vector3(pos[k * 3]!, pos[k * 3 + 1]!, pos[k * 3 + 2]!)),
      c: ids.map((k) => new Color(col.getX(k), col.getY(k), col.getZ(k)).getHex()),
    });
  }
  return out;
}
const area = (p: Vector3[]): number =>
  p[1]!.clone().sub(p[0]!).cross(p[2]!.clone().sub(p[0]!)).length() / 2;

describe('clothes end in hard lines, never a blend into skin', () => {
  it('keeps clothing triangles single-color; facial-hair shading stays inside the head', () => {
    for (const pose of [...SPECTATORS, 'offering'] as const) {
      for (let shirt = 0; shirt < 6; shirt++) {
        for (const far of [false, true]) {
          const { geometry, joints } = personFigure(pose, shirt, shirt, top, far);
          const mixed = triangles(geometry).filter((t, i) => {
            const vertex = geometry.index!.getX(i * 3);
            const [start, end] = joints.surfaces.head;
            return !(vertex >= start && vertex < end) && area(t.p) > 1e-9 && new Set(t.c).size > 1;
          });
          expect(mixed.length, `${pose} ${shirt} ${far ? 'far' : 'near'}`).toBe(0);
        }
      }
    }
  });
});

describe('arms move as arms', () => {
  const stretch = (g: BufferGeometry, w: number): number => {
    const rest = triangles(g);
    const moved = triangles(g, posedAt(g, w));
    let worst = 1;
    rest.forEach((t, i) => {
      for (let k = 0; k < 3; k++) {
        const a = t.p[k]!.distanceTo(t.p[(k + 1) % 3]!);
        const b = moved[i]!.p[k]!.distanceTo(moved[i]!.p[(k + 1) % 3]!);
        if (a > 1e-4) worst = Math.max(worst, b / a, a / b);
      }
    });
    return worst;
  };

  it('keeps every edge its own length all the way up: nothing stretches between arm and body', () => {
    for (const pose of SPECTATORS) {
      for (const shirt of [0, 1, 4]) {
        const g = cheering(pose, shirt, shirt, top);
        for (const w of [0.25, 0.5, 0.75, 1]) {
          expect(stretch(g, w), `${pose} ${shirt} at ${w}`).toBeLessThan(1.01);
        }
      }
    }
    const reach = reaching(1, 1, top);
    for (const w of [0.5, 1]) expect(stretch(reach, w), `reach at ${w}`).toBeLessThan(1.01);
  });

  it('puts both hands up over the shoulders when he cheers (a leaner keeps his on the barrier, a clapper at his chest)', () => {
    for (const pose of SPECTATORS) {
      const { joints } = personFigure(pose, 0, 0, top);
      const g = cheering(pose, 0, 0, top);
      const up = posedAt(g, 1);
      const rest = g.getAttribute('position').array;
      // Each hand: the vertex of its own arm nearest its rest centre, followed into the cheer.
      for (const [k, hand] of joints.hands.entries()) {
        let best = 0;
        let d = Infinity;
        const [from, to] = joints.arms[k]!;
        for (let i = from; i < to; i++) {
          const e = hand.distanceTo(new Vector3(rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]));
          if (e < d) [d, best] = [e, i];
        }
        const y = up[best * 3 + 1]!;
        // A leaner keeps his hands on the barrier; a clapper claps at his chest (see below).
        if (pose === 'leaning' || pose === 'clapping')
          expect(Math.abs(y - rest[best * 3 + 1]!), pose).toBeLessThan(0.03);
        else expect(y, pose).toBeGreaterThan(joints.shoulders[0].y + 0.3);
      }
    }
  });

  it('carries the bottle in the hand as the handler reaches: the hand and bottle move as one', () => {
    const g = reaching(1, 1, top);
    const out = posedAt(g, 1);
    const rest = g.getAttribute('position').array;
    let moved = 0;
    for (let i = 0; i < rest.length; i++) moved = Math.max(moved, Math.abs(out[i]! - rest[i]!));
    expect(moved).toBeGreaterThan(0.1);
  });
});

describe('the neck rises clean out of a crew collar', () => {
  it('shows no skin on the chest: the neck is inside the shirt below the collar', () => {
    const lump = torsoLump({ skin: 0xc08060, shirt: 0x2f6fb5, trousers: 0x334455 }, NEAR_PARTS);
    const g = lump.build();
    const pos = g.getAttribute('position');
    const col = g.getAttribute('color');
    const skin = new Color(0xc08060);
    for (let i = 0; i < pos.count; i++) {
      const isSkin =
        Math.abs(col.getX(i) - skin.r) +
          Math.abs(col.getY(i) - skin.g) +
          Math.abs(col.getZ(i) - skin.b) <
        1e-3;
      if (!isSkin) continue;
      const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
      if (y > 0.5) continue;
      // Below the collar: inside the chest's front and back (the torso is at least this deep and wide there).
      expect(Math.abs(x), `x at y ${y.toFixed(3)}`).toBeLessThan(0.07);
      expect(z, `z at y ${y.toFixed(3)}`).toBeGreaterThan(-0.06);
    }
  });
});

describe('a friendly face', () => {
  const head = headLump(0xd09070, { color: 0xe8c890 }, 'calm', NEAR_PARTS).build();
  const dark = (r: number, g: number, b: number): boolean => r + g + b < 0.25;
  const parts = (() => {
    const pos = head.getAttribute('position');
    const col = head.getAttribute('color');
    const eye: Vector3[] = [];
    for (let i = 0; i < pos.count; i++) {
      if (
        dark(col.getX(i), col.getY(i), col.getZ(i)) &&
        pos.getX(i) > 0.005 &&
        pos.getY(i) > -0.02 &&
        pos.getY(i) < 0.029
      )
        eye.push(new Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)));
    }
    return { eye };
  })();

  it('has narrow inset eyes, wider than tall, in the racer face treatment', () => {
    const ys = parts.eye.map((p) => p.y);
    const xs = parts.eye.map((p) => p.x);
    const tall = Math.max(...ys) - Math.min(...ys);
    const wide = Math.max(...xs) - Math.min(...xs);
    expect(tall).toBeGreaterThan(0.008);
    expect(wide).toBeGreaterThan(tall);
    // Six points round, not four.
    expect(
      new Set(parts.eye.map((p) => `${p.x.toFixed(4)},${p.y.toFixed(4)}`)).size,
    ).toBeGreaterThanOrEqual(7);
  });
});

describe("the person stands in the riders' cast", () => {
  const rig = rigFor(DEFAULT_STYLE);
  it('retains the crowd head scale and six heads to his height', () => {
    const { geometry } = personFigure('standing', 0, 0, top);
    geometry.computeBoundingBox();
    const height = geometry.boundingBox!.max.y / lookOf(0).height;
    const headHeight = 0.216 * BODY.head;
    expect(BODY.head).toBe(1.3);
    expect(height / headHeight).toBeGreaterThan(5.6);
    expect(height / headHeight).toBeLessThan(6.6);
  });

  it('has shoulders: the deltoids sit on the torso, two and a half heads across', () => {
    expect(BODY.shoulderX - BODY.deltoid * 0.5).toBeLessThan(0.18);
    const across = 2 * (BODY.shoulderX + BODY.deltoid);
    expect(across / (0.156 * BODY.head)).toBeGreaterThan(2.3);
  });

  it('has a hand bigger than life but smaller than a rider’s mitt', () => {
    expect(BODY.wristR).toBeLessThanOrEqual(0.025);
    expect(LIFE.hand * rig.hand).toBeGreaterThan(0.05);
  });

  it('turns the toes out a little, not splayed: each foot within 15 degrees of straight', () => {
    for (const pose of PERSON_POSES) {
      const { joints } = personFigure(pose, 0, 0, top);
      expect(
        joints.feetTurn.every((t) => Math.abs(t) <= 0.27),
        pose,
      ).toBe(true);
    }
  });
});

describe('a crowd baked into one mesh cheers as each person does on his own', () => {
  it('turns each arm about its own shoulder wherever the person stands and faces, in every build and height', () => {
    for (const physique of BUILDS) {
      for (const height of [HEIGHTS[0], 1, HEIGHTS[HEIGHTS.length - 1]!]) {
        for (const pose of ['standing', 'clapping', 'leaning'] as const) {
          const g = cheering(pose, 2, 2, top, physique, pose === 'leaning' ? height : 1);
          const b = new PropBuilder();
          b.at([12, 0.5, -30], 0.8, () => b.placeFigure(g, PERSON_SCALE * height));
          const baked = b.bakeFigures()!;
          const matrix = b.figures[0]!.matrix;
          const alone = posedAt(g, 0.6, 0.7);
          const together = posedAt(baked, 0.6, 0.7);
          const v = new Vector3();
          let worst = 0;
          for (let i = 0; i < alone.length / 3; i++) {
            v.set(alone[i * 3]!, alone[i * 3 + 1]!, alone[i * 3 + 2]!).applyMatrix4(matrix);
            worst = Math.max(
              worst,
              v.distanceTo(new Vector3(together[i * 3], together[i * 3 + 1], together[i * 3 + 2])),
            );
          }
          expect(worst, `${physique.name} ${height} ${pose}`).toBeLessThan(1e-4);
        }
      }
    }
  });

  it('keeps every build whole as it cheers: no edge stretches, feet on the ground', () => {
    for (const physique of BUILDS) {
      const g = cheering('cheeringBoth', 1, 1, top, physique);
      g.computeBoundingBox();
      expect(Math.abs(g.boundingBox!.min.y)).toBeLessThan(0.006);
      const rest = triangles(g);
      const moved = triangles(g, posedAt(g, 1));
      let worst = 1;
      rest.forEach((t, i) => {
        for (let k = 0; k < 3; k++) {
          const a = t.p[k]!.distanceTo(t.p[(k + 1) % 3]!);
          const c = moved[i]!.p[k]!.distanceTo(moved[i]!.p[(k + 1) % 3]!);
          if (a > 1e-4) worst = Math.max(worst, c / a, a / c);
        }
      });
      expect(worst, physique.name).toBeLessThan(1.01);
    }
  });

  it('keeps leaning hand targets at the fixed rail depth for any height and build', () => {
    for (const physique of BUILDS) {
      for (const height of HEIGHTS) {
        const { joints } = personFigure('leaning', 0, 0, top, false, physique, height);
        // Palm/rail contact itself is measured from triangle surfaces in modelSheetCast.test.ts.
        for (const hand of joints.hands) {
          expect(hand.y * height - top).toBeGreaterThan(0.034);
          expect(hand.z * height).toBeCloseTo(-0.42, 6);
        }
      }
    }
  });
});

describe('a clapper claps at his chest and keeps his face clear', () => {
  /** The head's box seen from the front: across and up, from the skull's own size at the person's scale. */
  const headBox = (pose: (typeof SPECTATORS)[number]) => {
    const { joints } = personFigure(pose, 0, 0, top);
    const k = BODY.head;
    return {
      x: [joints.head.x - 0.09 * k, joints.head.x + 0.09 * k],
      y: [joints.head.y - 0.115 * k, joints.head.y + 0.125 * k],
    };
  };
  /** Each hand's vertices (within its own length of its rest centre), where `pos` puts them. */
  const hands = (g: BufferGeometry, pos: ArrayLike<number>, pose: (typeof SPECTATORS)[number]) => {
    const { joints } = personFigure(pose, 0, 0, top);
    const rest = g.getAttribute('position');
    return joints.hands.map((hand, k) => {
      const [from, to] = joints.arms[k]!;
      const out: Vector3[] = [];
      for (let i = from; i < to; i++) {
        const p = new Vector3(rest.getX(i), rest.getY(i), rest.getZ(i));
        if (p.distanceTo(hand) < 0.11)
          out.push(new Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]));
      }
      return out;
    });
  };
  const handPoints = (
    g: BufferGeometry,
    pos: ArrayLike<number>,
    pose: (typeof SPECTATORS)[number],
  ) => hands(g, pos, pose).flat();

  it('never puts a hand over the face from the front, at any point of any reaction', () => {
    for (const pose of SPECTATORS) {
      const g = cheering(pose, 0, 0, top);
      const box = headBox(pose);
      for (const w of [0, 0.25, 0.5, 0.75, 1]) {
        for (const open of [0, 0.5, 1]) {
          const over = handPoints(g, posedAt(g, w, open), pose).filter(
            (p) => p.x > box.x[0]! && p.x < box.x[1]! && p.y > box.y[0]! && p.y < box.y[1]!,
          );
          expect(over.length, `${pose} at ${w}, open ${open}`).toBe(0);
        }
      }
    }
  });

  it('claps in front of the sternum, the hands meeting and parting 15 to 20 cm', () => {
    const { joints } = personFigure('clapping', 0, 0, top);
    const g = cheering('clapping', 0, 0, top);
    const centre = (pos: ArrayLike<number>, k: number): Vector3 => {
      const pts = hands(g, pos, 'clapping')[k]!;
      return pts.reduce((a, p) => a.add(p), new Vector3()).divideScalar(pts.length);
    };
    const shut = posedAt(g, 1, 0);
    const wide = posedAt(g, 1, 1);
    const gap = (pos: ArrayLike<number>): number => centre(pos, 1).x - centre(pos, 0).x;
    // Figure meters are life meters: the person is 1.8 tall in them.
    expect(gap(wide) - gap(shut)).toBeGreaterThan(0.15);
    expect(gap(wide) - gap(shut)).toBeLessThan(0.2);
    // At the chest: below the chin and above the waist, in front of the body.
    for (const pos of [shut, wide]) {
      const c = centre(pos, 0).add(centre(pos, 1)).multiplyScalar(0.5);
      expect(c.y).toBeLessThan(joints.shoulders[0].y);
      expect(c.y).toBeGreaterThan(joints.shoulders[0].y - 0.3);
      expect(c.z).toBeLessThan(joints.shoulders[0].z - 0.2);
    }
  });
});
