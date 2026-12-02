import { blobRings, Lump, tubeRings, type V3 } from '../lump';
import { shade } from '../riderRound';
import { PALETTE } from '../palette';
import { rbox } from '../vehicleKit';
import { PROP } from './propPalette';

/*
 * The things along the roadside that are round or domed, built like the riders' kit (smooth lofts,
 * one indexed lump each, the riders' material): fence posts with rounded caps, steel guardrail posts,
 * hay bales with twine, and the mailbox cluster. Each has a near model and a cheap far one; the built
 * parts (wire, boards, the W-beam, signs) stay crisp in the flat builder.
 */

function tube(lump: Lump, a: V3, b: V3, r: number, color: number, sides = 6): void {
  lump.loft(
    tubeRings(a, b, [
      { t: 0, r, color },
      { t: 1, r, color },
    ]),
    sides,
  );
}

/** A fence post of 1.2 m: weathered wood, round, a little thicker at the foot, with a domed cap. */
export function wirePostLump(near = true): Lump {
  const lump = new Lump();
  const wood = PROP.postWeathered;
  const ring = (y: number, r: number, c = wood) => ({
    c: [0, y, 0] as V3,
    u: [r, 0, 0] as V3,
    v: [0, 0, r] as V3,
    color: c,
  });
  lump.loft(
    near
      ? [
          ring(0, 0),
          ring(0.005, 0.055),
          ring(0.5, 0.048),
          ring(1.1, 0.04),
          ring(1.17, 0.036),
          ring(1.2, 0),
        ]
      : [ring(0, 0), ring(0.01, 0.05), ring(1.18, 0.04), ring(1.2, 0)],
    near ? 7 : 4,
  );
  return lump;
}

/** A steel guardrail post of 0.8 m: a round section with a rounded cap and a base plate. */
export function steelPostLump(near = true): Lump {
  const lump = new Lump();
  const steel = PROP.steelDark;
  const ring = (y: number, r: number) => ({
    c: [0, y, 0] as V3,
    u: [r, 0, 0] as V3,
    v: [0, 0, r] as V3,
    color: steel,
  });
  lump.loft(
    near
      ? [
          ring(0, 0),
          ring(0.004, 0.09),
          ring(0.03, 0.045),
          ring(0.76, 0.043),
          ring(0.8, 0.03),
          ring(0.81, 0),
        ]
      : [ring(0, 0), ring(0.01, 0.06), ring(0.8, 0.045), ring(0.81, 0)],
    near ? 6 : 4,
  );
  return lump;
}

/** A hay bale, 1 m by 0.5 by 0.5: rounded corners, two bands of twine round it. */
export function baleLump(near = true): Lump {
  const lump = new Lump();
  rbox(lump, [0, 0, 0], [0.5, 0.25, 0.25], PALETTE.hay, {
    bevel: near ? 0.08 : 0.04,
    sides: near ? 8 : 4,
    lite: !near,
  });
  if (near) {
    const twine = shade(PALETTE.hay, 0.55);
    for (const x of [-0.2, 0.2]) {
      // A band round the bale: a thin rounded ring a hair bigger than it, across its width.
      rbox(lump, [x, 0, 0], [0.012, 0.257, 0.257], twine, { bevel: 0.01, sides: 8, e: 0.35 });
    }
  }
  return lump;
}

const MAILBOX = [0x2f4f7a, 0x9aa09c, 0x1d1d20, 0xb53d31] as const;

/**
 * Four rural mailboxes on a beam on one leaning post, in life metres: domed boxes with a flag each
 * (the first and third up) and a newspaper tube on the post. The boxes' front is z = 0.23.
 */
export function mailboxClusterLump(near = true): Lump {
  const lump = new Lump();
  tube(lump, [0, 0, -0.07], [0.03, 1.0, -0.07], 0.04, PROP.postWood, near ? 6 : 4);
  tube(lump, [-0.72, 1.04, -0.07], [0.72, 1.04, -0.07], 0.045, PROP.postWood, near ? 6 : 4);
  MAILBOX.forEach((color, i) => {
    const x = -0.51 + i * 0.34;
    const [z0, z1] = [-0.17, 0.23];
    // The domed box: a flat floor and a round top, lofted along its length.
    const shape = (a: number): readonly [number, number] => [
      Math.cos(a),
      Math.sin(a) >= 0 ? Math.sin(a) : Math.sin(a) * 0.25,
    ];
    const ring = (z: number, k: number) => ({
      c: [x, 1.17, z] as V3,
      u: [0.1 * k, 0, 0] as V3,
      v: [0, 0.13 * k, 0] as V3,
      color,
      shape,
    });
    lump.loft(
      near
        ? [ring(z0, 0), ring(z0 + 0.012, 1), ring(z1 - 0.012, 1), ring(z1, 0)]
        : [ring(z0, 0), ring(z0 + 0.02, 1), ring(z1 - 0.02, 1), ring(z1, 0)],
      near ? 8 : 4,
    );
    if (near) {
      // The flag on the side: a thin arm, up for two of them, with a red tab.
      const up = i % 2 === 0;
      const base: V3 = [x + 0.105, 1.18, 0.02];
      const tip: V3 = up ? [x + 0.105, 1.36, 0.02] : [x + 0.105, 1.19, 0.14];
      tube(lump, base, tip, 0.008, 0x3a3d42, 4);
      lump.patch(
        up
          ? [
              [
                [tip[0], tip[1] - 0.07, tip[2]],
                [tip[0], tip[1] - 0.07, tip[2] + 0.1],
              ],
              [
                [tip[0], tip[1], tip[2]],
                [tip[0], tip[1], tip[2] + 0.1],
              ],
            ]
          : [
              [
                [tip[0], tip[1], tip[2] - 0.1],
                [tip[0], tip[1] + 0.07, tip[2] - 0.1],
              ],
              [
                [tip[0], tip[1], tip[2]],
                [tip[0], tip[1] + 0.07, tip[2]],
              ],
            ],
        () => 0xc4271f,
        [1, 0, 0],
      );
    }
  });
  if (near) {
    // A newspaper tube in a bracket on the post.
    tube(lump, [0.05, 0.62, -0.02], [0.05, 0.62, 0.3], 0.035, 0x2f7fb5, 6);
    lump.loft(blobRings([0.05, 0.62, 0.3], [0.035, 0.035, 0.012], 2, 0x2f7fb5), 6);
    tube(lump, [0.03, 0.62, -0.05], [0.05, 0.62, -0.07], 0.012, 0x3a3d42, 4);
  }
  return lump;
}
