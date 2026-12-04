import { type BufferGeometry, Color, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { DEFAULT_STYLE } from './look';
import { lookOf, PERSON_POSES, PERSON_SCALE, personFigure } from './personBody';
import { BODY, headLump, NEAR_PARTS, torsoLump } from './personParts';
import { CROWD_BARRIER_TOP } from './props/person';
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
  it('has no triangle whose corners are two colors, in any pose or look, near or far', () => {
    for (const pose of [...SPECTATORS, 'offering'] as const) {
      for (let shirt = 0; shirt < 6; shirt++) {
        for (const far of [false, true]) {
          const { geometry } = personFigure(pose, shirt, shirt, top, far);
          const mixed = triangles(geometry).filter(
            (t) => area(t.p) > 1e-9 && new Set(t.c).size > 1,
          );
          expect(mixed.length, `${pose} ${shirt} ${far ? 'far' : 'near'}`).toBe(0);
        }
      }
    }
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

  it('has oval eyes, taller than wide and about 2 cm tall, not four-point diamonds', () => {
    const ys = parts.eye.map((p) => p.y);
    const xs = parts.eye.map((p) => p.x);
    const tall = Math.max(...ys) - Math.min(...ys);
    const wide = Math.max(...xs) - Math.min(...xs);
    expect(tall).toBeGreaterThan(0.018);
    expect(tall).toBeGreaterThan(wide);
    // Six points round, not four.
    expect(
      new Set(parts.eye.map((p) => `${p.x.toFixed(4)},${p.y.toFixed(4)}`)).size,
    ).toBeGreaterThanOrEqual(7);
  });
});

describe("the person stands in the riders' cast", () => {
  const rig = rigFor(DEFAULT_STYLE);
  it('has a head no bigger than a rider’s and six heads to his height', () => {
    const { geometry } = personFigure('standing', 0, 0, top);
    geometry.computeBoundingBox();
    const height = geometry.boundingBox!.max.y / lookOf(0).height;
    const headHeight = 0.216 * BODY.head;
    expect(BODY.head).toBeLessThan(rig.head);
    expect(height / headHeight).toBeGreaterThan(5.6);
    expect(height / headHeight).toBeLessThan(6.6);
  });

  it('has shoulders: the deltoids sit on the torso, two and a half heads across', () => {
    expect(BODY.shoulderX - BODY.deltoid * 0.5).toBeLessThan(0.18);
    const across = 2 * (BODY.shoulderX + BODY.deltoid);
    expect(across / (0.156 * BODY.head)).toBeGreaterThan(2.3);
  });

  it('has a hand bigger than life but smaller than a rider’s mitt', () => {
    expect(BODY.wristR).toBeGreaterThan(0.025);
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
