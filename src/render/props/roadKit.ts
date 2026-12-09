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
    near ? 7 : 3,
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
export function baleLump(near = true, tone = 0): Lump {
  const lump = new Lump();
  const hay = shade(PALETTE.hay, [1, 0.88, 1.08][tone % 3]!);
  // Far, the bale is a four-sided block, so its faces carry the shape: a lit top, a dark underside.
  const faces = (a: number): number =>
    Math.sin(a) > 0.5 ? shade(hay, 1.1) : Math.sin(a) < -0.5 ? shade(hay, 0.72) : hay;
  if (near) {
    // Three flakes of straw, side by side, in two tones: the bale reads as pressed layers, not one lump.
    for (let i = 0; i < 3; i++) {
      const tone = shade(hay, i % 2 === 0 ? 1.05 : 0.92);
      rbox(lump, [-0.33 + i * 0.33, 0, 0], [0.175, 0.25, 0.25], tone, { bevel: 0.035, sides: 6 });
    }
    // The cut ends: a darker face with two pale straw lines across it.
    for (const x of [-0.505, 0.505]) {
      rbox(lump, [x, 0, 0], [0.008, 0.215, 0.215], shade(hay, 0.7), { sides: 8, lite: true });
      for (const y of [-0.08, 0.08]) {
        const line = { sides: 4, lite: true } as const;
        rbox(lump, [x * 1.012, y, 0], [0.006, 0.014, 0.18], shade(hay, 1.18), line);
      }
    }
  } else {
    rbox(lump, [0, 0, 0], [0.5, 0.25, 0.25], faces, { bevel: 0.04, sides: 4, lite: true });
  }
  const twine = shade(PALETTE.hay, 0.42);
  for (const x of [-0.2, 0.2]) {
    // A band round the bale: a thin rounded ring a hair bigger than it, across its width.
    rbox(
      lump,
      [x, 0, 0],
      [0.016, 0.262, 0.262],
      twine,
      near ? { bevel: 0.01, sides: 8, e: 0.35 } : { sides: 4, lite: true },
    );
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
    // Extruded D section: flat floor, vertical walls and a semicircular roof.
    const section = near
      ? ([
          [1, -0.09],
          [1, 0],
          [0.707, 0.071],
          [0, 0.1],
          [-0.707, 0.071],
          [-1, 0],
          [-1, -0.09],
          [0, -0.09],
        ] as const)
      : ([
          [1, -0.09],
          [1, 0],
          [0.5, 0.0866],
          [-0.5, 0.0866],
          [-1, 0],
          [-1, -0.09],
        ] as const);
    const ring = (z: number, k: number, paint: number = color) => ({
      c: [x, 1.17, z] as V3,
      u: [0.1 * k, 0, 0] as V3,
      v: [0, k, 0] as V3,
      color: paint,
      shape: (a: number): readonly [number, number] =>
        section[Math.round((a * section.length) / (2 * Math.PI)) % section.length]!,
    });
    lump.loft([ring(z0, 0), ring(z0, 1), ring(z1, 1), ring(z1, 0)], section.length);
    // Recessed door face and latch, bounded by the lip of the same D-shaped shell.
    if (near) {
      lump.loft(
        [ring(z1 + 0.003, 0), ring(z1 + 0.003, 0.9, shade(color, 0.8)), ring(z1 + 0.006, 0)],
        8,
      );
      rbox(lump, [x, 1.225, z1 + 0.012], [0.025, 0.008, 0.008], PROP.galvanized, {
        sides: 4,
        lite: true,
      });
    }
    // The flag on the side, a short raised arm and a
    // red tab on it, on both faces (the first and third box stand it up; the others hold it half down).
    const up = i % 2 === 0;
    const base: V3 = [x + 0.105, 1.2, 0.02];
    const tip: V3 = up ? [x + 0.105, 1.37, 0.02] : [x + 0.105, 1.23, 0.14];
    if (near) tube(lump, base, tip, 0.008, 0x3a3d42, 5);
    const tab = (dz: number, dy: number): V3[][] => [
      [
        [tip[0], tip[1] - dy, tip[2]],
        [tip[0], tip[1] - dy, tip[2] + dz],
      ],
      [
        [tip[0], tip[1], tip[2]],
        [tip[0], tip[1], tip[2] + dz],
      ],
    ];
    const grid = tab(0.085, 0.055);
    lump.patch(grid, () => 0xd8201a, [1, 0, 0]);
    lump.patch(grid, () => 0xd8201a, [-1, 0, 0]);
  });
  if (near) {
    // A newspaper tube in a bracket on the post.
    tube(lump, [0.05, 0.62, -0.02], [0.05, 0.62, 0.3], 0.035, 0x2f7fb5, 6);
    lump.loft(blobRings([0.05, 0.62, 0.3], [0.035, 0.035, 0.012], 2, 0x2f7fb5), 6);
    tube(lump, [0.03, 0.62, -0.05], [0.05, 0.62, -0.07], 0.012, 0x3a3d42, 4);
  }
  return lump;
}

/** Where the crossarm sits and how tall the pole is, metres (the wires of poles.ts meet the insulators here). */
export const UTILITY_POLE = { height: 10.5, arm: 9.9, pins: [-1.0, 0, 1.0] } as const;

/**
 * A wood utility pole, round and tapered (0.2 m at the foot to 0.12 m at the top), with a crossarm on two
 * braces, three glass insulators on pins (their tops are where the wires run) and, when asked, a pole
 * transformer can mounted on its side. Same height and arm as the flat library pole; the wires run along z.
 */
export function utilityPoleLump(near = true, transformer = false): Lump {
  const lump = new Lump();
  const { height, arm, pins } = UTILITY_POLE;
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
          ring(0.01, 0.2),
          ring(3, 0.17),
          ring(7, 0.14),
          ring(height - 0.1, 0.12),
          ring(height, 0.07),
          ring(height + 0.03, 0),
        ]
      : [ring(0, 0), ring(0.02, 0.19), ring(height - 0.05, 0.12), ring(height, 0)],
    near ? 10 : 5,
  );
  // The crossarm and its two angled braces.
  rbox(lump, [0, arm, 0], [1.2, 0.07, 0.07], PROP.woodDark, { sides: near ? 6 : 4, lite: !near });
  for (const s of near ? ([-1, 1] as const) : [])
    tube(
      lump,
      [s * 0.12, arm - 0.75, 0.09],
      [s * 0.75, arm - 0.04, 0.09],
      0.03,
      PROP.woodDark,
      near ? 5 : 3,
    );
  // Three insulators: a pin, a glass bell, a cap (the wire sits on the cap).
  for (const x of near ? pins : []) {
    const bell = (y: number, r: number, c = 0x8fbfae) => ({
      c: [x, y, 0] as V3,
      u: [r, 0, 0] as V3,
      v: [0, 0, r] as V3,
      color: c,
    });
    lump.loft(
      near
        ? [
            bell(arm + 0.07, 0),
            bell(arm + 0.08, 0.035, 0x6a6f74),
            bell(arm + 0.14, 0.07, 0x8fbfae),
            bell(arm + 0.2, 0.09, 0x8fbfae),
            bell(arm + 0.25, 0.04, 0x8fbfae),
            bell(arm + 0.26, 0),
          ]
        : [bell(arm + 0.07, 0.05, 0x8fbfae), bell(arm + 0.26, 0.05, 0x8fbfae), bell(arm + 0.27, 0)],
      near ? 7 : 4,
    );
  }
  if (transformer) {
    // The can: a grey cylinder with a domed top, bolted to the pole on a bracket, a bushing on its top.
    const can = (y: number, r: number) => ({
      c: [0.42, y, 0] as V3,
      u: [r, 0, 0] as V3,
      v: [0, 0, r] as V3,
      color: 0x73787d,
    });
    lump.loft(
      [
        can(arm - 2.35, 0),
        can(arm - 2.34, 0.27),
        can(arm - 1.65, 0.27),
        can(arm - 1.55, 0.2),
        can(arm - 1.5, 0),
      ],
      near ? 10 : 6,
    );
    tube(lump, [0.14, arm - 1.7, 0], [0.4, arm - 1.7, 0], 0.035, PROP.steelDark, 4);
    tube(lump, [0.14, arm - 2.2, 0], [0.4, arm - 2.2, 0], 0.035, PROP.steelDark, 4);
    if (near) tube(lump, [0.42, arm - 1.5, 0], [0.42, arm - 1.3, 0], 0.04, 0x8fbfae, 6);
  }
  return lump;
}
